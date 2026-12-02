// js/services/cpcScanner.js
//
// Reads the QR code on a Certificate of Public Convenience (CPC) and pulls
// out the CPC number, so forms can fill it in for the operator: Registration,
// the Google "Complete your Profile" popup, and the Subscription popup.
// Two ways in: live camera (startCamera) or a photo of the QR (fromFile).
// controls() + wire() give a form ready-made "Scan / Upload" buttons.
// Decoding uses jsQR, loaded from unpkg the first time it's needed.

const CpcScanner = (() => {
  const JSQR_URL = 'https://unpkg.com/jsqr@1.4.0/dist/jsQR.js';
  const CPC_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{4,29}$/;   // same rule as the backend
  let jsqrLoading = null;

  /** Load jsQR once; later calls reuse the same promise. */
  function loadJsQr() {
    if (window.jsQR) return Promise.resolve(window.jsQR);
    jsqrLoading ||= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = JSQR_URL;
      s.onload = () => resolve(window.jsQR);
      s.onerror = () => { jsqrLoading = null; reject(new Error('Could not load the QR reader. Check your connection.')); };
      document.head.appendChild(s);
    });
    return jsqrLoading;
  }

  /** Decode whatever is drawn on the canvas; returns the QR text or null. */
  function decodeCanvas(jsQR, canvas) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' })?.data || null;
  }

  /**
   * QR text -> CPC number (or null). The QR may hold just the number, a
   * labelled line ("Case No.: 2015-12345"), or a verification URL.
   */
  function extract(text) {
    const raw = (text || '').trim();
    if (CPC_PATTERN.test(raw)) return raw;

    // URL: look for a query param that names the case / CPC number.
    try {
      const url = new URL(raw);
      for (const [key, value] of url.searchParams) {
        if (/cpc|case|cert|franchise|no|number|id/i.test(key) && CPC_PATTERN.test(value.trim())) return value.trim();
      }
    } catch { /* not a URL */ }

    // Labelled text: "CPC No: ...", "Franchise No. ...", "Case No. ...".
    // The captured number must contain a digit, so words like "Public" are skipped.
    const labelled = raw.match(/(?:CPC|Case|Certificate|Convenience|Franchise)\s*(?:No\.?|Number|#)?\s*[:#-]?\s*((?=[A-Za-z0-9-]*\d)[A-Za-z0-9][A-Za-z0-9-]{4,29})/i);
    if (labelled) return labelled[1];

    // Last resort: a year-style number like 2015-12345 anywhere in the text.
    return raw.match(/\b\d{2,4}-\d{3,}\b/)?.[0] || null;
  }

  // Formats the backend accepts for each proof of operation.
  const PROOF_PATTERNS = {
    franchise: /^(\d{2}-\d{5}|\d{4}-\d{7})$/,
    cpc: CPC_PATTERN,
  };

  /**
   * QR text from EITHER document -> { kind: 'franchise'|'cpc', number } or { error }.
   * Type: a "Franchise"/"CPC" label in the QR wins, else the type the form has selected.
   * Then the number is validated against that type's format.
   */
  function readProof(text, preferredKind = 'franchise') {
    const raw = (text || '').trim();
    const number = extract(raw);
    // Real case numbers always have digits; plain words in a QR are not proof.
    if (!number || !/\d/.test(number)) return { error: 'QR read, but no Franchise or CPC number was found in it.' };

    const hint = /franchise/i.test(raw) ? 'franchise'
      : /\bcpc\b|public\s+convenience/i.test(raw) ? 'cpc' : null;
    let kind = hint || preferredKind;

    // No label and it doesn't fit the selected type? Use the other type if it fits.
    if (!hint && !PROOF_PATTERNS[kind].test(number)) {
      const other = kind === 'franchise' ? 'cpc' : 'franchise';
      if (PROOF_PATTERNS[other].test(number)) kind = other;
    }
    if (!PROOF_PATTERNS[kind].test(number)) {
      return { error: kind === 'franchise'
        ? `Scanned "${number}" is not a valid Franchise Number (like 23-28051 or 2003-0900460).`
        : `Scanned "${number}" is not a valid CPC Number (5-30 letters, digits or dashes).` };
    }
    return { kind, number };
  }

  /** Photo of the QR -> QR text (or null if no QR was found). */
  async function fromFile(file) {
    const jsQR = await loadJsQr();
    const bitmap = await createImageBitmap(file);
    // Phone photos are huge; shrink to ~1280px so decoding stays quick.
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    return decodeCanvas(jsQR, canvas);
  }

  /**
   * Live camera: shows the feed in `video`, calls onText(qrText) on the first
   * QR it sees, then stops. Returns stop() to cancel early. The camera also
   * stops on its own once `video` leaves the page (e.g. the popup closes).
   */
  async function startCamera(video, onText) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera is not available here. Upload a photo of the QR instead.');
    }
    const jsQR = await loadJsQr();
    let stream;
    try {
      // Prefer the back camera on phones.
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (err) {
      throw new Error(err.name === 'NotAllowedError'
        ? 'Camera permission was denied. Allow it, or upload a photo of the QR instead.'
        : 'Could not open the camera. Upload a photo of the QR instead.');
    }

    video.srcObject = stream;
    video.setAttribute('playsinline', '');   // iOS: don't go fullscreen
    await video.play();

    const canvas = document.createElement('canvas');
    let stopped = false;
    const stop = () => {
      stopped = true;
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    };

    // Grab a frame every animation tick until a QR shows up.
    const tick = () => {
      if (stopped) return;
      if (!video.isConnected) return stop();
      if (video.readyState >= video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0);
        const text = decodeCanvas(jsQR, canvas);
        if (text) {
          stop();
          onText(text);
          return;
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return stop;
  }

  /**
   * Markup for "Scan QR" + "Upload QR photo" and a hidden camera preview.
   * btnClass: 'btn btn-outline' on the login page, 'op-btn' in the operator portal.
   */
  function controls(prefix, { label = 'Scan CPC QR', btnClass = 'btn btn-outline' } = {}) {
    return `
      <div class="cpc-scan" style="display:flex;gap:8px;flex-wrap:wrap;margin:-4px 0 12px;">
        <button type="button" class="${btnClass}" id="${prefix}-camera" style="flex:1;min-width:140px;">${label}</button>
        <label class="${btnClass}" style="flex:1;min-width:140px;cursor:pointer;text-align:center;">
          Upload QR photo
          <input type="file" id="${prefix}-photo" accept="image/*" hidden />
        </label>
      </div>
      <div id="${prefix}-preview" hidden style="margin-bottom:12px;">
        <video muted style="width:100%;border-radius:8px;background:#000;"></video>
        <button type="button" class="${btnClass}" id="${prefix}-cancel" style="margin-top:8px;">Cancel scan</button>
      </div>
      <p id="${prefix}-msg" hidden style="margin:-4px 0 12px;font-size:13px;"></p>`;
  }

  /**
   * Wire the controls() markup: the scanned number goes into `input`.
   * With `kindSelect` (a Franchise/CPC <select>), either document's QR is
   * accepted, validated, and the select is switched to the detected type.
   * Status shows in the controls' own line, unless onMessage(text, isError) is given.
   */
  function wire(prefix, { input, kindSelect, onMessage }) {
    const $ = (id) => document.getElementById(`${prefix}-${id}`);
    const preview = $('preview');
    let stop = null;
    onMessage ||= (text, isError) => {
      const msg = $('msg');
      msg.textContent = text;
      msg.style.color = isError ? '#D93025' : '#1E8E3E';
      msg.hidden = false;
    };

    const fill = (text) => {
      if (kindSelect) {
        const result = readProof(text, kindSelect.value);
        if (result.error) return onMessage(`${result.error} Please type it instead.`, true);
        kindSelect.value = result.kind;
        kindSelect.dispatchEvent(new Event('change'));   // let the form react to the type
        input.value = result.number;
        const label = result.kind === 'franchise' ? 'Franchise Number' : 'CPC Number';
        return onMessage(`${label} ${result.number} filled in from the QR. Please check it.`, false);
      }
      const cpc = extract(text);
      if (!cpc) return onMessage('QR read, but no CPC number was found in it. Please type it instead.', true);
      input.value = cpc;
      onMessage(`CPC number ${cpc} filled in from the QR. Please check it.`, false);
    };
    const cancel = () => { stop?.(); stop = null; preview.hidden = true; };

    $('camera').addEventListener('click', async () => {
      if (stop) return;
      preview.hidden = false;
      try {
        stop = await startCamera(preview.querySelector('video'), (text) => {
          stop = null;
          preview.hidden = true;
          fill(text);
        });
      } catch (err) {
        cancel();
        onMessage(err.message, true);
      }
    });
    $('cancel').addEventListener('click', cancel);
    $('photo').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';   // let the same photo be picked again
      if (!file) return;
      cancel();
      try {
        const text = await fromFile(file);
        if (text) fill(text);
        else onMessage('No QR code found in that photo. Try a closer, sharper picture.', true);
      } catch (err) {
        onMessage(err.message || 'Could not read that photo.', true);
      }
    });
    return cancel;
  }

  return { extract, readProof, PROOF_PATTERNS, fromFile, startCamera, controls, wire };
})();
