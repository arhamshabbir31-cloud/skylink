// Day 5: online check-in -> boarding pass with QR -> live baggage tracker
requireLoginPage();

(async function () {
  if (!getSession()) return;
  const ticketId = Number(new URLSearchParams(location.search).get('ticket'));
  const main = document.getElementById('main');
  if (!ticketId) { location.href = 'trips.html'; return; }

  const SUITCASE = '<svg viewBox="0 0 64 70" aria-hidden="true"><rect x="22" y="2" width="20" height="12" rx="4" fill="none" stroke="#061336" stroke-width="4"/><rect x="4" y="12" width="56" height="50" rx="10" fill="#ff6a3d"/><rect x="4" y="12" width="56" height="50" rx="10" fill="url(#none)"/><path d="M20 12v50M44 12v50" stroke="#061336" stroke-opacity=".25" stroke-width="4"/><circle cx="16" cy="66" r="3.5" fill="#061336"/><circle cx="48" cy="66" r="3.5" fill="#061336"/></svg>';
  const STEPS = [
    ['checked_in', 'Checked in', 'At the counter', '<path d="M5 12l4 4L19 6"/>'],
    ['loaded', 'Loaded', 'On the aircraft', '<rect x="5" y="7" width="14" height="12" rx="2"/><path d="M9 7V4h6v3"/>'],
    ['in_transit', 'In the air', 'Flying with you', '<path d="M2 16l20-6-20-6 4 6z"/>'],
    ['arrived', 'Arrived', 'At baggage belt', '<circle cx="12" cy="10" r="4"/><path d="M12 14v7"/>']
  ];

  let t;            // the ticket
  let bags = [];    // bag weights the passenger chooses
  let timer;

  async function load() {
    const r = await apiFetch(`/api/tickets/${ticketId}`);
    const data = await r.json();
    if (!r.ok) { main.innerHTML = `<div class="panel empty"><h3>${escapeHtml(data.error)}</h3><p>Open your trips to choose a ticket.</p><a class="btn btn-coral" href="trips.html">My trips</a></div>`; return null; }
    return data;
  }

  t = await load();
  if (!t) return;
  document.getElementById('h-from').textContent = t.origin_city;
  document.getElementById('h-to').textContent = t.destination_city;
  document.getElementById('h-sub').textContent = `${t.flight_no} · ${fmtLongDate(t.departure_time)} · ${escapeHtml(t.full_name)} · Seat ${t.seat_no}`;
  render();

  function render() {
    clearInterval(timer);
    if (t.checked_in) return renderPass(false);
    if (t.window.state === 'not_yet') return renderCountdown();
    if (t.window.state === 'closed') {
      main.innerHTML = `<div class="panel empty"><h3>Check-in is closed</h3><p>${escapeHtml(t.window.reason)}</p><a class="btn btn-coral" href="trips.html">Back to my trips</a></div>`;
      return;
    }
    renderForm();
  }

  // ---------- check-in not open yet: live countdown ----------
  function renderCountdown() {
    main.innerHTML = `
      <div class="panel step-pane" style="text-align:center">
        <span class="eyebrow" style="justify-content:center;color:var(--coral)">Almost there</span>
        <h2 class="display" style="font-size:52px;margin-top:10px">Check-in opens <em>soon</em></h2>
        <p style="color:var(--muted);margin-top:8px">Online check-in opens 48 hours before departure, on <b>${fmtLongDate(t.window.opens_at)} at ${fmtTime(t.window.opens_at)}</b>.</p>
        <div class="countdown" id="cd">${['Days', 'Hours', 'Mins', 'Secs'].map(l => `<div><b>00</b><small>${l}</small></div>`).join('')}</div>
        <a class="btn btn-ghost-dark" href="trips.html">Back to my trips</a>
      </div>`;
    const cells = [...document.querySelectorAll('#cd b')];
    const tick = async () => {
      let s = Math.max(0, Math.floor((new Date(t.window.opens_at) - Date.now()) / 1000));
      if (s === 0) { t = await load(); return render(); }
      const parts = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
      parts.forEach((v, i) => {
        const txt = String(v).padStart(2, '0');
        if (cells[i].textContent !== txt) { cells[i].textContent = txt; cells[i].classList.remove('tick'); void cells[i].offsetWidth; cells[i].classList.add('tick'); }
      });
    };
    tick(); timer = setInterval(tick, 1000);
  }

  // ---------- check-in form with bags ----------
  function renderForm() {
    main.innerHTML = `
      <div class="ci-grid">
        <section class="panel step-pane">
          <div class="pane-head"><h2>Check in</h2><span class="pill2 confirmed">Check-in open</span></div>
          <p style="color:var(--muted)">Confirm the details and add any bags you want to put in the hold.</p>
          <div class="ci-info">
            <div><small>Passenger</small><b>${escapeHtml(t.full_name)}</b></div>
            <div><small>Passport</small><b>${escapeHtml(t.passport_no)}</b></div>
            <div><small>Seat</small><b>${t.seat_no} · ${t.seat_class}</b></div>
            <div><small>Closes</small><b>${fmtTime(t.window.closes_at)}</b></div>
          </div>

          <h3 style="font-size:18px;font-weight:800">Checked bags</h3>
          <p style="color:var(--muted);font-size:14px">Up to ${t.max_bags} bags, ${t.bag_limit_kg} kg each (${t.seat_class}). Cabin bag is always free.</p>
          <div class="bag-count" id="bag-count">
            ${[0, 1, 2].slice(0, t.max_bags + 1).map(n => `<button type="button" data-n="${n}" class="${n === bags.length ? 'on' : ''}">${n === 0 ? 'No bags' : `${n} bag${n > 1 ? 's' : ''}`}</button>`).join('')}
          </div>
          <div id="bag-rows"></div>

          <label class="check-line"><input type="checkbox" id="agree"> I am not carrying dangerous items (lighters, power banks over 160 Wh, sprays) in my checked bags.</label>

          <div class="pane-foot">
            <a class="btn btn-ghost-dark" href="trips.html">← My trips</a>
            <button class="btn btn-coral" id="do-checkin">Check in & get boarding pass</button>
          </div>
        </section>

        <aside class="panel summary">
          <h3>Flight</h3>
          <div class="sum-route"><span>${t.origin_code}</span>${PLANE_SVG}<span>${t.destination_code}</span></div>
          <p class="sum-meta">${t.flight_no} · ${fmtDay(t.departure_time)}</p>
          <div class="sum-lines">
            <div><span>Departs</span><b>${fmtTime(t.departure_time)}</b></div>
            <div><span>Arrives</span><b>${fmtTime(t.arrival_time)}</b></div>
            <div><span>Boarding</span><b>30 min before</b></div>
            <div><span>Gate</span><b>Given at check-in</b></div>
          </div>
        </aside>
      </div>`;

    document.querySelectorAll('#bag-count button').forEach(b => b.onclick = () => {
      const n = Number(b.dataset.n);
      while (bags.length < n) bags.push(Math.min(15, t.bag_limit_kg));
      bags.length = n;
      document.querySelectorAll('#bag-count button').forEach(x => x.classList.toggle('on', x === b));
      drawBags();
    });
    document.getElementById('do-checkin').onclick = doCheckin;
    drawBags();
  }

  function drawBags() {
    document.getElementById('bag-rows').innerHTML = bags.map((kg, i) => `
      <div class="bag-row" data-i="${i}">
        <div class="suitcase" style="--w:${kg / t.bag_limit_kg}">${SUITCASE}</div>
        <div><small style="font-weight:800;color:var(--muted);letter-spacing:1px">BAG ${i + 1} WEIGHT</small>
          <input type="range" min="1" max="${t.bag_limit_kg}" step="0.5" value="${kg}" aria-label="Bag ${i + 1} weight"></div>
        <b>${kg}<small> kg</small></b>
      </div>`).join('');
    document.querySelectorAll('.bag-row input').forEach(inp => inp.oninput = () => {
      const row = inp.closest('.bag-row'), i = Number(row.dataset.i);
      bags[i] = Number(inp.value);
      row.querySelector('b').innerHTML = `${bags[i]}<small> kg</small>`;
      row.querySelector('.suitcase').style.setProperty('--w', bags[i] / t.bag_limit_kg);
    });
  }

  // POST /api/tickets/:id/checkin
  async function doCheckin() {
    if (!document.getElementById('agree').checked) {
      document.querySelector('.check-line').animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], 300);
      return toast('Please confirm you are not carrying dangerous items', 'bad');
    }
    main.innerHTML = `<div class="panel printing"><div class="printer"><div class="slot"></div><div class="paper"></div></div>
      <h2 class="display" style="font-size:40px">Printing your boarding pass</h2><p style="color:var(--muted)">Saving check-in, boarding pass and bags in PostgreSQL...</p></div>`;
    const [r] = await Promise.all([
      apiFetch(`/api/tickets/${ticketId}/checkin`, { method: 'POST', body: JSON.stringify({ bags }) }),
      new Promise(ok => setTimeout(ok, REDUCED_MOTION ? 0 : 1800))
    ]);
    const data = await r.json();
    if (!r.ok) { toast(data.error, 'bad'); t = await load(); return render(); }
    t = data;
    renderPass(true);
  }

  // ---------- boarding pass + bag tracker ----------
  function qrSvg(text) {
    if (typeof qrcode !== 'function') return `<div style="display:grid;place-items:center;height:100%;font-size:12px">${escapeHtml(text)}</div>`;
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  }

  function renderPass(fresh) {
    document.getElementById('eyebrow').textContent = 'Boarding pass';
    main.innerHTML = `
      <div class="bp-stage">
        <article class="bp ${fresh ? 'enter' : ''}" id="pass">
          <div class="bp-top"><span class="brand">SKY<em>LINK</em></span><span>BOARDING PASS · ${t.seat_class.toUpperCase()}</span></div>
          <div class="bp-main">
            <div class="bp-route">
              <div><strong>${t.origin_code}</strong><small>${escapeHtml(t.origin_city)}</small></div>
              <div class="bp-path"><svg class="arc" viewBox="0 0 240 40" preserveAspectRatio="none"><path d="M0 34 Q 120 -14 240 34"/></svg><svg class="pl" viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg></div>
              <div class="r"><strong>${t.destination_code}</strong><small>${escapeHtml(t.destination_city)}</small></div>
            </div>
            <div class="bp-grid">
              <div><small>Passenger</small><b>${escapeHtml(t.full_name)}</b></div>
              <div><small>Flight</small><b>${t.flight_no}</b></div>
              <div><small>Date</small><b>${fmtDay(t.departure_time)}</b></div>
              <div><small>Departs</small><b>${fmtTime(t.departure_time)}</b></div>
              <div><small>Gate</small><span class="big">${t.gate}</span></div>
              <div><small>Boarding</small><span class="big navy">${fmtTime(t.boarding_time)}</span></div>
              <div><small>Seat</small><span class="big navy">${t.seat_no}</span></div>
              <div><small>Bags</small><span class="big navy">${t.bags.length}</span></div>
            </div>
          </div>
          <div class="bp-stub">
            <small>Scan at the gate</small>
            <div class="qr">${qrSvg(t.qr_code)}</div>
            <span class="qr-code">${escapeHtml(t.qr_code)}</span>
          </div>
        </article>
      </div>
      <div class="bp-actions">
        <button class="btn btn-navy" onclick="window.print()">Print / Save as PDF</button>
        <a class="btn btn-ghost-dark" href="trips.html">My trips</a>
      </div>
      <div class="bags-wrap" id="bags-wrap"></div>`;
    // make the little plane fly across the whole width of the route line
    const path = document.querySelector('.bp-path'), pl = path.querySelector('.pl');
    const fit = () => { const w = path.clientWidth - 26; pl.style.offsetPath = `path("M0 34 Q ${w / 2} -14 ${w} 34")`; };
    fit(); window.addEventListener('resize', fit);
    drawTracker();
    if (fresh) toast(`Checked in! Gate ${t.gate}, boarding at ${fmtTime(t.boarding_time)}`, 'ok');
    // refresh bag status every 15 seconds
    timer = setInterval(async () => {
      const r = await apiFetch(`/api/tickets/${ticketId}`);
      if (!r.ok) return;
      const fresh = await r.json();
      if (JSON.stringify(fresh.bags) !== JSON.stringify(t.bags)) { t = fresh; drawTracker(); toast('Bag status updated', 'ok'); }
    }, 15000);
  }

  function drawTracker() {
    const box = document.getElementById('bags-wrap');
    if (!t.bags.length) {
      box.innerHTML = `<div class="bags-title"><h2>Baggage</h2></div><div class="panel" style="color:var(--muted);font-weight:600">No checked bags, just your cabin bag. Travelling light!</div>`;
      return;
    }
    box.innerHTML = `<div class="bags-title"><h2>Baggage <em style="color:var(--sky);font-style:italic">tracker</em></h2><span class="live">Live</span></div>` +
      t.bags.map((b, i) => {
        const lost = b.status === 'lost';
        const at = lost ? 0 : STEPS.findIndex(s => s[0] === b.status);
        return `
        <div class="bag-card ${lost ? 'lost' : ''}" style="--i:${i}">
          <div class="tag"><small>BAG TAG</small><b>${b.tag}</b><small>${b.weight_kg} kg · ${t.destination_code}</small><i></i></div>
          <div class="track" data-at="${at}">
            <div class="rail"><i></i>${PLANE_SVG}</div>
            ${STEPS.map(([key, label, sub, icon], k) => `
              <div class="stop ${!lost && k < at ? 'done' : ''} ${!lost && k === at ? 'done now' : ''}">
                <span class="ball"><svg viewBox="0 0 24 24">${icon}</svg></span>
                <b>${label}</b><small>${sub}</small>
              </div>`).join('')}
          </div>
          ${lost ? '<div class="lost-note">This bag is marked as missing. Please visit the SkyLink baggage desk at the airport.</div>' : ''}
        </div>`;
      }).join('');
    // animate the progress line after it is on screen
    requestAnimationFrame(() => setTimeout(() => {
      box.querySelectorAll('.track').forEach(tr => {
        const pct = Number(tr.dataset.at) / 3 * 100;
        tr.querySelector('.rail i').style.width = `${pct}%`;
        tr.querySelector('.rail svg').style.left = `${pct}%`;
      });
    }, 300));
  }
})();
