// Admin actions
const ROLES = ['admin', 'operator', 'driver', 'commuter'];
const ROLES_REQUIRING_VERIFICATION = ['operator', 'driver'];

const STATUS_TO_FIELDS = {
  active: { is_active: true, is_verified: true },
  pending: { is_active: true, is_verified: false },
  suspended: { is_active: false },
};

// User actions
const UserActions = (() => {
  // Admin actions capitalize
  const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // Status options
  function statusOptions(role, selected) {
    const statuses = ROLES_REQUIRING_VERIFICATION.includes(role)
      ? ['active', 'pending', 'suspended']
      : ['active', 'suspended'];
    const current = statuses.includes(selected) ? selected : 'active';
    return statuses
      .map((s) => `<option value="${s}"${s === current ? ' selected' : ''}>${capitalize(s)}</option>`)
      .join('');
  }

  // Open edit
  function openEdit(user, onChanged) {
    const isSelf = user.email === Session.email;
    const lockAttr = isSelf ? ' disabled title="You cannot change your own role or status"' : '';

    const modal = AdminModal.open({
      title: 'Edit User',
      size: 'sm',
      body: `
        <form id="edit-user-form" novalidate>
          <div class="form-field">
            <label for="edit-first-name">First name</label>
            <input id="edit-first-name" type="text" value="${AdminUi.escapeHtml(user.first_name ?? '')}" required maxlength="50" />
          </div>
          <div class="form-field">
            <label for="edit-last-name">Last name</label>
            <input id="edit-last-name" type="text" value="${AdminUi.escapeHtml(user.last_name ?? '')}" required maxlength="50" />
          </div>
          <div class="form-field">
            <label>Email</label>
            <input type="email" value="${AdminUi.escapeHtml(user.email)}" disabled />
          </div>
          <div class="form-field">
            <label for="edit-role">Role</label>
            <select id="edit-role"${lockAttr}>
              ${ROLES.map((r) => `<option value="${r}"${r === user.role ? ' selected' : ''}>${capitalize(r)}</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label for="edit-status">Status</label>
            <select id="edit-status"${lockAttr}>${statusOptions(user.role, user.status)}</select>
          </div>
        </form>`,
      actions: [
        { label: 'Cancel', variant: 'ghost', onClick: AdminModal.close },
        { label: 'Save', variant: 'primary', onClick: save },
      ],
    });

    const roleSelect = modal.querySelector('#edit-role');
    const statusSelect = modal.querySelector('#edit-status');
    roleSelect.addEventListener('change', () => {
      statusSelect.innerHTML = statusOptions(roleSelect.value, statusSelect.value);
    });

    // Save admin actions
    async function save() {
      const firstName = modal.querySelector('#edit-first-name').value.trim();
      const lastName = modal.querySelector('#edit-last-name').value.trim();
      const problem = NameRule.problem(firstName, lastName);
      if (problem) throw new Error(problem);
      const name = `${firstName} ${lastName}`;

      const changes = { first_name: firstName, last_name: lastName };
      if (!isSelf) {
        changes.role = roleSelect.value;
        Object.assign(changes, STATUS_TO_FIELDS[statusSelect.value]);
      }
      await AdminApi.updateUser(user.id, changes);
      AdminModal.close();
      AdminUi.toast(`${name} was updated.`);
      onChanged();
    }
  }

  // Confirm delete
  function confirmDelete(user, onChanged) {
    AdminModal.confirm({
      title: 'Delete User',
      message: `Delete ${user.name || user.email}? They will lose access and be removed from the user list.`,
      confirmLabel: 'Delete',
      onConfirm: async () => {
        await AdminApi.deleteUser(user.id);
        AdminUi.toast(`${user.name || user.email} was deleted.`);
        onChanged();
      },
    });
  }

  // Bind admin actions
  function bind(container, { findUser, onChanged }) {
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="edit-user"], [data-action="delete-user"]');
      if (!btn) return;
      const user = findUser(btn.dataset.id);
      if (!user) return;
      if (btn.dataset.action === 'edit-user') openEdit(user, onChanged);
      else confirmDelete(user, onChanged);
    });
  }

  return { bind };
})();

const PROOF_REQUIRED = 'Upload of franchise proof is required before approval.';

// Operator review
const OperatorReview = (() => {
  const STATUS_LABELS = {
    pending: 'Pending verification',
    verified: 'Verified',
    declined: 'Declined',
  };

  // Admin actions details
  function details(profile) {
    const status = profile.status
      || (profile.declined_at ? 'declined' : profile.verified_at ? 'verified' : 'pending');
    const rows = [
      ['First Name', profile.first_name],
      ['Last Name', profile.last_name],
      ['Email Address', profile.email],
      ['Contact Number', profile.contact_number],
      ['Company Name', profile.company_name],
      ['Franchise Number', profile.franchise_number],
      ['Status', STATUS_LABELS[status] || status],
    ];
    if (profile.verified_at) rows.push(['Verified At', AdminUi.formatDate(profile.verified_at)]);
    if (profile.declined_at) rows.push(['Declined At', AdminUi.formatDate(profile.declined_at)]);

    const proof = profile.franchise_proof;
    const proofRow = `
          <div class="detail-list__row">
            <dt>Franchise Proof</dt>
            <dd>${proof
              ? `${AdminUi.escapeHtml(proof.filename || 'File')} (${AdminUi.escapeHtml(proofSize(proof.size))})
                 <button type="button" class="btn-sm btn-sm--teal" data-action="view-proof">View file</button>`
              : '<span class="text-warning">No file uploaded yet</span>'}</dd>
          </div>`;
    return `
      <dl class="detail-list">
        ${rows.map(([label, value]) => `
          <div class="detail-list__row">
            <dt>${label}</dt>
            <dd>${AdminUi.escapeHtml(value || '—')}</dd>
          </div>`).join('')}
        ${proofRow}
      </dl>`;
  }

  // Proof size label
  function proofSize(bytes) {
    if (!bytes) return '0 KB';
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
  }

  // Open proof file
  async function viewProof(profile) {
    const tab = window.open('', '_blank');
    try {
      const file = await AdminApi.franchiseProof(profile.id);
      const url = URL.createObjectURL(file);
      if (tab) tab.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      if (tab) tab.close();
      AdminUi.toast(err.message || 'Could not open the franchise proof.', { error: true });
    }
  }

  // Open admin actions
  function open(profile, onDone) {
    // Decide admin actions
    const decide = (apiCall, verb) => async () => {
      await apiCall(profile.id);
      AdminModal.close();
      AdminUi.toast(`${profile.company_name} was ${verb}. An email is on its way to the operator.`);
      onDone();
    };

    const actions = [];
    const needsProof = !profile.franchise_proof;
    if (profile.status !== 'verified') {
      actions.push({
        label: 'Approve',
        variant: 'approve',
        onClick: needsProof ? async () => { throw new Error(PROOF_REQUIRED); } : decide(AdminApi.approveOperator, 'approved'),
      });
    }
    if (profile.status !== 'declined') {
      actions.push({ label: 'Decline', variant: 'decline', onClick: decide(AdminApi.declineOperator, 'declined') });
    }

    const modal = AdminModal.open({ title: 'Operator Registration Details', body: details(profile), actions });
    modal?.querySelector?.('[data-action="view-proof"]')?.addEventListener('click', () => viewProof(profile));
    const approveBtn = modal?.querySelector?.('.btn-lg--approve');
    if (approveBtn && needsProof) {
      approveBtn.disabled = true;
      approveBtn.title = PROOF_REQUIRED;
      approveBtn.insertAdjacentHTML('beforebegin', `<span class="text-warning" data-proof-hint>${PROOF_REQUIRED}</span>`);
    }
  }

  // Bind admin actions
  function bind(container, { findProfile, onDone }) {
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="review-operator"]');
      if (!btn) return;
      const profile = findProfile(btn.dataset.id);
      if (profile) open(profile, onDone);
    });
  }

  return { open, bind };
})();
