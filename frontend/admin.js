// Admin panel: overview, users, airports, aircraft, maintenance, loyalty
if (!hasRole('admin', 'airline_staff')) location.href = currentUser() ? 'index.html' : 'login.html?next=admin.html';

(function () {
  const me = currentUser();
  if (!me) return;
  const isAdmin = me.role === 'admin';
  const body = document.getElementById('tab-body');
  const TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>';
  const SAVE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12l5 5L20 7"/></svg>';
  const ROLE_LIST = ['admin', 'airline_staff', 'airport_staff', 'passenger'];
  let airlines = [], aircraftList = [];

  document.getElementById('who').textContent = isAdmin
    ? 'You can manage users, airports, the fleet, maintenance and loyalty points.'
    : 'Airline staff: you can manage the fleet and maintenance records.';

  // ---------- small helpers ----------
  async function api(url, method = 'GET', data) {
    const r = await apiFetch(url, { method, body: data ? JSON.stringify(data) : undefined });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(json.error || 'Something went wrong');
    return json;
  }
  function confirmBox(text) {
    return new Promise(done => {
      const bg = document.createElement('div');
      bg.className = 'modal-bg';
      bg.innerHTML = `<div class="modal" style="max-width:420px"><h3>Are you sure?</h3><p style="color:var(--muted)">${text}</p>
        <div class="actions"><button class="btn btn-ghost-dark" data-a="no">Cancel</button><button class="btn btn-coral" data-a="yes">Yes, delete</button></div></div>`;
      bg.onclick = e => { const a = e.target.dataset.a; if (a || e.target === bg) { bg.remove(); done(a === 'yes'); } };
      document.body.appendChild(bg);
    });
  }
  function formModal(title, fieldsHtml, onSubmit, extra) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<form class="modal" novalidate><h3>${title}</h3>${fieldsHtml}<div id="m-extra"></div>
      <div class="actions"><button type="button" class="btn btn-ghost-dark" data-close>Cancel</button><button class="btn btn-coral" type="submit">Save</button></div></form>`;
    document.body.appendChild(bg);
    const form = bg.querySelector('form');
    const close = () => bg.remove();
    bg.addEventListener('click', e => { if (e.target === bg || e.target.dataset.close !== undefined) close(); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      try { await onSubmit(Object.fromEntries(new FormData(form))); close(); }
      catch (err) { toast(err.message, 'bad'); }
    });
    if (extra) extra(form);
    form.querySelector('input, select')?.focus();
  }
  const field = (label, name, attrs = '') => `<div class="field"><label>${label}</label><input name="${name}" ${attrs}></div>`;
  function searchBar(placeholder, onInput, addLabel, onAdd) {
    return { html: `<div class="toolbar"><div class="field"><label>Search</label><input id="q" placeholder="${placeholder}"></div>${addLabel ? `<button class="btn btn-coral" id="add">+ ${addLabel}</button>` : ''}</div>`,
             bind() { document.getElementById('q').oninput = e => onInput(e.target.value.toLowerCase()); if (addLabel) document.getElementById('add').onclick = onAdd; } };
  }
  const rowsIn = (tbody) => tbody.querySelectorAll('tr').forEach((tr, i) => tr.style.animationDelay = `${Math.min(i, 12) * .04}s`);

  // ---------- overview tiles ----------
  async function overview() {
    const o = await api('/api/admin/overview');
    const tiles = [['users', 'Users'], ['airlines', 'Airlines'], ['airports', 'Airports'], ['aircraft', 'Aircraft'], ['service_due', 'Service due in 14 days'], ['loyalty_members', 'Loyalty members']];
    const box = document.getElementById('overview');
    box.innerHTML = tiles.map(([k, l], i) => `<div class="ov reveal ${k === 'service_due' && o[k] ? 'warn' : ''}" style="--d:${i * .06}s"><strong data-n="${o[k]}">0</strong><span>${l}</span></div>`).join('');
    initReveal(box);
    box.querySelectorAll('strong').forEach(el => countUp(el, Number(el.dataset.n), 1200));
  }

  // ---------- tabs ----------
  const TABS = [
    ['users', 'Users', isAdmin, renderUsers],
    ['airports', 'Airports', isAdmin, renderAirports],
    ['aircraft', 'Aircraft', true, renderAircraft],
    ['maintenance', 'Maintenance', true, renderMaintenance],
    ['loyalty', 'Loyalty', isAdmin, renderLoyalty]
  ].filter(t => t[2]);
  const tabsEl = document.getElementById('tabs');
  tabsEl.insertAdjacentHTML('beforeend', TABS.map(([k, l]) => `<button data-t="${k}">${l}</button>`).join(''));
  const pill = tabsEl.querySelector('.pillbg');
  function openTab(key) {
    tabsEl.querySelectorAll('button').forEach(b => {
      const on = b.dataset.t === key; b.classList.toggle('on', on);
      if (on) { pill.style.left = `${b.offsetLeft}px`; pill.style.width = `${b.offsetWidth}px`; }
    });
    try { localStorage.setItem('skylink_admin_tab', key); } catch {}
    body.innerHTML = '<div class="skeleton" style="height:240px"></div>';
    TABS.find(t => t[0] === key)[3]().catch(err => { body.innerHTML = `<p style="color:var(--bad)">${escapeHtml(err.message)}</p>`; });
  }
  tabsEl.querySelectorAll('button').forEach(b => b.onclick = () => openTab(b.dataset.t));

  // ---------- users ----------
  async function renderUsers() {
    const users = await api('/api/admin/users');
    const bar = searchBar('Name or email', q => draw(users.filter(u => (u.name + u.email).toLowerCase().includes(q))));
    body.innerHTML = bar.html + '<div class="desk-table-wrap"><table class="atable"><thead><tr><th>#</th><th>Name</th><th>Email</th><th>Role</th><th>Bookings</th><th>Joined</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>';
    bar.bind();
    function draw(list) {
      const tb = document.getElementById('tb');
      tb.innerHTML = list.map(u => `<tr>
        <td>${u.user_id}</td><td><b>${escapeHtml(u.name)}</b>${u.user_id === me.user_id ? ' <small style="color:var(--coral)">(you)</small>' : ''}</td>
        <td>${escapeHtml(u.email)}</td>
        <td><select data-role="${u.user_id}">${ROLE_LIST.map(r => `<option value="${r}" ${r === u.role ? 'selected' : ''}>${ROLE_LABELS[r]}</option>`).join('')}</select></td>
        <td>${u.bookings}</td><td>${fmtDay(u.created_at)}</td>
        <td><button class="icon-btn" data-del="${u.user_id}" title="Delete">${TRASH}</button></td></tr>`).join('');
      rowsIn(tb);
      tb.querySelectorAll('[data-role]').forEach(sel => sel.onchange = async () => {
        try { await api(`/api/admin/users/${sel.dataset.role}`, 'PATCH', { role: sel.value }); toast('Role updated', 'ok'); }
        catch (e) { toast(e.message, 'bad'); renderUsers(); }
      });
      tb.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
        if (!await confirmBox('This user account will be removed.')) return;
        try { await api(`/api/admin/users/${btn.dataset.del}`, 'DELETE'); toast('User deleted', 'ok'); renderUsers(); overview(); }
        catch (e) { toast(e.message, 'bad'); }
      });
    }
    draw(users);
  }

  // ---------- airports ----------
  async function renderAirports() {
    const list = await (await fetch('/api/airports')).json();
    const bar = searchBar('City or code', q => draw(list.filter(a => (a.city + a.iata_code + a.name).toLowerCase().includes(q))), 'Airport', () =>
      formModal('New airport', `<div class="grid2">${field('Airport name', 'name', 'required')}${field('Code (3 letters)', 'iata_code', 'maxlength="3" style="text-transform:uppercase" required')}${field('City', 'city', 'required')}${field('Country', 'country', 'required')}</div>`,
        async d => { await api('/api/admin/airports', 'POST', d); toast('Airport added', 'ok'); renderAirports(); overview(); }));
    body.innerHTML = bar.html + '<div class="desk-table-wrap"><table class="atable"><thead><tr><th>Code</th><th>Airport</th><th>City</th><th>Country</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>';
    bar.bind();
    function draw(rows) {
      const tb = document.getElementById('tb');
      tb.innerHTML = rows.map(a => `<tr><td style="font-family:var(--display);font-size:24px;font-weight:800">${a.iata_code}</td><td>${escapeHtml(a.name)}</td><td>${escapeHtml(a.city)}</td><td>${escapeHtml(a.country)}</td>
        <td><button class="icon-btn" data-del="${a.airport_id}" title="Delete">${TRASH}</button></td></tr>`).join('');
      rowsIn(tb);
      tb.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
        if (!await confirmBox('This airport will be deleted.')) return;
        try { await api(`/api/admin/airports/${btn.dataset.del}`, 'DELETE'); toast('Airport deleted', 'ok'); renderAirports(); overview(); }
        catch (e) { toast(e.message, 'bad'); }
      });
    }
    draw(list);
  }

  // ---------- aircraft ----------
  async function renderAircraft() {
    [aircraftList, airlines] = await Promise.all([api('/api/admin/aircraft'), api('/api/airlines')]);
    const bar = searchBar('Model or registration', q => draw(aircraftList.filter(a => (a.model + a.registration_no + a.airline_name).toLowerCase().includes(q))), 'Aircraft', addAircraft);
    body.innerHTML = bar.html + '<div class="desk-table-wrap"><table class="atable"><thead><tr><th>Registration</th><th>Model</th><th>Airline</th><th>Seats</th><th>Upcoming flights</th><th>Next service</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>';
    bar.bind();
    function draw(rows) {
      const tb = document.getElementById('tb');
      tb.innerHTML = rows.map(a => `<tr><td><b>${a.registration_no}</b></td><td>${escapeHtml(a.model)}</td><td>${escapeHtml(a.airline_name)}</td>
        <td>${a.business_seats + a.economy_seats} <small style="color:var(--muted)">(${a.business_seats} business, ${a.economy_seats} economy)</small></td>
        <td>${a.upcoming_flights}</td><td>${a.next_service ? fmtDay(a.next_service) : '<small style="color:var(--muted)">No record</small>'}</td>
        <td><button class="icon-btn" data-del="${a.aircraft_id}" title="Delete">${TRASH}</button></td></tr>`).join('');
      rowsIn(tb);
      tb.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
        if (!await confirmBox('This aircraft and its seat map will be deleted.')) return;
        try { await api(`/api/admin/aircraft/${btn.dataset.del}`, 'DELETE'); toast('Aircraft deleted', 'ok'); renderAircraft(); overview(); }
        catch (e) { toast(e.message, 'bad'); }
      });
    }
    draw(aircraftList);
  }

  function addAircraft() {
    formModal('New aircraft', `
      <div class="grid2">
        <div class="field"><label>Airline</label><select name="airline_id">${airlines.map(a => `<option value="${a.airline_id}">${escapeHtml(a.name)}</option>`).join('')}</select></div>
        ${field('Model', 'model', 'placeholder="Airbus A320" required')}
        ${field('Registration', 'registration_no', 'placeholder="AP-SLD" style="text-transform:uppercase" required')}
        <div></div>
        ${field('Business rows (0-6)', 'business_rows', 'type="number" min="0" max="6" value="2"')}
        ${field('Economy rows (1-30)', 'economy_rows', 'type="number" min="1" max="30" value="6"')}
      </div>
      <div class="seat-preview" id="sp"></div>`,
      async d => { await api('/api/admin/aircraft', 'POST', d); toast('Aircraft and seats created', 'ok'); renderAircraft(); overview(); },
      form => {
        const draw = () => {
          const b = Math.min(Math.max(Number(form.business_rows.value) || 0, 0), 6), e = Math.min(Math.max(Number(form.economy_rows.value) || 1, 1), 30);
          const row = (cls, k) => `<div class="r">${['', '', 's', '', ''].map((x, i) => x ? '<span></span>' : `<i class="${cls}" style="animation-delay:${k * .02}s"></i>`).join('')}</div>`;
          document.getElementById('sp').innerHTML = `<p>${(b + e) * 4} seats · ${b * 4} business · ${e * 4} economy</p>` +
            Array.from({ length: b }, (_, k) => row('b', k)).join('') + Array.from({ length: e }, (_, k) => row('', b + k)).join('');
        };
        form.business_rows.oninput = draw; form.economy_rows.oninput = draw; draw();
      });
  }

  // ---------- maintenance ----------
  async function renderMaintenance() {
    const [records, planes] = await Promise.all([api('/api/admin/maintenance'), api('/api/admin/aircraft')]);
    const bar = searchBar('Aircraft or description', q => draw(records.filter(m => (m.registration_no + m.model + (m.description || '')).toLowerCase().includes(q))), 'Service record', () =>
      formModal('New service record', `
        <div class="field" style="margin-bottom:12px"><label>Aircraft</label><select name="aircraft_id">${planes.map(p => `<option value="${p.aircraft_id}">${p.registration_no} · ${escapeHtml(p.model)}</option>`).join('')}</select></div>
        <div class="grid2">${field('Service date', 'service_date', `type="date" value="${isoDate(new Date())}" required`)}${field('Next service', 'next_service_date', `type="date" value="${isoDate(addDays(new Date(), 90))}"`)}</div>
        <div class="field" style="margin-top:12px"><label>What was done</label><input name="description" placeholder="Engine check, tyres replaced..."></div>`,
        async d => { await api('/api/admin/maintenance', 'POST', d); toast('Service record saved', 'ok'); renderMaintenance(); overview(); }));
    body.innerHTML = bar.html + '<div class="desk-table-wrap"><table class="atable"><thead><tr><th>Aircraft</th><th>Service date</th><th>What was done</th><th>Next service</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>';
    bar.bind();
    function draw(rows) {
      const tb = document.getElementById('tb');
      tb.innerHTML = rows.map(m => {
        const d = m.days_left;
        const cls = d === null ? '' : d < 0 ? 'over' : d <= 14 ? 'soon' : 'ok';
        const txt = d === null ? 'Not set' : d < 0 ? `Overdue by ${-d} days` : d === 0 ? 'Due today' : `In ${d} days`;
        const pct = d === null ? 0 : Math.max(4, Math.min(100, 100 - d / 90 * 100));
        return `<tr><td><b>${m.registration_no}</b><br><small style="color:var(--muted)">${escapeHtml(m.model)}</small></td>
          <td>${fmtDay(m.service_date)}</td><td>${escapeHtml(m.description || '—')}</td>
          <td>${m.next_service_date ? `<div class="due ${cls}"><b>${fmtDay(m.next_service_date)} · ${txt}</b><div class="bar"><i data-w="${pct}"></i></div></div>` : '—'}</td>
          <td><button class="icon-btn" data-del="${m.maintenance_id}" title="Delete">${TRASH}</button></td></tr>`;
      }).join('');
      rowsIn(tb);
      setTimeout(() => tb.querySelectorAll('.bar i').forEach(i => i.style.width = `${i.dataset.w}%`), 200);
      tb.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
        if (!await confirmBox('This service record will be deleted.')) return;
        try { await api(`/api/admin/maintenance/${btn.dataset.del}`, 'DELETE'); toast('Record deleted', 'ok'); renderMaintenance(); overview(); }
        catch (e) { toast(e.message, 'bad'); }
      });
    }
    draw(records);
  }

  // ---------- loyalty ----------
  async function renderLoyalty() {
    const list = await api('/api/admin/loyalty');
    const bar = searchBar('Name or passport', q => draw(list.filter(l => (l.full_name + l.passport_no).toLowerCase().includes(q))));
    body.innerHTML = bar.html + '<p style="color:var(--muted);font-size:14px;margin:-6px 0 12px">Silver from 0 · Gold from 1,000 · Platinum from 5,000 points. Change points and press ✓ to save.</p>' +
      '<div class="desk-table-wrap"><table class="atable"><thead><tr><th>Passenger</th><th>Passport</th><th>Trips</th><th>Tier</th><th>Points</th><th></th></tr></thead><tbody id="tb"></tbody></table></div>';
    bar.bind();
    function draw(rows) {
      const tb = document.getElementById('tb');
      tb.innerHTML = rows.map(l => `<tr><td><b>${escapeHtml(l.full_name)}</b></td><td>${escapeHtml(l.passport_no)}</td><td>${l.trips}</td>
        <td><span class="tier-badge ${l.tier}">${l.tier}</span></td>
        <td><input type="number" min="0" value="${l.points}" data-p="${l.passenger_id}"></td>
        <td><button class="icon-btn save" data-save="${l.passenger_id}" title="Save">${SAVE}</button></td></tr>`).join('');
      rowsIn(tb);
      tb.querySelectorAll('[data-save]').forEach(btn => btn.onclick = async () => {
        const inp = tb.querySelector(`[data-p="${btn.dataset.save}"]`);
        try {
          const r = await api(`/api/admin/loyalty/${btn.dataset.save}`, 'PATCH', { points: inp.value });
          const badge = btn.closest('tr').querySelector('.tier-badge');
          badge.className = `tier-badge ${r.tier}`; badge.textContent = r.tier; badge.style.animation = 'pop .45s';
          toast(`Saved · ${r.tier}`, 'ok');
        } catch (e) { toast(e.message, 'bad'); }
      });
    }
    draw(list);
  }

  overview();
  let start = TABS[0][0];
  try { const saved = localStorage.getItem('skylink_admin_tab'); if (TABS.some(t => t[0] === saved)) start = saved; } catch {}
  requestAnimationFrame(() => openTab(start));
})();
