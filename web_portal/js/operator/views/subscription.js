// js/operator/views/subscription.js
//
// Subscription popup, opened from the header's Subscription button: the
// operator's plan (3-month free trial on first sign-in, then PHP 1,000 /
// year), with checkout through PayPal.
//
// PayPal round trip: "Pay with PayPal" -> POST /subscriptions/checkout with
// this page as return_url -> PayPal's approval page -> back here with
// ?paypal=return&token=<order id> -> POST /subscriptions/paypal/capture,
// which takes the payment and adds a year. ?paypal=cancel means they backed out.
// operatorApp.js reopens this popup on the way back from PayPal.
// Proof of operation: trial/pay stay locked until a Franchise Number or CPC
// (Certificate of Public Convenience) number is on file. For CPC, the operator
// can scan the certificate's QR (camera or photo) to fill the number in
// (js/operator/cpcScanner.js), then review it and press Submit.

const OperatorSubscription = {
  open() {
    const esc = AdminUi.escapeHtml;
    let status = null;
    let profile = null; 
    let busy = false;

    // Same formats the backend accepts (app/models/operators_models.py).
    const PROOF = {
      franchise: { label: 'Franchise Number', field: 'franchise_number', example: '23-28051', pattern: /^(\d{2}-\d{5}|\d{4}-\d{7})$/ },
      cpc: { label: 'CPC Number', field: 'cpc_number', example: '2015-12345', pattern: /^[A-Za-z0-9][A-Za-z0-9-]{4,29}$/ },
    };
    // Either ID counts as proof.
    const hasProof = () => Boolean(profile?.franchise_number || profile?.cpc_number);

    const el = AdminModal.open({
      title: 'Subscription',
      size: 'wide',
      body: `
        <p class="modal-text">Unlimited vehicles while your trial or yearly plan is active.</p>
        <div id="sub-notice"></div>
        <section id="sub-card"></section>`,
    });

    const cardEl = el.querySelector('#sub-card');
    const noticeEl = el.querySelector('#sub-notice');

    const peso = (centavos) =>
      `₱${(centavos / 100).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

    // Backend datetimes are UTC without an offset ("2026-10-12T08:00:00").
    const parseUtc = (iso) => (iso ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`) : null);

    const daysLeft = (iso) => {
      const end = parseUtc(iso);
      if (!end) return null;
      return Math.max(0, Math.ceil((end - Date.now()) / 86400000));
    };

    const STATE = {
      trial: { label: 'Free Trial', tone: 'blue' },
      active: { label: 'Active', tone: 'green' },
      grace: { label: 'Grace Period', tone: 'amber' },
      free: { label: 'Free Plan', tone: '' },
    };

    function notice(text, tone) {
      noticeEl.innerHTML = text
        ? `<div class="op-card" style="border-left:4px solid var(--op-${tone || 'blue'});margin-bottom:16px;">
             <p class="modal-text" style="margin:0;">${esc(text)}</p>
           </div>`
        : '';
    }

    function row(label, value) {
      return `<div class="op-detail-row"><span>${esc(label)}</span><strong>${value}</strong></div>`;
    }

    function render() {
      stopScan();   // re-render replaces the form, so release the camera first
      const s = status;
      const meta = STATE[s.state] || { label: s.state, tone: '' };
      const price = `${peso(s.plan_price)} / year`;
      const months = Math.round(s.trial_days / 30);

      // Coverage, step by step: free trial, then each paid year stacked
      // after it — so "Jan 2028" is clearly 3 free months + 1 paid year.
      let coverage = '';
      const trialLeft = daysLeft(s.trial_ends_at);
      if (s.trial_ends_at && trialLeft > 0) {
        coverage += row('Free trial', `until ${esc(AdminUi.formatDate(s.trial_ends_at))} (${trialLeft} day${trialLeft === 1 ? '' : 's'} left)`);
      }
      if (s.paid_until) {
        const paidStart = parseUtc(s.paid_until);
        const years = Math.max(1, Math.round((paidStart - Math.max(Date.now(), parseUtc(s.trial_ends_at) || 0)) / (365 * 86400000)));
        coverage += row(s.state === 'grace' || s.state === 'free' ? 'Last paid until' : `Paid (${years} year${years === 1 ? '' : 's'})`,
          `until ${esc(AdminUi.formatDate(s.paid_until))}`);
      }
      const coveredUntil = [s.paid_until, s.trial_ends_at].map(parseUtc).filter(Boolean).sort((a, b) => b - a)[0];
      if (coveredUntil && coveredUntil > Date.now() && s.paid_until) {
        const total = daysLeft(coveredUntil.toISOString());
        // Nearest month: the 90-day trial is a couple of days short of 3 calendar months.
        const months = Math.round(total / 30.44);
        const y = Math.floor(months / 12), m = months % 12;
        const span = [y && `${y} year${y > 1 ? 's' : ''}`, m && `${m} month${m > 1 ? 's' : ''}`].filter(Boolean).join(' ') || `${total} days`;
        coverage += row('Total coverage', `<span style="color:var(--op-green)">about ${esc(span)} · until ${esc(AdminUi.formatDate(coveredUntil.toISOString()))}</span>`);
      }
      if (s.state === 'grace') {
        coverage += row('Renew before', esc(AdminUi.formatDate(s.grace_ends_at)));
      }

      const vehicles = s.vehicle_limit == null
        ? `${s.vehicle_count} · unlimited`
        : `${s.vehicle_count} of ${s.vehicle_limit}`;

      // No proof on file -> lock trial/pay until they submit a Franchise or CPC number.
      const proofOk = hasProof();
      const canPay = proofOk && (s.payment_provider === 'paypal' || s.payment_provider === 'mock');
      const payLabel = s.state === 'active' || s.state === 'trial'
        ? `Add another year · ${peso(s.plan_price)}`
        : `Subscribe · ${peso(s.plan_price)} / year`;

      cardEl.innerHTML = `
        <div class="op-page-head" style="margin-bottom:8px;">
          <div><h3 style="margin:0;">Smart Commute Operator Plan</h3>
          <p class="op-card__sub" style="margin:4px 0 0;">${esc(price)} · first ${months} months free</p></div>
          ${OperatorUi.chip(meta.label, meta.tone)}
        </div>
        ${coverage}
        ${row('Vehicles', esc(vehicles))}
        ${proofOk ? proofRow() : proofForm()}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;">
          ${s.trial_available ? `<button type="button" class="op-btn" id="sub-trial" ${proofOk ? '' : 'disabled'}>Start ${months}-month free trial</button>` : ''}
          <button type="button" class="op-btn" id="sub-pay" ${canPay ? '' : 'disabled'}>
            ${s.payment_provider === 'paypal' ? 'Pay with PayPal — ' : ''}${esc(payLabel)}
          </button>
        </div>
        <p class="op-card__sub" style="margin-top:12px;">
          ${s.state === 'active' || s.state === 'trial'
            ? 'Paying now adds a full year after your current coverage ends — you never lose days.'
            : `Without a plan you can run up to ${esc(String(s.vehicle_limit ?? ''))} vehicles.`}
          ${s.payment_provider === 'paypal' ? ' You will be taken to PayPal to pay securely.' : ''}
          ${!proofOk ? ' Submit your Franchise or CPC number above to subscribe.'
            : canPay ? '' : ' Online payment is not set up yet.'}
        </p>`;

      el.querySelector('#sub-pay')?.addEventListener('click', pay);
      el.querySelector('#sub-trial')?.addEventListener('click', startTrial);
      el.querySelector('#sub-proof-form')?.addEventListener('submit', submitProof);
      el.querySelector('#sub-proof-type')?.addEventListener('change', (e) => {
        el.querySelector('#sub-proof-value').placeholder = `e.g. ${PROOF[e.target.value].example}`;
        // QR options only make sense for CPC.
        el.querySelector('#sub-cpc-tools').hidden = e.target.value !== 'cpc';
        stopScan();
      });
      el.querySelector('#sub-cpc-camera')?.addEventListener('click', scanWithCamera);
      el.querySelector('#sub-cpc-photo')?.addEventListener('change', scanPhoto);
      el.querySelector('#sub-cpc-cancel')?.addEventListener('click', stopScan);
    }

    // ---- CPC QR scan ----
    let stopCamera = null;   // set while the camera is running

    /** Put the scanned CPC number in the field (operator still presses Submit). */
    function useQrText(text) {
      const cpc = CpcScanner.extract(text);
      if (!cpc) {
        notice('QR read, but no CPC number was found in it. Please type the number instead.', 'amber');
        return;
      }
      el.querySelector('#sub-proof-value').value = cpc;
      notice(`CPC number ${cpc} filled in from the QR. Check it, then press Submit.`, 'green');
    }
    async function scanWithCamera() {
      if (stopCamera) return;
      const box = el.querySelector('#sub-cpc-scan');
      box.hidden = false;
      notice('Point the camera at the QR code on your CPC.', 'blue');
      try {
        stopCamera = await CpcScanner.startCamera(box.querySelector('video'), (text) => {
          stopCamera = null;
          box.hidden = true;
          useQrText(text);
        });
      } catch (err) {
        box.hidden = true;
        stopCamera = null;
        notice(err.message, 'red');
      }
    }

    function stopScan() {
      stopCamera?.();
      stopCamera = null;
      const box = el.querySelector('#sub-cpc-scan');
      if (box) box.hidden = true;
    }

    async function scanPhoto(e) {
      const file = e.target.files?.[0];
      e.target.value = '';   // allow picking the same file again
      if (!file) return;
      stopScan();
      notice('Reading QR from photo…', 'blue');
      try {
        const text = await CpcScanner.fromFile(file);
        if (text) useQrText(text);
        else notice('No QR code found in that photo. Try a closer, sharper picture.', 'amber');
      } catch (err) {
        notice(err.message || 'Could not read that photo.', 'red');
      }
    }

    /** Proof already on file: show whichever ID(s) they have. */
    function proofRow() {
      return [
        profile.franchise_number && row('Franchise Number', esc(profile.franchise_number)),
        profile.cpc_number && row('CPC Number', esc(profile.cpc_number)),
      ].filter(Boolean).join('');
    }

    /** No proof yet: pick Franchise or CPC, type the number, submit. */
    function proofForm() {
      return `
        <form id="sub-proof-form" class="op-card" style="margin-top:16px;" novalidate>
          <p class="modal-text" style="margin-top:0;">To subscribe, submit your <strong>Franchise Number</strong>
            or <strong>Certificate of Public Convenience (CPC)</strong> number.</p>
          <div class="form-field">
            <label for="sub-proof-type">Document</label>
            <select id="sub-proof-type">
              <option value="franchise">${PROOF.franchise.label}</option>
              <option value="cpc">${PROOF.cpc.label}</option>
            </select>
          </div>
          <div class="form-field">
            <label for="sub-proof-value">Number</label>
            <input id="sub-proof-value" maxlength="30" placeholder="e.g. ${PROOF.franchise.example}" required />
          </div>
          <!-- CPC only: scan the certificate's QR to fill the number -->
          <div id="sub-cpc-tools" hidden style="margin-bottom:12px;">
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="op-btn" id="sub-cpc-camera">Scan CPC QR</button>
              <label class="op-btn" style="cursor:pointer;">
                Upload QR photo
                <input type="file" id="sub-cpc-photo" accept="image/*" hidden />
              </label>
            </div>
            <div id="sub-cpc-scan" hidden style="margin-top:12px;">
              <video muted style="width:100%;max-width:360px;border-radius:8px;background:#000;"></video>
              <div><button type="button" class="op-btn" id="sub-cpc-cancel" style="margin-top:8px;">Cancel scan</button></div>
            </div>
          </div>
          <button type="submit" class="op-btn">Submit</button>
        </form>`;
    }

    async function submitProof(e) {
      e.preventDefault();
      if (busy) return;
      const kind = PROOF[el.querySelector('#sub-proof-type').value];
      const value = el.querySelector('#sub-proof-value').value.trim();
      // Check the format here first so the operator gets a quick, clear message.
      if (!kind.pattern.test(value)) {
        notice(`${kind.label} should look like ${kind.example}.`, 'red');
        return;
      }
      busy = true;
      try {
        await OperatorApi.updateProfile({ [kind.field]: value });
        profile = { ...profile, [kind.field]: value };
        window.dispatchEvent(new CustomEvent('profile:updated', { detail: profile }));
        notice(`${kind.label} submitted. You can now start your plan.`, 'green');
        render();   // re-render unlocks the trial/pay buttons
      } catch (err) {
        notice(err.message, 'red');
      } finally {
        busy = false;
      }
    }

    async function load() {
      // Plan + profile together: the profile tells us if proof is on file.
      AdminUi.loadInto(cardEl, () => Promise.all([OperatorApi.subscription(), OperatorApi.profile()]), ([s, p]) => {
        status = s;
        profile = p;
        render();
      });
    }

    async function startTrial() {
      if (busy || !hasProof()) return;
      busy = true;
      try {
        status = await OperatorApi.startTrial();
        notice(`Your ${Math.round(status.trial_days / 30)}-month free trial has started. Enjoy unlimited vehicles!`, 'green');
        render();
      } catch (err) {
        notice(err.message, 'red');
      } finally {
        busy = false;
      }
    }

    async function pay() {
      if (busy || !hasProof()) return;
      busy = true;
      const btn = el.querySelector('#sub-pay');
      btn.disabled = true;
      btn.textContent = 'Opening checkout…';
      // Come back to this exact address, so the login saved in this browser
      // origin (localhost vs 127.0.0.1) is still there after PayPal.
      const here = `${location.origin}${location.pathname}`;
      try {
        const checkout = await OperatorApi.checkout({
          return_url: `${here}?paypal=return`,
          cancel_url: `${here}?paypal=cancel`,
        });
        if (status.payment_provider === 'mock') {
          // Development stand-in: "pays" instantly through the backend.
          status = await OperatorApi.mockPay(checkout.checkout_url);
          notice('Test payment recorded (mock provider). Your plan is active.', 'green');
          render();
        } else {
          window.location.assign(checkout.checkout_url);   // off to PayPal
          return;
        }
      } catch (err) {
        notice(err.message, 'red');
        render();
      } finally {
        busy = false;
      }
    }

    /** Back from PayPal? Finish (or note the cancel), then tidy the address bar. */
    async function handleReturn() {
      const params = new URLSearchParams(location.search);
      const result = params.get('paypal');
      if (!result) return false;
      history.replaceState(null, '', `${location.pathname}${location.hash}`);

      if (result === 'cancel') {
        notice('Payment cancelled — you have not been charged.', 'amber');
        return false;
      }
      const orderId = params.get('token');
      if (!orderId) return false;

      cardEl.innerHTML = '<p class="modal-text">Confirming your PayPal payment…</p>';
      try {
        status = await OperatorApi.capturePayPal(orderId);
        // render() needs the profile too (proof check); it was not loaded on this path.
        profile = await OperatorApi.profile().catch(() => null);
        notice(`Payment received — thank you! Your plan is active until ${AdminUi.formatDate(status.paid_until)}.`, 'green');
        render();
        return true;
      } catch (err) {
        notice(err.message, 'red');
        return false;
      }
    }

    handleReturn().then((done) => {
      if (!done) load();
    });
  },
};
