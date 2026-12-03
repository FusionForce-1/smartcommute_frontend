// Operator profile view
OperatorRouter.register('profile', {
  title: 'Profile',
  heading: 'Operator Profile',

  // Mount the view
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

    // Profile initials
    const initials = (name) =>
      (name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

    // Profile row
    function row(label, value) {
      const missing = !value || !String(value).trim();
      return `
        <div class="op-detail-row">
          <span>${esc(label)}</span>
          <strong class="${missing ? 'is-missing' : ''}">${missing ? 'Not provided' : esc(value)}</strong>
        </div>`;
    }

    // Render the view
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
        ${row('First Name', profile.first_name)}
        ${row('Last Name', profile.last_name)}
        ${row('Franchise Number', profile.franchise_number)}
        ${row('Contact Number', profile.contact_number)}
        ${profile.contact_number ? '' : '<p class="op-hint">Add a contact number so your drivers can call you from the app in an emergency.</p>'}
        ${proofRow()}
        ${profile.verified_at ? row('Verified On', AdminUi.formatDate(profile.verified_at)) : ''}`;
      editBtn.disabled = false;
      cardEl.querySelector('[data-proof-view]')?.addEventListener('click', viewProof);
      cardEl.querySelector('[data-proof-input]')?.addEventListener('change', uploadProof);
    }

    // Franchise proof row
    function proofRow() {
      const proof = profile.franchise_proof;
      const upload = profile.is_verified ? '' : `
        <label class="op-btn op-btn--ghost">
          ${proof ? 'Replace file' : 'Upload file'}
          <input type="file" data-proof-input hidden accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf" />
        </label>`;
      return `
        <div class="op-detail-row">
          <span>Franchise Proof</span>
          <strong class="${proof ? '' : 'is-missing'}">
            ${proof ? esc(proof.filename || 'File') : 'Not uploaded — required for verification'}
            ${proof ? '<button type="button" class="op-btn op-btn--ghost" data-proof-view>View</button>' : ''}
            ${upload}
          </strong>
        </div>`;
    }

    // View proof file
    async function viewProof() {
      const tab = window.open('', '_blank');
      try {
        const url = URL.createObjectURL(await OperatorApi.franchiseProof());
        if (tab) tab.location.href = url;
        else window.location.assign(url);
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } catch (err) {
        if (tab) tab.close();
        AdminUi.toast(err.message, { error: true });
      }
    }

    // Upload proof file
    async function uploadProof(e) {
      const file = e.target.files[0];
      const problem = OperatorProfileRules.proofProblem(file);
      if (problem) {
        AdminUi.toast(problem, { error: true });
        return;
      }
      try {
        profile = { ...profile, franchise_proof: await OperatorApi.uploadFranchiseProof(file) };
        render();
        AdminUi.toast('Franchise proof uploaded.');
      } catch (err) {
        AdminUi.toast(err.message, { error: true });
      }
    }

    // Load profile
    function load() {
      editBtn.disabled = true;
      AdminUi.loadInto(cardEl, OperatorApi.profile, (p) => {
        profile = p;
        render();
      });
    }

    // Open edit
    function openEdit() {
      // Profile field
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
            ${field('pe-first-name', 'First Name', profile.first_name, 'maxlength="50" required')}
            ${field('pe-last-name', 'Last Name', profile.last_name, 'maxlength="50" required')}
            ${field('pe-company', 'Company Name', profile.company_name, 'maxlength="100" required')}
            ${field('pe-franchise', 'Franchise Number', profile.franchise_number, 'maxlength="50"')}
            ${field('pe-contact', 'Contact Number', profile.contact_number, 'maxlength="20" inputmode="tel"')}
          </form>`,
        actions: [
          { label: 'Cancel', variant: 'ghost', onClick: AdminModal.close },
          {
            label: 'Save',
            variant: 'primary',
            onClick: async (m) => {
              const changes = {
                company_name: m.querySelector('#pe-company').value.trim(),
                franchise_number: m.querySelector('#pe-franchise').value.trim(),
                contact_number: m.querySelector('#pe-contact').value.trim(),
              };
              const names = {
                first_name: m.querySelector('#pe-first-name').value.trim(),
                last_name: m.querySelector('#pe-last-name').value.trim(),
              };
              const nameProblem = NameRule.problem(names.first_name, names.last_name);
              if (nameProblem) throw new Error(nameProblem);
              if (changes.company_name.length < 2) throw new Error('Company name must be at least 2 characters.');
              const formatProblem = OperatorProfileRules.franchiseProblem(changes.franchise_number)
                || OperatorProfileRules.contactProblem(changes.contact_number);
              if (formatProblem) throw new Error(formatProblem);
              if (names.first_name !== (profile.first_name || '') || names.last_name !== (profile.last_name || '')) {
                await OperatorApi.updateName(names);
              }
              await OperatorApi.updateProfile(changes);
              profile = { ...profile, ...changes, ...names, full_name: `${names.first_name} ${names.last_name}` };
              AdminModal.close();
              render();
              window.dispatchEvent(new CustomEvent('profile:updated', { detail: profile }));
              AdminUi.toast('Profile updated.');
            },
          },
        ],
      });
      modal.querySelector('#pe-company').focus();
    }

    editBtn.addEventListener('click', () => {
      if (profile) openEdit();
    });

    load();
  },
});
