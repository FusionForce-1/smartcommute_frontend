// Operator inbox view
const OperatorInboxBadge = {
  // Set inbox badge
  set(count) {
    const badge = document.getElementById('op-inbox-badge');
    if (!badge) return;
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.hidden = !count;
  },

  // Refresh inbox badge
  async refresh() {
    try {
      const { count } = await OperatorApi.operatorInboxUnread();
      OperatorInboxBadge.set(count);
    } catch {
      OperatorInboxBadge.set(0);
    }
  },
};

OperatorRouter.register('operator-inbox', {
  title: 'Operator Inbox',
  heading: 'Operator Announcements',

  // Mount the view
  mount(el) {
    const esc = AdminUi.escapeHtml;
    let recipients = [];
    let inbox;
    let sent;

    el.innerHTML = `
      <div class="op-alerts-layout">
        <form class="op-card" id="om-form" novalidate>
          <h3>Message Other Operators</h3>
          <p class="op-card__sub">Warn other verified operators about a route problem, road closure or anything that affects them too.</p>
          <div class="op-form__grid">
            <div class="op-field op-field--full">
              <label for="om-title">Title</label>
              <input id="om-title" maxlength="100" placeholder="e.g. Road closed on Osmeña Blvd" />
            </div>
            <div class="op-field op-field--full">
              <label for="om-message">Message</label>
              <textarea id="om-message" maxlength="1000" placeholder="What should other operators know?"></textarea>
            </div>
            <div class="op-field op-field--full">
              <label>Send to</label>
              <label class="checkbox-label"><input type="radio" name="om-to" value="all" checked /> All verified operators</label>
              <label class="checkbox-label"><input type="radio" name="om-to" value="pick" /> Only the operators I pick</label>
              <div id="om-recipients" hidden></div>
            </div>
          </div>
          <div class="op-form__error" id="om-error" hidden></div>
          <button type="submit" class="op-btn" id="om-submit" style="width:100%;margin-top:16px;" disabled>Send to Operators</button>
        </form>

        <section>
          <div class="op-page-head">
            <div>
              <h2>Inbox</h2>
              <p id="om-inbox-count">Loading messages…</p>
            </div>
            <button type="button" class="op-btn op-btn--ghost" id="om-read-all">Mark all read</button>
          </div>
          <div id="om-inbox"></div>
          <div class="op-page-head" style="margin-top:24px;">
            <div><h2>Sent by You</h2></div>
          </div>
          <div id="om-sent"></div>
        </section>
      </div>`;

    const form = el.querySelector('#om-form');
    const titleInput = form.querySelector('#om-title');
    const messageInput = form.querySelector('#om-message');
    const recipientsEl = form.querySelector('#om-recipients');
    const errorEl = form.querySelector('#om-error');
    const submitBtn = form.querySelector('#om-submit');
    const inboxEl = el.querySelector('#om-inbox');
    const sentEl = el.querySelector('#om-sent');
    const countEl = el.querySelector('#om-inbox-count');

    // Picking recipients flag
    const picking = () => form.querySelector('input[name="om-to"]:checked').value === 'pick';
    // Picked operator IDs
    const picked = () => [...recipientsEl.querySelectorAll('input[type="checkbox"]:checked')].map((c) => c.value);
    // Form complete check
    const complete = () => titleInput.value.trim() && messageInput.value.trim() && (!picking() || picked().length);

    // Render recipient list
    function renderRecipients() {
      recipientsEl.hidden = !picking();
      recipientsEl.innerHTML = recipients.length
        ? recipients.map((r) => `
            <label class="checkbox-label">
              <input type="checkbox" value="${esc(r.operator_id)}" />
              ${esc(r.company_name || r.name || 'Operator')}${r.company_name && r.name ? ` <span style="color:var(--op-muted)">(${esc(r.name)})</span>` : ''}
            </label>`).join('')
        : '<p class="op-card__sub">No other verified operators yet.</p>';
    }

    form.addEventListener('change', (e) => {
      if (e.target.name === 'om-to') renderRecipients();
      submitBtn.disabled = !complete();
    });
    form.addEventListener('input', () => {
      errorEl.hidden = true;
      submitBtn.disabled = !complete();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!complete()) return;
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending…';
      try {
        const msg = await OperatorApi.sendOperatorMessage({
          title: titleInput.value.trim(),
          message: messageInput.value.trim(),
          recipient_ids: picking() ? picked() : [],
        });
        form.reset();
        renderRecipients();
        sent = [msg, ...(sent || [])];
        renderSent();
        const n = msg.recipient_count;
        AdminUi.toast(`"${msg.title}" was sent to ${n} ${n === 1 ? 'operator' : 'operators'}.`);
      } catch (err) {
        errorEl.textContent = err.message || 'Unable to send the announcement.';
        errorEl.hidden = false;
      } finally {
        submitBtn.textContent = 'Send to Operators';
        submitBtn.disabled = !complete();
      }
    });

    // Inbox card
    function inboxCard(m) {
      return `
        <article class="op-alert ${m.is_read ? 'op-alert--resolved' : ''}" data-id="${esc(m.id)}">
          <div class="op-alert__icon" style="background:var(--op-blue-bg);color:var(--op-blue);">✉</div>
          <div class="op-alert__main">
            <div class="op-alert__chips">
              ${OperatorUi.chip(m.sender_company || m.sender_name || 'Operator', 'blue')}
              ${m.is_read ? '' : OperatorUi.chip('New', 'amber')}
            </div>
            <h4 class="op-alert__title">${esc(m.title)}</h4>
            <p class="op-alert__message">${esc(m.message)}</p>
            <div class="op-alert__foot"><span>🕒 ${esc(OperatorUi.timeAgo(m.created_at))}</span></div>
          </div>
          ${m.is_read ? '' : `<button type="button" class="btn-sm btn-sm--teal" data-action="read" data-id="${esc(m.id)}">Mark read</button>`}
        </article>`;
    }

    // Sent card
    function sentCard(m) {
      const to = m.to_all ? 'All verified operators' : (m.recipient_names || []).filter(Boolean).join(', ');
      return `
        <article class="op-alert">
          <div class="op-alert__icon" style="background:var(--op-green-bg);color:var(--op-green);">➤</div>
          <div class="op-alert__main">
            <h4 class="op-alert__title">${esc(m.title)}</h4>
            <p class="op-alert__message">${esc(m.message)}</p>
            <div class="op-alert__foot">
              <span>🕒 ${esc(OperatorUi.timeAgo(m.created_at))} · To ${esc(to)} (${m.recipient_count})</span>
            </div>
          </div>
        </article>`;
    }

    // Render inbox list
    function renderInbox() {
      const unread = inbox.filter((m) => !m.is_read).length;
      countEl.textContent = `${unread} unread ${unread === 1 ? 'message' : 'messages'}`;
      OperatorInboxBadge.set(unread);
      inboxEl.innerHTML = inbox.length
        ? inbox.map(inboxCard).join('')
        : `<div class="op-card">${AdminUi.stateMessage('No announcements from other operators yet.')}</div>`;
    }

    // Render sent list
    function renderSent() {
      sentEl.innerHTML = sent.length
        ? sent.map(sentCard).join('')
        : `<div class="op-card">${AdminUi.stateMessage('You have not messaged other operators yet.')}</div>`;
    }

    inboxEl.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action="read"]');
      if (!btn || !Array.isArray(inbox)) return;
      btn.disabled = true;
      try {
        const updated = await OperatorApi.markOperatorMessageRead(btn.dataset.id);
        inbox = inbox.map((m) => (m.id === updated.id ? updated : m));
        renderInbox();
      } catch (err) {
        btn.disabled = false;
        AdminUi.toast(err.message, { error: true });
      }
    });

    el.querySelector('#om-read-all').addEventListener('click', async () => {
      try {
        await OperatorApi.markAllOperatorMessagesRead();
        inbox = (inbox || []).map((m) => ({ ...m, is_read: true }));
        renderInbox();
      } catch (err) {
        AdminUi.toast(err.message, { error: true });
      }
    });

    AdminUi.loadInto(inboxEl, () => OperatorApi.operatorInbox(), (list) => {
      inbox = list;
      renderInbox();
    });
    AdminUi.loadInto(sentEl, () => OperatorApi.sentOperatorMessages(), (list) => {
      sent = list;
      renderSent();
    });
    OperatorApi.operatorRecipients().then((list) => {
      recipients = list;
      renderRecipients();
    }).catch(() => {});
  },
});
