// Shared login helpers + top menu for every page
const ROLE_LABELS = {
  admin: 'Administrator',
  airline_staff: 'Airline Staff',
  airport_staff: 'Airport Staff',
  passenger: 'Passenger'
};
const STAFF_ROLES = ['admin', 'airline_staff', 'airport_staff'];

// Small plane icon used all over the site
const PLANE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>';

function getSession() {
  try { return JSON.parse(localStorage.getItem('skylink_session')) || null; }
  catch { return null; }
}

function saveSession(token, user) {
  try { localStorage.setItem('skylink_session', JSON.stringify({ token, user })); } catch {}
}

function logout() {
  try { localStorage.removeItem('skylink_session'); } catch {}
  window.location.href = 'login.html';
}

function currentUser() {
  const s = getSession();
  return s ? s.user : null;
}

function hasRole(...roles) {
  const u = currentUser();
  return !!u && roles.includes(u.role);
}

// fetch() that sends the login token automatically
async function apiFetch(url, options = {}) {
  const s = getSession();
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (s) headers.Authorization = `Bearer ${s.token}`;
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401 && s) { logout(); }
  return res;
}

// Send people who are not logged in to the login page (and come back after)
function requireLoginPage() {
  if (!getSession()) {
    const next = encodeURIComponent(location.pathname.split('/').pop() + location.search);
    window.location.href = `login.html?next=${next}`;
  }
}

// Only allow going back to our own pages after login
function safeNext(fallback) {
  const next = new URLSearchParams(location.search).get('next') || '';
  return /^[a-z0-9_-]+\.html(\?[^#]*)?$/i.test(next) ? next : fallback;
}

// Top menu bar
function renderNav() {
  const nav = document.getElementById('nav');
  if (!nav) return;
  const u = currentUser();
  const here = location.pathname.split('/').pop() || 'index.html';
  const link = (href, text) => `<a href="${href}" class="${here === href ? 'active' : ''}">${text}</a>`;
  const first = u ? u.name.trim().charAt(0).toUpperCase() : '';

  nav.classList.add('site-nav');
  nav.innerHTML = `
    <a class="sn-logo" href="index.html"><span class="mark">${PLANE_SVG}</span><span>Sky<em>Link</em></span></a>
    <button class="sn-burger" aria-label="Menu"><span></span></button>
    <div class="sn-links">
      ${link('index.html', 'Home')}
      ${link('search.html', 'Book a Flight')}
      ${u ? link('trips.html', 'My Trips') : ''}
      ${u && STAFF_ROLES.includes(u.role) ? link('flights.html', 'Manage Flights') : ''}
      ${u && STAFF_ROLES.includes(u.role) ? link('airport.html', 'Airport Desk') : ''}
      ${u && ['admin', 'airline_staff'].includes(u.role) ? link('admin.html', 'Admin') : ''}
      ${u ? link('account.html', 'Account') : ''}
    </div>
    <div class="sn-user">
      ${u
        ? `<button class="sn-bell" id="sn-bell" aria-label="Notifications"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg></button>
           <span class="sn-avatar">${first}</span>
           <span class="sn-name">${escapeHtml(u.name)}<small>${ROLE_LABELS[u.role] || u.role}</small></span>
           <button class="sn-btn" onclick="logout()">Log out</button>`
        : `<a class="sn-btn" href="login.html">Log in</a>
           <a class="sn-btn solid" href="signup.html">Sign up</a>`}
    </div>`;
  nav.querySelector('.sn-burger').addEventListener('click', () => nav.classList.toggle('open'));

  if (u) initBell(nav);

  // On the home page the menu sits over the hero and turns solid on scroll
  if (nav.classList.contains('over-hero')) {
    const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }
}

// Notification bell: unread count, list, mark as read when opened
function initBell(nav) {
  const bell = nav.querySelector('#sn-bell');
  if (!bell) return;
  let notes = [], lastUnread = -1;
  const timeAgo = d => {
    const m = Math.round((Date.now() - new Date(d)) / 60000);
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  };
  async function refresh() {
    try {
      const r = await apiFetch('/api/notifications/mine');
      if (!r.ok) return;
      notes = await r.json();
      const unread = notes.filter(n => !n.is_read).length;
      bell.querySelector('b')?.remove();
      if (unread) bell.insertAdjacentHTML('beforeend', `<b>${unread > 9 ? '9+' : unread}</b>`);
      if (lastUnread >= 0 && unread > lastUnread) { bell.classList.remove('ring'); void bell.offsetWidth; bell.classList.add('ring'); }
      lastUnread = unread;
    } catch {}
  }
  bell.addEventListener('click', async e => {
    e.stopPropagation();
    const open = nav.querySelector('.sn-panel');
    if (open) { open.remove(); return; }
    const panel = document.createElement('div');
    panel.className = 'sn-panel';
    panel.innerHTML = `<h4>Notifications</h4>` + (notes.length
      ? notes.map(n => `<div class="sn-note ${n.is_read ? '' : 'unread'}"><i></i><div>${escapeHtml(n.message)}<small>${timeAgo(n.created_at)}</small></div></div>`).join('')
      : '<div class="sn-empty">No notifications yet</div>');
    panel.addEventListener('click', ev => ev.stopPropagation());
    nav.appendChild(panel);
    if (notes.some(n => !n.is_read)) {
      await apiFetch('/api/notifications/read-all', { method: 'PATCH' });
      notes.forEach(n => n.is_read = true);
      bell.querySelector('b')?.remove(); lastUnread = 0;
    }
  });
  document.addEventListener('click', () => nav.querySelector('.sn-panel')?.remove());
  refresh();
  setInterval(refresh, 30000);
}

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

document.addEventListener('DOMContentLoaded', renderNav);
