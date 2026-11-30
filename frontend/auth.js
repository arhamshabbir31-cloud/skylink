// Shared login helpers for every page
const ROLE_LABELS = {
  admin: 'Administrator',
  airline_staff: 'Airline Staff',
  airport_staff: 'Airport Staff',
  passenger: 'Passenger'
};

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

// Send people who are not logged in to the login page
function requireLoginPage() {
  if (!getSession()) window.location.href = 'login.html';
}

// Top menu bar
function renderNav() {
  const nav = document.getElementById('nav');
  if (!nav) return;
  const u = currentUser();
  nav.innerHTML = `
    <a class="nav-logo" href="index.html">Sky<span>Link</span></a>
    <div class="nav-links">
      <a href="index.html">Flights</a>
      ${u ? `<a href="account.html">My Account</a>` : ''}
    </div>
    <div class="nav-user">
      ${u
        ? `<span class="avatar">${u.name.charAt(0).toUpperCase()}</span>
           <span class="nav-name">${u.name}<small>${ROLE_LABELS[u.role] || u.role}</small></span>
           <button class="btn-ghost" onclick="logout()">Log out</button>`
        : `<a class="btn-ghost" href="login.html">Log in</a>
           <a class="btn-light" href="signup.html">Sign up</a>`}
    </div>`;
}

document.addEventListener('DOMContentLoaded', renderNav);
