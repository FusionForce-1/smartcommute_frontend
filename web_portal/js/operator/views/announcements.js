// Operator announcements view
OperatorRouter.register('announcements', {
  title: 'Announcements',
  heading: 'Announcements',

  // Mount the view
  mount(el) {
    const esc = AdminUi.escapeHtml;
    const ROUTE_CODES_SHOWN = 3;
    let notices;
    let targets = [];
    let severity = 'info';
    let requestId = null;
    const busy = new Set();

    el.innerHTML = `
      <div class="op-alerts-layout">
        <form class="op-card" id="notice-form" novalidate>
          <h3>New Announcement</h3>
          <p class="op-card__sub">Notify the commuters on your routes about service changes.</p>
          <div class="op-form__grid">
            <div class="op-field op-field--full">
              <label for="af-category">Type</label>
              <select id="af-category">
                ${Object.entries(OperatorUi.NOTICE_CATEGORY)
                  .map(([value, label]) => `<option value="${value}">${esc(label)}</option>`).join('')}
              </select>
            </div>
            <div class="op-field op-field--full">
              <label for="af-title">Title</label>
              <input id="af-title" maxlength="100" placeholder="Short heading" />
            </div>
            <div class="op-field op-field--full">
              <label for="af-message">Message</label>
              <textarea id="af-message" maxlength="1000" placeholder="Describe the service update..."></textarea>
            </div>
            <div class="op-field op-field--full" id="af-severity-field">
              <label>Severity</label>
              <div class="op-severity" id="af-severity">
                ${Object.entries(OperatorUi.SEVERITY).map(([value, s]) => `
                  <button type="button" data-severity="${value}">${s.button}</button>`).join('')}
              </div>
            </div>
            <div class="op-field op-field--full">
              <label for="af-route">Route</label>
              <select id="af-route"><option value="">All your routes</option></select>
            </div>
            <div class="op-field op-field--full">
              <label class="checkbox-label"><input type="checkbox" id="af-schedule" /> Schedule for later</label>
              <input id="af-publish-at" type="datetime-local" hidden />
            </div>
          </div>
          <div class="op-form__error" id="af-error" hidden></div>
          <button type="submit" class="op-btn" id="af-submit" style="width:100%;margin-top:16px;" disabled>Send Announcement</button>
        </form>

        <section>
          <div class="op-page-head">
            <div>
              <h2>Sent Announcements</h2>
              <p id="notice-count">Loading announcements…</p>
            </div>
          </div>
          <div id="notice-list"></div>
        </section>
      </div>`;

    const form = el.querySelector('#notice-form');
    const categorySelect = form.querySelector('#af-category');
    const titleInput = form.querySelector('#af-title');
    const messageInput = form.querySelector('#af-message');
    const routeSelect = form.querySelector('#af-route');
    const severityField = form.querySelector('#af-severity-field');
    const severityEl = form.querySelector('#af-severity');
    const errorEl = form.querySelector('#af-error');
    const submitBtn = form.querySelector('#af-submit');
    const listEl = el.querySelector('#notice-list');
    const countEl = el.querySelector('#notice-count');
    const scheduleBox = form.querySelector('#af-schedule');
    const publishInput = form.querySelector('#af-publish-at');

    // Local datetime value
    const localValue = (date) => {
      const pad = (n) => String(n).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    };
    // Scheduled time label (a time without a zone is UTC)
    const whenLabel = (iso) => {
      const date = OperatorUi.parseDate(iso);
      return date ? date.toLocaleString([], {
        month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
      }) : '';
    };
    // Read publish time
    function readPublishAt(input) {
      if (!input.value) throw new Error('Pick the date and time to publish.');
      const when = new Date(input.value);
      if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) throw new Error('Pick a publish time in the future.');
      return when.toISOString();
    }

    scheduleBox.addEventListener('change', () => {
      publishInput.hidden = !scheduleBox.checked;
      if (scheduleBox.checked && !publishInput.value) publishInput.value = localValue(new Date(Date.now() + 60 * 60 * 1000));
      publishInput.min = localValue(new Date());
      submitBtn.textContent = scheduleBox.checked ? 'Schedule Announcement' : 'Send Announcement';
    });


    // Render severity
    function renderSeverity() {
      severityField.hidden = categorySelect.value !== 'service_alert';
      severityEl.querySelectorAll('[data-severity]').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.severity === severity);
        b.setAttribute('aria-pressed', String(b.dataset.severity === severity));
      });
    }

    // Render route options
    function renderRouteOptions() {
      const current = routeSelect.value;
      routeSelect.innerHTML = `<option value="">All your routes</option>${targets
        .map((t) => `<option value="${esc(t.route_id)}">${esc([t.route_code, t.route_name].filter(Boolean).join(' – '))}</option>`)
        .join('')}`;
      if (targets.some((t) => t.route_id === current)) routeSelect.value = current;
    }

    // Announcements complete
    const complete = () => titleInput.value.trim() && messageInput.value.trim();

    form.addEventListener('input', () => {
      errorEl.hidden = true;
      requestId = null;
      submitBtn.disabled = !complete();
      renderSeverity();
    });

    severityEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-severity]');
      if (!btn) return;
      severity = btn.dataset.severity;
      requestId = null;
      renderSeverity();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!complete()) return;
      let publishAt = null;
      try {
        if (scheduleBox.checked) publishAt = readPublishAt(publishInput);
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.hidden = false;
        return;
      }
      requestId ??= OperatorUi.requestId();
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending…';
      try {
        const notice = await OperatorApi.sendNotice({
          publish_at: publishAt,
          category: categorySelect.value,
          severity,
          title: titleInput.value.trim(),
          message: messageInput.value.trim(),
          route_id: routeSelect.value,
          client_request_id: requestId,
        });
        requestId = null;
        form.reset();
        publishInput.hidden = true;
        severity = 'info';
        renderSeverity();
        if (Array.isArray(notices)) {
          notices = [notice, ...notices.filter((n) => n.id !== notice.id)];
          renderList();
        }
        const n = notice.recipient_count;
        AdminUi.toast(notice.status === 'scheduled'
          ? `"${notice.title}" is scheduled for ${whenLabel(notice.publish_at)}.`
          : `"${notice.title}" was sent to ${n} ${n === 1 ? 'commuter' : 'commuters'}.`);
      } catch (err) {
        errorEl.textContent = err.message || 'Unable to send the announcement.';
        errorEl.hidden = false;
      } finally {
        submitBtn.textContent = scheduleBox.checked ? 'Schedule Announcement' : 'Send Announcement';
        submitBtn.disabled = !complete();
      }
    });


    // Routes chip
    function routesChip(codes) {
      if (!codes.length) return OperatorUi.chip('Your routes');
      const shown = codes.slice(0, ROUTE_CODES_SHOWN).join(', ');
      const more = codes.length - ROUTE_CODES_SHOWN;
      return OperatorUi.chip(more > 0 ? `${shown} +${more} more` : shown);
    }

    // Notice card
    function noticeCard(n) {
      const isAlert = n.category === 'service_alert';
      const sev = OperatorUi.SEVERITY[n.severity] || OperatorUi.SEVERITY.info;
      const tone = isAlert ? sev.tone : n.category === 'promotion' ? 'green' : 'blue';
      const withdrawn = Boolean(n.withdrawn_at);
      const scheduled = n.status === 'scheduled';
      const isBusy = busy.has(n.id);
      const variant = withdrawn ? 'op-alert--resolved' : isAlert && n.severity !== 'info' ? `op-alert--${n.severity}` : '';
      const reached = `${n.recipient_count} ${n.recipient_count === 1 ? 'commuter' : 'commuters'}`;
      return `
        <article class="op-alert ${variant}">
          <div class="op-alert__icon" style="background:var(--op-${tone}-bg);color:var(--op-${tone});">!</div>
          <div class="op-alert__main">
            <div class="op-alert__chips">
              ${OperatorUi.chip(OperatorUi.NOTICE_CATEGORY[n.category] || n.category, isAlert ? '' : tone)}
              ${isAlert ? OperatorUi.chip(sev.label, sev.tone) : ''}
              ${routesChip(n.route_codes || [])}
              ${scheduled ? OperatorUi.chip(`Scheduled for ${whenLabel(n.publish_at)}`, 'amber') : ''}
              ${withdrawn ? `<span style="color:var(--op-muted);font-size:0.75rem;font-weight:600;">${n.delivered_at || !n.publish_at ? 'Withdrawn' : 'Cancelled'}</span>` : ''}
            </div>
            <h4 class="op-alert__title">${esc(n.title)}</h4>
            <p class="op-alert__message">${esc(n.message)}</p>
            <div class="op-alert__foot">
              <span>${scheduled ? `🕒 Goes out ${esc(whenLabel(n.publish_at))} · not sent yet` : `🕒 ${esc(OperatorUi.timeAgo(n.delivered_at || n.created_at))} · Reached ${reached}`}</span>
              ${withdrawn ? `<span>Withdrawn ${esc(OperatorUi.timeAgo(n.withdrawn_at))}</span>` : ''}
            </div>
          </div>
          ${withdrawn ? '' : `
            ${scheduled ? `<button type="button" class="btn-sm btn-sm--teal" data-action="edit" data-id="${n.id}" ${isBusy ? 'disabled' : ''}>Edit</button>` : ''}
            <button type="button" class="op-icon-btn op-icon-btn--plain" data-action="withdraw" data-id="${n.id}"
              title="${scheduled ? 'Cancel scheduled announcement' : 'Withdraw announcement'}" aria-label="${scheduled ? 'Cancel scheduled announcement' : 'Withdraw announcement'}" ${isBusy ? 'disabled' : ''}>${OperatorUi.TRASH_ICON}</button>`}
        </article>`;
    }

    // Render list
    function renderList() {
      const ordered = [...notices.filter((n) => !n.withdrawn_at), ...notices.filter((n) => n.withdrawn_at)];
      const active = notices.length - notices.filter((n) => n.withdrawn_at).length;
      countEl.textContent = `${active} active ${active === 1 ? 'announcement' : 'announcements'}`;
      listEl.innerHTML = ordered.length
        ? ordered.map(noticeCard).join('')
        : `<div class="op-card">${AdminUi.stateMessage('Nothing sent yet. Announcements you send will appear here.')}</div>`;
    }

    // Load announcements
    function load() {
      notices = undefined;
      AdminUi.loadInto(listEl, () => OperatorApi.sentNotices(), (list) => {
        notices = list;
        renderList();
      }).then(() => {
        if (!Array.isArray(notices)) countEl.textContent = '';
      });
      OperatorApi.noticeTargets().then((list) => {
        targets = list;
        renderRouteOptions();
      }).catch(() => {});
    }

    // Open scheduled edit
    function openEdit(notice) {
      AdminModal.open({
        title: 'Edit Scheduled Announcement',
        size: 'sm',
        body: `
          <form novalidate>
            <div class="form-field">
              <label for="ae-title">Title</label>
              <input id="ae-title" maxlength="100" value="${esc(notice.title)}" />
            </div>
            <div class="form-field">
              <label for="ae-message">Message</label>
              <textarea id="ae-message" maxlength="1000" rows="5">${esc(notice.message)}</textarea>
            </div>
            <div class="form-field">
              <label for="ae-publish-at">Publish on</label>
              <input id="ae-publish-at" type="datetime-local" value="${localValue(OperatorUi.parseDate(notice.publish_at) || new Date())}" min="${localValue(new Date())}" />
            </div>
          </form>`,
        actions: [
          { label: 'Cancel', variant: 'ghost', onClick: AdminModal.close },
          {
            label: 'Save',
            variant: 'primary',
            onClick: async (m) => {
              const title = m.querySelector('#ae-title').value.trim();
              const message = m.querySelector('#ae-message').value.trim();
              if (!title || !message) throw new Error('Enter a title and a message.');
              const updated = await OperatorApi.editNotice(notice.id, {
                title, message, publish_at: readPublishAt(m.querySelector('#ae-publish-at')),
              });
              notices = notices.map((n) => (n.id === notice.id ? updated : n));
              AdminModal.close();
              renderList();
              AdminUi.toast(`"${updated.title}" is scheduled for ${whenLabel(updated.publish_at)}.`);
            },
          },
        ],
      });
    }

    // Confirm withdraw
    function confirmWithdraw(notice) {
      if (notice.status === 'scheduled') {
        AdminModal.confirm({
          title: 'Cancel scheduled announcement?',
          message: `"${notice.title}" will not be sent. This cannot be undone.`,
          confirmLabel: 'Cancel announcement',
          onConfirm: async () => {
            busy.add(notice.id);
            try {
              const updated = await OperatorApi.withdrawNotice(notice.id);
              notices = notices.map((n) => (n.id === notice.id ? updated : n));
              AdminUi.toast('Scheduled announcement cancelled.');
            } finally {
              busy.delete(notice.id);
              renderList();
            }
          },
        });
        return;
      }
      AdminModal.confirm({
        title: 'Withdraw announcement?',
        message: `"${notice.title}" will be removed from every commuter's inbox. This cannot be undone.`,
        confirmLabel: 'Withdraw',
        onConfirm: async () => {
          busy.add(notice.id);
          try {
            const updated = await OperatorApi.withdrawNotice(notice.id);
            notices = notices.map((n) => (n.id === notice.id ? updated : n));
            AdminUi.toast('Announcement withdrawn.');
          } finally {
            busy.delete(notice.id);
            renderList();
          }
        },
      });
    }

    listEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="withdraw"], [data-action="edit"]');
      if (!btn || !Array.isArray(notices)) return;
      const notice = notices.find((n) => n.id === btn.dataset.id);
      if (!notice) return;
      if (btn.dataset.action === 'edit') openEdit(notice);
      else confirmWithdraw(notice);
    });

    renderSeverity();
    load();
  },
});
