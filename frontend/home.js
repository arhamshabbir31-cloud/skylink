// Home page: search box, routes, live departures board, stats, motion
(async function () {
  const form = document.getElementById('search-form');
  const fromSel = document.getElementById('from');
  const toSel = document.getElementById('to');
  const dateInput = document.getElementById('date');

  // ----- search box -----
  const tomorrow = addDays(new Date(), 1);
  dateInput.min = isoDate(new Date());
  dateInput.value = isoDate(tomorrow);
  const showDay = () => { document.getElementById('date-hint').textContent = dateInput.value ? fmtLongDate(dateInput.value + 'T00:00') : ' '; };
  dateInput.addEventListener('change', showDay); showDay();

  const airports = await loadAirportSelects(fromSel, toSel, 1, 2);
  initSwap(document.getElementById('swap'), fromSel, toSel);

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (fromSel.value === toSel.value) { toast('From and To cannot be the same city', 'bad'); return; }
    const q = new URLSearchParams({ from: fromSel.value, to: toSel.value, date: dateInput.value, pax: document.getElementById('pax').value });
    location.href = `search.html?${q}`;
  });

  // smooth scroll to the search box, then highlight it
  document.querySelectorAll('#cta-book, #cta-book-2').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    form.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'center' });
    setTimeout(() => fromSel.focus({ preventScroll: true }), 600);
  }));

  // ----- ticker with city names -----
  const cities = airports.map(a => `${a.city} <small style="opacity:.6">${a.iata_code}</small>`);
  const one = cities.map(c => `<span>${c}${PLANE_SVG}</span>`).join('');
  document.getElementById('ticker').innerHTML = one + one + one + one;

  // ----- parallax: plane and clouds follow the mouse a little -----
  const hero = document.querySelector('.hero');
  const planeWrap = document.getElementById('plane-wrap');
  const map = document.getElementById('hero-map');
  if (!REDUCED_MOTION && matchMedia('(hover: hover)').matches) {
    hero.addEventListener('mousemove', e => {
      const x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5;
      planeWrap.style.setProperty('--px', `${x * -30}px`);
      planeWrap.style.setProperty('--py', `${y * -24}px`);
      map.style.transform = `translate3d(${x * 14}px, ${y * 10}px, 0)`;
      document.querySelectorAll('.cloud').forEach((c, i) => {
        c.style.setProperty('--cx', `${x * (40 + i * 25)}px`);
        c.style.setProperty('--cy', `${y * (20 + i * 10)}px`);
      });
    });
    map.style.transition = 'transform .8s cubic-bezier(.22,.9,.24,1)';
  }

  // ----- feature cards tilt + blueprint drawing -----
  initTilt('.fcard');
  const bp = document.getElementById('blueprint');
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((en, io) => { if (en[0].isIntersecting) { bp.classList.add('in'); io.disconnect(); } }, { threshold: .2 }).observe(bp);
  } else bp.classList.add('in');

  // ----- popular routes -----
  try {
    const routes = await (await fetch('/api/routes')).json();
    const box = document.getElementById('routes');
    if (!routes.length) {
      box.innerHTML = '<p style="color:var(--muted)">No upcoming flights yet. Run <code>database/day4_flights.sql</code> in pgAdmin to add some.</p>';
    } else {
      box.innerHTML = routes.map((r, i) => `
        <a class="route-card reveal" style="--d:${(i % 4) * .08}s" href="search.html?${new URLSearchParams({ from: r.origin_id, to: r.destination_id, date: isoDate(r.next_departure), pax: 1 })}">
          <div class="rc-codes">
            <span>${r.origin_code}</span>
            <div class="rc-arc"><svg viewBox="0 0 100 36" preserveAspectRatio="none"><path d="M4 32 Q 50 -6 96 32"/></svg><svg class="p" viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg></div>
            <span>${r.destination_code}</span>
          </div>
          <div class="rc-cities"><span>${escapeHtml(r.origin_city)}</span><span>${escapeHtml(r.destination_city)}</span></div>
          <div class="rc-foot">
            <div><small>From · ${fmtDuration(r.minutes)}</small><strong>${fmtPKR(r.from_price)}</strong></div>
            <span class="rc-go"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
          </div>
        </a>`).join('');
      initReveal(box);
    }
  } catch { /* routes are optional */ }

  // ----- split-flap departures board -----
  const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const flaps = (text, len, cls = '') =>
    `<span class="flaps ${cls}" data-text="${text.padEnd(len).slice(0, len)}">${'<i> </i>'.repeat(len)}</span>`;

  function runFlaps(root) {
    root.querySelectorAll('.flaps').forEach((group, gi) => {
      const target = group.dataset.text;
      [...group.children].forEach((cell, ci) => {
        const final = target[ci];
        if (REDUCED_MOTION || final === ' ') { cell.textContent = final; return; }
        let n = 6 + Math.floor(Math.random() * 10) + ci * 2 + gi;
        const step = () => {
          if (n-- <= 0) { cell.textContent = final; cell.classList.remove('flip'); return; }
          cell.textContent = CHARS[Math.floor(Math.random() * CHARS.length)];
          cell.classList.remove('flip'); void cell.offsetWidth; cell.classList.add('flip');
          setTimeout(step, 55);
        };
        setTimeout(step, gi * 40);
      });
    });
  }

  try {
    const flights = await (await fetch('/api/search?limit=7')).json();
    const tbody = document.getElementById('board');
    tbody.innerHTML = flights.length ? flights.map(f => `
      <tr>
        <td>${flaps(fmtTime(f.departure_time).replace(':', ''), 4, 'gold')}</td>
        <td>${flaps(f.flight_no, 5)}</td>
        <td>${flaps(f.origin_city.toUpperCase(), 9)}</td>
        <td>${flaps(f.destination_city.toUpperCase(), 9)}</td>
        <td style="color:#c9d6f5;font-weight:700;white-space:nowrap">${fmtDay(f.departure_time)}</td>
        <td><span class="st ${f.status}">${f.status === 'scheduled' ? 'On time' : f.status}</span></td>
      </tr>`).join('') : '<tr><td colspan="6" style="color:#7f92c4">No upcoming flights</td></tr>';
    // start flipping when the board scrolls into view
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((en, io) => { if (en[0].isIntersecting) { runFlaps(tbody); io.disconnect(); } }, { threshold: .3 }).observe(tbody);
    } else runFlaps(tbody);
  } catch { /* board is optional */ }

  // clock in Pakistan time
  const clock = document.getElementById('clock');
  const tickClock = () => {
    clock.innerHTML = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Karachi' }) + '<small>PKT</small>';
  };
  tickClock(); setInterval(tickClock, 1000);

  // ----- stats count up when visible -----
  try {
    const stats = await (await fetch('/api/stats')).json();
    const els = document.querySelectorAll('[data-count]');
    const io = new IntersectionObserver((en) => {
      en.forEach(e => { if (e.isIntersecting) { countUp(e.target, stats[e.target.dataset.count] || 0); io.unobserve(e.target); } });
    }, { threshold: .5 });
    els.forEach(el => io.observe(el));
  } catch { /* stats are optional */ }
})();
