// js/operator/views/profile.js
//
// Profile: the operator's company details from GET /operators/me, with an
// Edit Profile modal (PATCH /operators/me).
// Proof of operation is ONE of: Franchise Number or CPC Number. The modal has a
// type picker + one number field, and either document's QR can be scanned
// (js/services/cpcScanner.js), which also validates the number's format.

OperatorRouter.register('profile', {
  title: 'Profile',
  heading: 'Operator Profile',

  mount(el) {
    const esc = AdminUi.escapeHtml;
    let profile = null;

    el.innerHTML = `
      <div class="op-narrow">
        <div class="op-page-head">
          <div><h2>Profile</h2></div>
          <button type="button" class="op-btn" id="profile-edit" disabled>Edit Profile</button>
        </div>
        <section class="op-card" id="profile-card"></section>
      </div>`;

    const cardEl = el.querySelector('#profile-card');
    const editBtn = el.querySelector('#profile-edit');

    /** "Cebu City Transport Co." -> "CC" */
    const initials = (name) =>
      (name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

    function row(label, value) {
      const missing = !value || !String(value).trim();
      return `
        <div class="op-detail-row">
          <span>${esc(label)}</span>
          <strong class="${missing ? 'is-missing' : ''}">${missing ? 'Not provided' : esc(value)}</strong>
        </div>`;
    }

    // Which proof the operator uses: Franchise if on file, otherwise CPC.
    const PROOF_FIELD = { franchise: 'franchise_number', cpc: 'cpc_number' };
    const proofKind = () => (profile.franchise_number || !profile.cpc_number ? 'franchise' : 'cpc');
    const proofLabel = (kind) => (kind === 'franchise' ? 'Franchise Number' : 'CPC Number');

    function render() {
      cardEl.innerHTML = `
        <div class="op-profile__head">
          <div class="op-avatar">${esc(initials(profile.company_name))}</div>
          <div>
            <h3 class="op-profile__name">${esc(profile.company_name)}</h3>
            <p class="op-profile__email">${esc(profile.email || Session.email)}</p>
            ${profile.is_verified ? OperatorUi.chip('Verified Operator', 'green') : OperatorUi.chip('Pending Verification', 'amber')}
          </div>
        </div>
        ${row('Company Name', profile.company_name)}
        ${row('Account Owner', profile.full_name)}
        ${row(proofLabel(proofKind()), profile[PROOF_FIELD[proofKind()]])}
        ${row('Contact Number', profile.contact_number)}
        ${profile.verified_at ? row('Verified On', AdminUi.formatDate(profile.verified_at)) : ''}`;
      editBtn.disabled = false;
    }

    function load() {
      editBtn.disabled = true;
      AdminUi.loadInto(cardEl, OperatorApi.profile, (p) => {
        profile = p;
        render();
      });
    }

    function openEdit() {
      const field = (id, label, value, attrs = '') => `
        <div class="form-field">
          <label for="${id}">${label}</label>
          <input id="${id}" value="${esc(value || '')}" ${attrs} />
        </div>`;

      const modal = AdminModal.open({
        title: 'Edit Profile',
        size: 'sm',
        body: `
          <form novalidate>
            ${field('pe-company', 'Company Name', profile.company_name, 'maxlength="100" required')}
            <div class="form-field">
              <label for="pe-proof-type">Proof of Operation</label>
              <select id="pe-proof-type">
                <option value="franchise">Franchise Number</option>
                <option value="cpc">CPC Number</option>
              </select>
            </div>
            ${field('pe-proof-number', proofLabel(proofKind()), profile[PROOF_FIELD[proofKind()]], 'maxlength="30"')}
            ${CpcScanner.controls('pe-scan', { label: 'Scan QR', btnClass: 'op-btn' })}
            ${field('pe-contact', 'Contact Number', profile.contact_number, 'maxlength="20" inputmode="tel"')}
          </form>`,
        actions: [
          { label: 'Cancel', variant: 'ghost', onClick: AdminModal.close },
          {
            label: 'Save',
            variant: 'primary',
            onClick: async (m) => {
              const kind = m.querySelector('#pe-proof-type').value;
              const number = m.querySelector('#pe-proof-number').value.trim();
              // Either/or: save the chosen one and clear the other.
              const changes = {
                company_name: m.querySelector('#pe-company').value.trim(),
                franchise_number: kind === 'franchise' ? number : '',
                cpc_number: kind === 'cpc' ? number : '',
                contact_number: m.querySelector('#pe-contact').value.trim(),
              };
              if (changes.company_name.length < 2) throw new Error('Company name must be at least 2 characters.');
              // Validate against the chosen type's format (same rules as the backend).
              if (!number) throw new Error(`Enter your ${proofLabel(kind)}.`);
              if (!CpcScanner.PROOF_PATTERNS[kind].test(number)) {
                throw new Error(kind === 'franchise'
                  ? 'Franchise Number must look like 23-28051 or 2003-0900460.'
                  : 'CPC Number must be 5-30 letters, digits or dashes, like 2015-12345.');
              }
              if (changes.contact_number && !/^[0-9+\-\s]{7,20}$/.test(changes.contact_number)) {
                throw new Error('Enter a valid contact number.');
              }
              await OperatorApi.updateProfile(changes);
              profile = { ...profile, ...changes };
              AdminModal.close();
              render();
              window.dispatchEvent(new CustomEvent('profile:updated', { detail: profile }));
              AdminUi.toast('Profile updated.');
            },
          },
        ],
      });
      const typeSel = modal.querySelector('#pe-proof-type');
      const numberInput = modal.querySelector('#pe-proof-number');
      typeSel.value = proofKind();
      // Switching type relabels the field and shows that type's saved number (if any).
      typeSel.addEventListener('change', () => {
        modal.querySelector('label[for="pe-proof-number"]').textContent = proofLabel(typeSel.value);
        numberInput.placeholder = typeSel.value === 'franchise' ? 'e.g. 23-28051' : 'e.g. 2015-12345';
        numberInput.value = profile[PROOF_FIELD[typeSel.value]] || '';
      });
      // Scan either QR: detects Franchise vs CPC, validates, and fills the field.
      CpcScanner.wire('pe-scan', { input: numberInput, kindSelect: typeSel });
      modal.querySelector('#pe-company').focus();
    }

    editBtn.addEventListener('click', () => {
      if (profile) openEdit();
    });

    load();
  },
});
