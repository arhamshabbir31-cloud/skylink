// Shared formatting + animation helpers (Day 4)
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const fmtPKR = n => 'PKR ' + Math.round(Number(n) || 0).toLocaleString('en-US');
const fmtTime = d => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const fmtDay = d => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtLongDate = d => new Date(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const minutesBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000);
const fmtDuration = mins => `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;

// yyyy-mm-dd in the user's own time zone
function isoDate(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

// Fade / slide elements with class "reveal" into view while scrolling
function initReveal(root = document) {
  const items = root.querySelectorAll('.reveal:not(.in), [data-reveal]:not(.in)');
  if (REDUCED_MOTION || !('IntersectionObserver' in window)) {
    items.forEach(el => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
  items.forEach(el => io.observe(el));
}

// Count a number up from 0 (used for the stats)
function countUp(el, to, duration = 1600) {
  if (REDUCED_MOTION) { el.textContent = to.toLocaleString('en-US'); return; }
  const start = performance.now();
  const tick = now => {
    const p = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - p, 4);
    el.textContent = Math.round(to * eased).toLocaleString('en-US');
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Small message at the bottom of the screen
function toast(message, type = '') {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = message;
  document.body.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, 3600);
}

// Cards that tilt towards the mouse
function initTilt(selector) {
  if (REDUCED_MOTION || matchMedia('(hover: none)').matches) return;
  document.querySelectorAll(selector).forEach(card => {
    card.addEventListener('mousemove', e => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.style.transform = `perspective(900px) rotateY(${(x - .5) * 10}deg) rotateX(${(.5 - y) * 10}deg) translateY(-6px)`;
      card.style.setProperty('--mx', `${x * 100}%`);
      card.style.setProperty('--my', `${y * 100}%`);
    });
    card.addEventListener('mouseleave', () => { card.style.transform = ''; });
  });
}

// Fill From / To selects with airports from the database
async function loadAirportSelects(fromSel, toSel, fromVal, toVal) {
  const airports = await (await fetch('/api/airports')).json();
  const opts = airports.map(a => `<option value="${a.airport_id}">${escapeHtml(a.city)} (${a.iata_code})</option>`).join('');
  fromSel.innerHTML = opts; toSel.innerHTML = opts;
  fromSel.value = fromVal || airports[0]?.airport_id;
  toSel.value = toVal || airports.find(a => String(a.airport_id) !== String(fromSel.value))?.airport_id;
  const sync = () => {
    [fromSel, toSel].forEach(sel => {
      const small = sel.parentElement.querySelector('small');
      const a = airports.find(x => String(x.airport_id) === sel.value);
      if (small && a) small.textContent = a.name;
    });
  };
  fromSel.addEventListener('change', sync); toSel.addEventListener('change', sync); sync();
  return airports;
}

// Swap button between From and To
function initSwap(btn, fromSel, toSel) {
  btn.addEventListener('click', () => {
    const f = fromSel.value; fromSel.value = toSel.value; toSel.value = f;
    fromSel.dispatchEvent(new Event('change')); toSel.dispatchEvent(new Event('change'));
    btn.classList.toggle('spin');
  });
}

document.addEventListener('DOMContentLoaded', () => initReveal());
