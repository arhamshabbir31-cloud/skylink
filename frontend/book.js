// Booking: 1 Passengers -> 2 Seats -> 3 Payment -> 4 Done
requireLoginPage();

(async function () {
  if (!getSession()) return;
  const params = new URLSearchParams(location.search);
  const flightId = Number(params.get('flight'));
  const pane = document.getElementById('pane');

  const state = {
    step: 1,
    flight: null,
    seats: [],
    passengers: [],
    active: 0,
    method: 'card',
    card: { number: '', name: '', expiry: '', cvv: '' },
    wallet: '',
    result: null,
    shownTotal: 0
  };

  if (!flightId) { location.href = 'search.html'; return; }

  // ---------- load flight + seats ----------
  const res = await fetch(`/api/flights/${flightId}/details`);
  if (!res.ok) { pane.innerHTML = '<div class="empty"><h3>Flight not found</h3><p>Please search again.</p><a class="btn btn-coral" href="search.html">Search flights</a></div>'; return; }
  state.flight = await res.json();
  await loadSeats();

  const f = state.flight;
  document.getElementById('h-from').textContent = f.origin_city;
  document.getElementById('h-to').textContent = f.destination_city;
  document.getElementById('h-sub').textContent = `${f.flight_no} · ${fmtLongDate(f.departure_time)} · ${fmtTime(f.departure_time)} → ${fmtTime(f.arrival_time)}`;
  document.getElementById('s-from').textContent = f.origin_code;
  document.getElementById('s-to').textContent = f.destination_code;
  document.getElementById('s-meta').textContent = `${f.flight_no} · ${fmtDay(f.departure_time)} · ${fmtTime(f.departure_time)}`;

  if (new Date(f.departure_time) < new Date() || ['cancelled', 'departed', 'arrived'].includes(f.status)) {
    pane.innerHTML = '<div class="empty"><h3>This flight can no longer be booked</h3><p>It has already left or was cancelled.</p><a class="btn btn-coral" href="search.html">Find another flight</a></div>';
    return;
  }

  // first passenger = the logged-in user
  const count = Math.min(Math.max(Number(params.get('pax')) || 1, 1), 6);
  const me = currentUser();
  let myPhone = '';
  try { const r = await apiFetch('/api/auth/me'); if (r.ok) myPhone = (await r.json()).phone || ''; } catch {}
  for (let i = 0; i < count; i++) state.passengers.push(newPassenger(i === 0 ? me.name : '', i === 0 ? myPhone : ''));

  async function loadSeats() {
    state.seats = await (await fetch(`/api/flights/${flightId}/seats`)).json();
  }
  function newPassenger(name = '', phone = '') {
    return { full_name: name, passport_no: '', date_of_birth: '', phone, seat_id: null };
  }
  const seatById = id => state.seats.find(s => s.seat_id === id);
  const initials = name => (name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2) || '?').toUpperCase();

  // ---------- stepper + summary ----------
  function setStep(step) {
    state.step = step;
    document.querySelectorAll('#stepper .st-item').forEach(el => {
      const n = Number(el.dataset.step);
      el.classList.toggle('on', n === step);
      el.classList.toggle('done', n < step);
      el.querySelector('.dot').textContent = n < step ? '✓' : n;
    });
    document.querySelector('#stepper .track').style.setProperty('--p', `${(step - 1) / 3 * 100}%`);
    [renderPassengers, renderSeats, renderPayment, renderDone][step - 1]();
    renderSummary();
    if (step > 1) window.scrollTo({ top: document.querySelector('.page-body').offsetTop - 120, behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
  }

  function animateNumber(el, from, to) {
    if (REDUCED_MOTION || from === to) { el.textContent = fmtPKR(to); return; }
    const start = performance.now();
    const tick = now => {
      const p = Math.min((now - start) / 600, 1), e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmtPKR(from + (to - from) * e);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function renderSummary() {
    const base = Number(f.base_price);
    let total = 0;
    document.getElementById('s-lines').innerHTML = state.passengers.map((p, i) => {
      const seat = seatById(p.seat_id);
      const price = seat ? seat.price : base;
      total += price;
      return `<div><span>${escapeHtml(p.full_name || `Passenger ${i + 1}`)}${seat ? ` · ${seat.seat_no}${seat.seat_class === 'business' ? ' (Business)' : ''}` : ''}</span>
              <b class="${seat ? '' : 'pending'}">${fmtPKR(price)}</b></div>`;
    }).join('') + `<div><span>Taxes &amp; fees</span><b>Included</b></div>`;
    animateNumber(document.getElementById('s-total'), state.shownTotal, total);
    state.shownTotal = total;
  }

  // ---------- step 1: passengers ----------
  function renderPassengers() {
    pane.innerHTML = `
      <div class="step-pane">
        <div class="pane-head">
          <h2>Who's flying?</h2>
          <div class="counter"><button type="button" id="minus" aria-label="Fewer passengers">−</button><b id="pax-count"></b><button type="button" id="plus" aria-label="More passengers">+</button></div>
        </div>
        <form id="pax-form" novalidate></form>
        <div class="pane-foot">
          <a class="btn btn-ghost-dark" href="search.html?${new URLSearchParams({ from: f.origin_id, to: f.destination_id, date: isoDate(f.departure_time), pax: state.passengers.length })}">← Back to flights</a>
          <button class="btn btn-coral" id="next1">Choose seats →</button>
        </div>
      </div>`;
    drawPaxForms();
    document.getElementById('minus').onclick = () => { if (state.passengers.length > 1) { state.passengers.pop(); drawPaxForms(); renderSummary(); } };
    document.getElementById('plus').onclick = () => {
      if (state.passengers.length >= 6) return toast('Maximum 6 passengers per booking', 'bad');
      if (state.passengers.length >= state.seats.filter(s => !s.taken).length) return toast('No more free seats on this flight', 'bad');
      state.passengers.push(newPassenger()); drawPaxForms(); renderSummary();
    };
    document.getElementById('next1').onclick = () => { if (validatePassengers()) setStep(2); };
  }

  function drawPaxForms() {
    document.getElementById('pax-count').textContent = `${state.passengers.length} passenger${state.passengers.length > 1 ? 's' : ''}`;
    const form = document.getElementById('pax-form');
    form.innerHTML = state.passengers.map((p, i) => `
      <div class="pax-card" data-i="${i}">
        <h3><i>${i + 1}</i>Passenger ${i + 1}${i === 0 ? ' <small style="color:var(--muted);font-weight:600">(you)</small>' : ''}</h3>
        <div class="pax-grid">
          <div class="field"><label>Full name (as on passport)</label><input name="full_name" value="${escapeHtml(p.full_name)}" placeholder="Ali Khan" autocomplete="name"></div>
          <div class="field"><label>Passport number</label><input name="passport_no" value="${escapeHtml(p.passport_no)}" placeholder="AB1234567" style="text-transform:uppercase"></div>
          <div class="field"><label>Date of birth</label><input type="date" name="date_of_birth" value="${p.date_of_birth}" max="${isoDate(new Date())}"></div>
          <div class="field"><label>Phone (optional)</label><input name="phone" value="${escapeHtml(p.phone)}" placeholder="03XX XXXXXXX" inputmode="tel"></div>
        </div>
      </div>`).join('');
    form.querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => {
      const i = Number(inp.closest('.pax-card').dataset.i);
      state.passengers[i][inp.name] = inp.value;
      inp.closest('.field').classList.remove('bad');
      if (inp.name === 'full_name') renderSummary();
    }));
  }

  function validatePassengers() {
    let ok = true, firstBad = null, problem = '';
    const seen = new Set();
    document.querySelectorAll('.pax-card').forEach((card, i) => {
      const p = state.passengers[i];
      const mark = (name, bad, why) => {
        const field = card.querySelector(`[name=${name}]`).closest('.field');
        field.classList.toggle('bad', bad);
        if (bad) { ok = false; firstBad = firstBad || field; problem = problem || `Passenger ${i + 1}: ${why}`; }
      };
      const pass = p.passport_no.trim().toUpperCase();
      mark('full_name', p.full_name.trim().length < 3, 'enter the full name');
      mark('passport_no', !/^[A-Z0-9]{5,15}$/.test(pass) || seen.has(pass),
        seen.has(pass) ? 'this passport number is already used for another passenger'
                       : 'passport number can only have letters and numbers (5 to 15), no dots or spaces');
      seen.add(pass);
    });
    if (!ok) {
      toast(problem, 'bad');
      firstBad.querySelector('input').focus();
    }
    return ok;
  }

  // ---------- step 2: seat map ----------
  function renderSeats() {
    if (!state.passengers.some(p => !p.seat_id)) state.active = 0;
    else state.active = state.passengers.findIndex(p => !p.seat_id);

    const rows = {};
    state.seats.forEach(s => {
      const row = parseInt(s.seat_no, 10);
      (rows[row] = rows[row] || []).push(s);
    });
    const rowNums = Object.keys(rows).map(Number).sort((a, b) => a - b);
    const firstEconomy = rowNums.find(r => rows[r].every(s => s.seat_class !== 'business'));
    const bizPrice = state.seats.find(s => s.seat_class === 'business')?.price;
    const ecoPrice = state.seats.find(s => s.seat_class === 'economy')?.price;

    const seatBtn = s => `<button type="button" class="seat ${s.seat_class === 'business' ? 'biz' : ''}" data-id="${s.seat_id}" ${s.taken ? 'disabled' : ''} title="${s.seat_no} · ${s.seat_class} · ${fmtPKR(s.price)}"><span>${s.seat_no.replace(/^\d+/, '')}</span></button>`;

    pane.innerHTML = `
      <div class="step-pane">
        <div class="pane-head"><h2>Pick your seats</h2><span style="color:var(--muted);font-weight:700">${state.seats.filter(s => !s.taken).length} of ${state.seats.length} free</span></div>
        <div class="pax-chips" id="chips"></div>
        <div class="seat-legend">
          <span><i class="lg-free"></i>Economy ${ecoPrice ? fmtPKR(ecoPrice) : ''}</span>
          <span><i class="lg-biz"></i>Business ${bizPrice ? fmtPKR(bizPrice) : ''}</span>
          <span><i class="lg-sel"></i>Your seat</span>
          <span><i class="lg-taken"></i>Taken</span>
        </div>
        <div class="cabin-wrap">
          <div class="cabin" id="cabin">
            <div class="wing l"></div><div class="wing r"></div>
            <div class="seat-cols"><span>A</span><span>B</span><span></span><span>C</span><span>D</span></div>
            ${rowNums.map(r => `
              ${r === firstEconomy ? '<div class="exit"><span>◀ EXIT</span><span>EXIT ▶</span></div><div class="cabin-label">Economy</div>' : ''}
              ${r === rowNums[0] && rows[r].some(s => s.seat_class === 'business') ? '<div class="cabin-label">Business</div>' : ''}
              <div class="seat-row">
                ${seatBtn(rows[r][0])}${seatBtn(rows[r][1])}<span class="rn">${r}</span>${seatBtn(rows[r][2])}${seatBtn(rows[r][3])}
              </div>`).join('')}
          </div>
        </div>
        <div class="pane-foot">
          <button class="btn btn-ghost-dark" id="back2">← Passengers</button>
          <button class="btn btn-coral" id="next2">Continue to payment →</button>
        </div>
      </div>`;

    // place the wings next to the middle rows
    const cabin = document.getElementById('cabin');
    const mid = cabin.querySelectorAll('.seat-row')[Math.floor(rowNums.length / 2)];
    if (mid) cabin.querySelectorAll('.wing').forEach(w => w.style.top = `${mid.offsetTop - 40}px`);

    cabin.querySelectorAll('.seat').forEach(btn => btn.addEventListener('click', () => pickSeat(Number(btn.dataset.id))));
    document.getElementById('back2').onclick = () => setStep(1);
    document.getElementById('next2').onclick = () => {
      const missing = state.passengers.findIndex(p => !p.seat_id);
      if (missing >= 0) { state.active = missing; paintSeats(); return toast(`Choose a seat for ${state.passengers[missing].full_name}`, 'bad'); }
      setStep(3);
    };
    paintSeats();
  }

  function pickSeat(id) {
    const owner = state.passengers.findIndex(p => p.seat_id === id);
    const p = state.passengers[state.active];
    if (owner === state.active) { p.seat_id = null; }           // tap again = remove
    else {
      if (owner >= 0) state.passengers[owner].seat_id = null;     // take it from the other passenger
      p.seat_id = id;
      const next = state.passengers.findIndex(x => !x.seat_id);
      if (next >= 0) state.active = next;
    }
    paintSeats(id);
    renderSummary();
  }

  function paintSeats(justPicked) {
    document.querySelectorAll('#cabin .seat').forEach(btn => {
      const id = Number(btn.dataset.id);
      const owner = state.passengers.findIndex(p => p.seat_id === id);
      const wasSel = btn.classList.contains('sel');
      btn.classList.toggle('sel', owner >= 0);
      const label = btn.querySelector('span');
      label.textContent = owner >= 0 ? initials(state.passengers[owner].full_name) : seatById(id).seat_no.replace(/^\d+/, '');
      if (owner >= 0 && (!wasSel || id === justPicked)) { btn.style.animation = 'none'; void btn.offsetWidth; btn.style.animation = ''; }
    });
    document.getElementById('chips').innerHTML = state.passengers.map((p, i) => {
      const seat = seatById(p.seat_id);
      return `<button type="button" class="pax-chip ${i === state.active ? 'on' : ''}" data-i="${i}">
        <i>${initials(p.full_name)}</i>${escapeHtml(p.full_name.split(' ')[0])}
        <em class="${seat ? 'has' : ''}">${seat ? `Seat ${seat.seat_no}` : 'Pick a seat'}</em></button>`;
    }).join('');
    document.querySelectorAll('.pax-chip').forEach(c => c.onclick = () => { state.active = Number(c.dataset.i); paintSeats(); });
  }

  // ---------- step 3: payment ----------
  const METHODS = {
    card: ['Card', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></svg>'],
    jazzcash: ['JazzCash', '<svg viewBox="0 0 24 24" fill="none" stroke="#d62a2a" stroke-width="1.8"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4M10 7h4l-4 5h4"/></svg>'],
    easypaisa: ['EasyPaisa', '<svg viewBox="0 0 24 24" fill="none" stroke="#16a36a" stroke-width="1.8"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4M14 7h-4v5h4M10 9.5h3"/></svg>'],
    cash: ['At counter', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9v.01M18 15v.01"/></svg>']
  };

  function renderPayment() {
    pane.innerHTML = `
      <div class="step-pane">
        <div class="pane-head"><h2>Payment</h2><span style="color:var(--muted);font-weight:700">Total <b style="color:var(--ink)">${fmtPKR(state.shownTotal)}</b></span></div>
        <div class="pay-methods">
          ${Object.entries(METHODS).map(([k, [label, icon]]) => `<button type="button" class="pay-method ${k === state.method ? 'on' : ''}" data-m="${k}">${icon}${label}</button>`).join('')}
        </div>
        <div id="pay-body"></div>
        <div class="demo-note"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>
          <span>Demo payment for a university project. No money is taken, and card numbers are never sent to the server. Only the payment method and amount are saved in the <b>payments</b> table.</span></div>
        <div class="pane-foot">
          <button class="btn btn-ghost-dark" id="back3">← Seats</button>
          <button class="btn btn-coral" id="pay">Pay ${fmtPKR(state.shownTotal)}</button>
        </div>
      </div>`;
    document.querySelectorAll('.pay-method').forEach(b => b.onclick = () => {
      state.method = b.dataset.m;
      document.querySelectorAll('.pay-method').forEach(x => x.classList.toggle('on', x === b));
      drawPayBody();
    });
    document.getElementById('back3').onclick = () => setStep(2);
    document.getElementById('pay').onclick = submitBooking;
    drawPayBody();
  }

  function drawPayBody() {
    const body = document.getElementById('pay-body');
    if (state.method === 'card') {
      const c = state.card;
      body.innerHTML = `
        <div class="pay-area">
          <div class="cc" id="cc"><div class="cc-inner">
            <div class="cc-face">
              <div class="cc-row"><span class="cc-chip"></span><span style="font-family:var(--display);font-size:24px;font-weight:800;font-style:italic">SKYLINK</span></div>
              <div class="cc-num" id="cc-num">•••• •••• •••• ••••</div>
              <div class="cc-row"><div>Card holder<b id="cc-name">YOUR NAME</b></div><div>Expires<b id="cc-exp">MM/YY</b></div></div>
            </div>
            <div class="cc-face cc-back"><div class="cc-strip"></div><div class="cc-cvv" id="cc-cvv">•••</div><div style="padding:0 22px;font-size:11px;opacity:.6">Demo card · not a real payment</div></div>
          </div></div>
          <div class="pay-fields">
            <div class="field"><label>Card number</label><input id="in-num" inputmode="numeric" maxlength="19" placeholder="4242 4242 4242 4242" value="${c.number}" autocomplete="off"></div>
            <div class="field"><label>Name on card</label><input id="in-name" placeholder="ALI KHAN" value="${escapeHtml(c.name)}" autocomplete="off"></div>
            <div class="row2">
              <div class="field"><label>Expiry</label><input id="in-exp" inputmode="numeric" maxlength="5" placeholder="MM/YY" value="${c.expiry}" autocomplete="off"></div>
              <div class="field"><label>CVV</label><input id="in-cvv" inputmode="numeric" maxlength="3" placeholder="123" value="${c.cvv}" autocomplete="off"></div>
            </div>
          </div>
        </div>`;
      const num = document.getElementById('in-num'), name = document.getElementById('in-name'),
            exp = document.getElementById('in-exp'), cvv = document.getElementById('in-cvv'), cc = document.getElementById('cc');
      const paint = () => {
        const digits = c.number.replace(/\D/g, '');
        document.getElementById('cc-num').textContent = (digits + '•'.repeat(16 - digits.length)).replace(/(.{4})/g, '$1 ').trim();
        document.getElementById('cc-name').textContent = c.name.toUpperCase() || 'YOUR NAME';
        document.getElementById('cc-exp').textContent = c.expiry || 'MM/YY';
        document.getElementById('cc-cvv').textContent = c.cvv.replace(/./g, '•') || '•••';
      };
      num.oninput = () => { const d = num.value.replace(/\D/g, '').slice(0, 16); num.value = d.replace(/(.{4})/g, '$1 ').trim(); c.number = num.value; paint(); };
      name.oninput = () => { c.name = name.value; paint(); };
      exp.oninput = () => { let d = exp.value.replace(/\D/g, '').slice(0, 4); if (d.length > 2) d = d.slice(0, 2) + '/' + d.slice(2); exp.value = d; c.expiry = d; paint(); };
      cvv.oninput = () => { cvv.value = cvv.value.replace(/\D/g, '').slice(0, 3); c.cvv = cvv.value; paint(); };
      cvv.onfocus = () => cc.classList.add('flipped');
      cvv.onblur = () => cc.classList.remove('flipped');
      paint();
    } else if (state.method === 'cash') {
      body.innerHTML = `<div class="cash-box">${METHODS.cash[1]}<div><b>Pay at the SkyLink counter</b><p style="color:var(--muted);margin-top:4px">Your seats are confirmed now. Pay ${fmtPKR(state.shownTotal)} in cash at the airport counter before check-in.</p></div></div>`;
    } else {
      body.innerHTML = `<div class="wallet-box"><div class="field"><label>${METHODS[state.method][0]} mobile number</label><input id="in-wallet" inputmode="tel" maxlength="11" placeholder="03XXXXXXXXX" value="${state.wallet}" style="cursor:text"></div>
        <p style="color:var(--muted);font-size:14px">You would normally get a request on your phone to approve the payment. In this demo it is approved automatically.</p></div>`;
      const w = document.getElementById('in-wallet');
      w.oninput = () => { w.value = w.value.replace(/\D/g, '').slice(0, 11); state.wallet = w.value; w.closest('.field').classList.remove('bad'); };
    }
  }

  function validatePayment() {
    const bad = (id, msg) => { const el = document.getElementById(id); el.closest('.field').classList.add('bad'); el.focus(); toast(msg, 'bad'); return false; };
    if (state.method === 'card') {
      const c = state.card;
      if (c.number.replace(/\D/g, '').length !== 16) return bad('in-num', 'Card number must have 16 digits');
      if (c.name.trim().length < 3) return bad('in-name', 'Enter the name on the card');
      const m = /^(\d{2})\/(\d{2})$/.exec(c.expiry);
      const now = new Date();
      if (!m || +m[1] < 1 || +m[1] > 12 || new Date(2000 + +m[2], +m[1], 0) < new Date(now.getFullYear(), now.getMonth(), 1)) return bad('in-exp', 'Expiry date is not valid');
      if (c.cvv.length !== 3) return bad('in-cvv', 'CVV must have 3 digits');
    }
    if ((state.method === 'jazzcash' || state.method === 'easypaisa') && !/^03\d{9}$/.test(state.wallet)) {
      return bad('in-wallet', 'Mobile number must look like 03XXXXXXXXX');
    }
    return true;
  }

  // POST /api/bookings
  async function submitBooking() {
    if (!validatePayment()) return;
    const overlay = document.createElement('div');
    overlay.className = 'processing';
    overlay.innerHTML = `<div><div class="orbit">${PLANE_SVG}</div><h3>Confirming your seats</h3><p>Saving booking, tickets and payment in PostgreSQL...</p></div>`;
    document.body.appendChild(overlay);

    const body = {
      flight_id: flightId,
      payment_method: state.method,
      passengers: state.passengers.map(p => ({
        full_name: p.full_name.trim(), passport_no: p.passport_no.trim().toUpperCase(),
        date_of_birth: p.date_of_birth || null, phone: p.phone.trim() || null, seat_id: p.seat_id
      }))
    };
    const [r] = await Promise.all([
      apiFetch('/api/bookings', { method: 'POST', body: JSON.stringify(body) }),
      new Promise(ok => setTimeout(ok, REDUCED_MOTION ? 0 : 1600))
    ]);
    const data = await r.json();
    overlay.remove();

    if (r.status === 409) {
      // someone else took a seat: refresh the map and let the user pick again
      await loadSeats();
      state.passengers.forEach(p => { if (seatById(p.seat_id)?.taken) p.seat_id = null; });
      toast(data.error, 'bad');
      return setStep(2);
    }
    if (!r.ok) return toast(data.error || 'Booking failed', 'bad');
    state.result = data;
    setStep(4);
  }

  // ---------- step 4: done ----------
  function renderDone() {
    const r = state.result;
    const points = r.tickets.reduce((s, t) => s + t.points, 0);
    pane.innerHTML = `
      <div class="step-pane success">
        <svg class="check" viewBox="0 0 120 120"><circle cx="60" cy="60" r="54"/><path d="M36 62 L53 78 L86 44"/></svg>
        <span class="eyebrow" style="color:var(--ok);justify-content:center">Payment ${r.method === 'cash' ? 'due at counter' : 'successful'}</span>
        <h2 style="margin-top:12px">You're all<br><em style="color:var(--sky)">set to fly!</em></h2>
        <div class="ref">BOOKING SL-${String(r.booking_id).padStart(6, '0')}</div><br>
        <div class="points-pop">★ +${points.toLocaleString('en-US')} loyalty points earned</div>

        <div style="margin-top:30px">
          ${r.tickets.map((t, i) => `
            <div class="ticket" style="--i:${i}">
              <div class="t-main">
                <div class="t-head"><span class="brand">SKY<span>LINK</span></span><span class="pill2 confirmed">Confirmed</span></div>
                <div class="t-route">
                  <div><strong>${f.origin_code}</strong><small>${escapeHtml(f.origin_city)}</small></div>
                  <div class="mid">${PLANE_SVG}</div>
                  <div class="r"><strong>${f.destination_code}</strong><small>${escapeHtml(f.destination_city)}</small></div>
                </div>
                <div class="t-grid">
                  <div><small>Passenger</small><b>${escapeHtml(t.full_name)}</b></div>
                  <div><small>Flight</small><b>${f.flight_no}</b></div>
                  <div><small>Date</small><b>${fmtDay(f.departure_time)}</b></div>
                  <div><small>Departs</small><b>${fmtTime(f.departure_time)}</b></div>
                </div>
              </div>
              <div class="t-stub">
                <div><small>Seat</small><div class="code">${t.seat_no}</div></div>
                <div><small>${t.seat_class}</small><b>${fmtPKR(t.price)}</b></div>
                <div><small>Ticket</small><b>#${t.ticket_id}</b></div>
                <div class="barcode"></div>
              </div>
            </div>`).join('')}
        </div>

        <div class="pane-foot" style="justify-content:center">
          <a class="btn btn-navy" href="trips.html">View my trips</a>
          <a class="btn btn-ghost-dark" href="index.html">Book another flight</a>
        </div>
      </div>`;
    document.getElementById('summary').querySelector('h3').textContent = 'Paid';
    confetti();
  }

  function confetti() {
    if (REDUCED_MOTION) return;
    const box = document.createElement('div');
    box.className = 'confetti';
    const colors = ['#ff6a3d', '#5ab8ff', '#f4b740', '#16a36a', '#ffffff', '#149fb6'];
    box.innerHTML = Array.from({ length: 90 }, () => {
      const left = Math.random() * 100, dur = 2.4 + Math.random() * 2, delay = Math.random() * .8;
      return `<i style="left:${left}%;background:${colors[Math.floor(Math.random() * colors.length)]};--x:${(Math.random() - .5) * 300}px;--r:${Math.random() * 900}deg;animation-duration:${dur}s;animation-delay:${delay}s"></i>`;
    }).join('');
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 5500);
  }

  setStep(1);
})();
