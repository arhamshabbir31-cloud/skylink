// Reports dashboard: KPIs + charts drawn with plain SVG / CSS from GET /api/admin/reports
if (!hasRole('admin', 'airline_staff')) location.href = currentUser() ? 'index.html' : 'login.html?next=reports.html';

(async function () {
  if (!currentUser()) return;
  const BLUE = '#1f5fd1', CORAL = '#ff6a3d';
  const res = await apiFetch('/api/admin/reports');
  if (!res.ok) { document.getElementById('kpis').innerHTML = `<p style="color:var(--bad)">${escapeHtml((await res.json()).error)}</p>`; return; }
  const r = await res.json();
  const short = n => n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(Math.round(n));
  document.getElementById('asof').textContent = `Updated ${new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · all amounts in PKR`;

  // ---------- KPI tiles ----------
  const ciRate = r.checkin.tickets ? Math.round(r.checkin.checked_in / r.checkin.tickets * 100) : 0;
  const kpis = [
    ['Total revenue', r.totals.revenue, 'PKR, paid bookings', true],
    ['Bookings', r.totals.bookings, 'all time'],
    ['Tickets sold', r.totals.tickets, 'one per passenger'],
    ['Average fare', r.totals.avg_fare, 'PKR per ticket', true],
    ['Check-in rate', ciRate, `${r.checkin.checked_in} of ${r.checkin.tickets} · next 48 h`, false, '%']
  ];
  document.getElementById('kpis').innerHTML = kpis.map(([l, v, s, money, suf], i) =>
    `<div class="kpi reveal" style="--d:${i * .06}s"><span>${l}</span><strong data-v="${v}" data-money="${money ? 1 : ''}" data-suf="${suf || ''}">0</strong><small>${s}</small></div>`).join('');
  initReveal(document.getElementById('kpis'));
  document.querySelectorAll('.kpi strong').forEach(el => {
    const v = Number(el.dataset.v);
    if (el.dataset.money && v >= 1e6) { el.textContent = short(v); return; }
    countUp(el, v, 1300);
    if (el.dataset.suf) setTimeout(() => el.textContent += el.dataset.suf, REDUCED_MOTION ? 0 : 1350);
  });

  // ---------- revenue line chart (one series, crosshair tooltip) ----------
  const box = document.getElementById('rev-chart');
  const total30 = r.daily.reduce((s, d) => s + d.revenue, 0);
  document.getElementById('rev-sub').textContent = `${fmtPKR(total30)} from ${r.daily.reduce((s, d) => s + d.bookings, 0)} bookings in the last 30 days`;
  function drawRevenue(animate) {
    const W = Math.max(box.clientWidth, 300), H = 260, L = 52, R = 12, T = 12, B = 28;
    const max = Math.max(...r.daily.map(d => d.revenue), 1);
    const step = Math.pow(10, Math.floor(Math.log10(max))) * (max / Math.pow(10, Math.floor(Math.log10(max))) > 5 ? 2 : 1);
    const top = Math.ceil(max / step) * step;
    const x = i => L + i / (r.daily.length - 1) * (W - L - R);
    const y = v => T + (1 - v / top) * (H - T - B);
    const pts = r.daily.map((d, i) => [x(i), y(d.revenue)]);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
    const days = r.daily.map(d => new Date(d.day + 'T00:00'));
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue per day for the last 30 days">
      <defs><linearGradient id="areaGrad" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${BLUE}" stop-opacity=".22"/><stop offset="1" stop-color="${BLUE}" stop-opacity="0"/></linearGradient></defs>
      <g class="c-grid">${ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>`).join('')}</g>
      <g class="c-axis">${ticks.map(t => `<text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${short(t)}</text>`).join('')}
        ${days.map((d, i) => (i % 7 === 0 && i < days.length - 4) || i === days.length - 1 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}">${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</text>` : '').join('')}</g>
      <path class="c-area" d="${line} L${x(r.daily.length - 1)} ${y(0)} L${L} ${y(0)} Z"/>
      <path class="c-line ${animate && !REDUCED_MOTION ? 'draw' : ''}" d="${line}"/>
      <g class="c-cross" visibility="hidden"><line y1="${T}" y2="${H - B}"/><circle r="5"/></g>
      <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" id="hit"/>
    </svg><div class="chart-tip" hidden></div>`;
    const path = box.querySelector('.c-line');
    path.style.setProperty('--len', path.getTotalLength());
    const cross = box.querySelector('.c-cross'), tip = box.querySelector('.chart-tip'), svg = box.querySelector('svg');
    const move = e => {
      const rect = svg.getBoundingClientRect(), px = (e.clientX - rect.left) / rect.width * W;
      const i = Math.max(0, Math.min(r.daily.length - 1, Math.round((px - L) / (W - L - R) * (r.daily.length - 1))));
      const [cx, cy] = pts[i], d = r.daily[i];
      cross.setAttribute('visibility', 'visible');
      cross.querySelector('line').setAttribute('x1', cx); cross.querySelector('line').setAttribute('x2', cx);
      cross.querySelector('circle').setAttribute('cx', cx); cross.querySelector('circle').setAttribute('cy', cy);
      tip.hidden = false;
      tip.style.left = `${cx / W * 100}%`; tip.style.top = `${cy / H * rect.height}px`;
      tip.innerHTML = `${fmtPKR(d.revenue)}<small>${days[i].toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} · ${d.bookings} booking${d.bookings === 1 ? '' : 's'}</small>`;
    };
    const hit = box.querySelector('#hit');
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; });
  }
  drawRevenue(true);
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => drawRevenue(false), 150); });
  document.getElementById('rev-table').innerHTML = `<table class="mini-table"><thead><tr><th>Day</th><th>Bookings</th><th>Revenue</th></tr></thead><tbody>${
    r.daily.filter(d => d.bookings).reverse().map(d => `<tr><td>${fmtDay(d.day + 'T00:00')}</td><td>${d.bookings}</td><td>${fmtPKR(d.revenue)}</td></tr>`).join('')}</tbody></table>`;
  document.querySelectorAll('.table-toggle').forEach(btn => btn.onclick = () => {
    const t = document.getElementById(btn.dataset.table); t.hidden = !t.hidden; btn.textContent = t.hidden ? 'Show as table' : 'Hide table';
  });

  // ---------- horizontal bars ----------
  function bars(el, rows) {
    const max = Math.max(...rows.map(x => x.value), 1);
    el.innerHTML = rows.length ? rows.map(x => `<div class="hbar" title="${escapeHtml(x.title)}">
      <div><b>${escapeHtml(x.label)}</b><small>${escapeHtml(x.small)}</small></div>
      <div class="track2"><i data-w="${x.value / max * 100}"></i></div>
      <div class="val">${short(x.value)}</div></div>`).join('') : '<p style="color:var(--muted)">No data yet</p>';
  }
  bars(document.getElementById('routes'), r.routes.map(x => ({ label: x.route, small: `${x.tickets} tickets`, value: x.revenue, title: `${x.origin_city} to ${x.destination_city}: ${fmtPKR(x.revenue)}` })));
  const METHOD = { card: 'Card', jazzcash: 'JazzCash', easypaisa: 'EasyPaisa', cash: 'At counter' };
  bars(document.getElementById('methods'), r.methods.map(x => ({ label: METHOD[x.label] || x.label, small: `${x.payments} payments`, value: x.revenue, title: fmtPKR(x.revenue) })));

  // ---------- economy vs business: one 100% bar, labelled ----------
  const classTotal = r.classes.reduce((s, c) => s + c.revenue, 0) || 1;
  const COLORS = { economy: BLUE, business: CORAL };
  const cls = ['economy', 'business'].map(k => r.classes.find(c => c.label === k) || { label: k, tickets: 0, revenue: 0 });
  document.getElementById('split').innerHTML = cls.map(c => `<i style="background:${COLORS[c.label]}" data-w="${c.revenue / classTotal * 100}" title="${c.label}: ${fmtPKR(c.revenue)}"></i>`).join('');
  document.getElementById('split-legend').innerHTML = cls.map(c => `<div><em style="background:${COLORS[c.label]}"></em><div><b>${Math.round(c.revenue / classTotal * 100)}% ${c.label[0].toUpperCase() + c.label.slice(1)}</b><small>${fmtPKR(c.revenue)} · ${c.tickets} tickets</small></div></div>`).join('');

  // ---------- next flights load ----------
  document.getElementById('load').innerHTML = r.load.map(f => {
    const pct = f.capacity ? Math.round(f.sold / f.capacity * 100) : 0;
    return `<div class="load-row" title="${f.sold} of ${f.capacity} seats sold">
      <div><b>${f.flight_no}</b> ${f.origin_code}→${f.destination_code}<small>${fmtDay(f.departure_time)} · ${fmtTime(f.departure_time)}</small></div>
      <div class="track2"><i data-w="${pct}"></i></div><b style="text-align:right">${pct}%</b></div>`;
  }).join('') || '<p style="color:var(--muted)">No upcoming flights</p>';

  // grow every bar when its card scrolls into view
  const grow = card => card.querySelectorAll('[data-w]').forEach(i => i.style.width = `${Math.max(Number(i.dataset.w), Number(i.dataset.w) > 0 ? 1.5 : 0)}%`);
  const io = new IntersectionObserver(en => en.forEach(e => { if (e.isIntersecting) { grow(e.target); io.unobserve(e.target); } }), { threshold: .3 });
  document.querySelectorAll('.chart-card').forEach(c => io.observe(c));
})();
