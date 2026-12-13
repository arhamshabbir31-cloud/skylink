// Search results: date strip with lowest fares, flight cards, sorting
(async function () {
  const params = new URLSearchParams(location.search);
  const fromSel = document.getElementById('from');
  const toSel = document.getElementById('to');
  const dateInput = document.getElementById('date');
  const paxSel = document.getElementById('pax');
  const results = document.getElementById('results');
  let sortBy = 'time';
  let dayFlights = [];

  const today = isoDate(new Date());
  dateInput.min = today;
  dateInput.value = params.get('date') && params.get('date') >= today ? params.get('date') : isoDate(addDays(new Date(), 1));
  paxSel.value = Math.min(Math.max(Number(params.get('pax')) || 1, 1), 6);

  const airports = await loadAirportSelects(fromSel, toSel, params.get('from') || 1, params.get('to') || 2);
  initSwap(document.getElementById('swap'), fromSel, toSel);
  const airport = id => airports.find(a => String(a.airport_id) === String(id)) || {};

  // all upcoming flights on this route (used for the date strip prices)
  let routeFlights = [];

  async function loadRoute() {
    const q = new URLSearchParams({ from: fromSel.value, to: toSel.value });
    routeFlights = await (await fetch(`/api/search?${q}`)).json();
  }

  function renderHeader() {
    const f = airport(fromSel.value), t = airport(toSel.value);
    document.getElementById('t-from').textContent = f.city || 'From';
    document.getElementById('t-to').textContent = t.city || 'To';
    const pax = Number(paxSel.value);
    document.getElementById('t-sub').textContent =
      `${f.iata_code || ''} → ${t.iata_code || ''} · ${fmtLongDate(dateInput.value + 'T00:00')} · ${pax} traveller${pax > 1 ? 's' : ''}`;
    document.title = `SkyLink | ${f.city} to ${t.city}`;
  }

  // 7 days around the chosen date, each with its lowest fare
  function renderDates() {
    const chosen = new Date(dateInput.value + 'T00:00');
    let start = addDays(chosen, -3);
    if (isoDate(start) < today) start = new Date(today + 'T00:00');
    const strip = document.getElementById('dates');
    strip.innerHTML = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, i), iso = isoDate(d);
      const prices = routeFlights.filter(f => isoDate(f.departure_time) === iso).map(f => Number(f.base_price));
      const min = prices.length ? Math.min(...prices) : null;
      return `<button type="button" data-date="${iso}" class="${iso === dateInput.value ? 'on' : ''}">
        <small>${d.toLocaleDateString('en-GB', { weekday: 'short' })}</small>
        <b>${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</b>
        ${min ? `<em>${(min / 1000).toFixed(min % 1000 ? 1 : 0)}k</em>` : '<em class="none">—</em>'}
      </button>`;
    }).join('');
    strip.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      dateInput.value = b.dataset.date; update(false);
    }));
  }

  function renderResults() {
    const pax = Number(paxSel.value);
    const list = [...dayFlights];
    if (sortBy === 'price') list.sort((a, b) => a.base_price - b.base_price);
    else if (sortBy === 'duration') list.sort((a, b) => minutesBetween(a.departure_time, a.arrival_time) - minutesBetween(b.departure_time, b.arrival_time));
    else list.sort((a, b) => new Date(a.departure_time) - new Date(b.departure_time));

    document.getElementById('count').textContent =
      `${list.length} flight${list.length === 1 ? '' : 's'} on ${fmtDay(dateInput.value + 'T00:00')}`;

    if (!list.length) {
      const next = routeFlights.find(f => isoDate(f.departure_time) > dateInput.value);
      results.innerHTML = `
        <div class="panel empty">
          <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="#eef2fa"/><path d="M60 26a4 4 0 0 1 4 4v18l26 16v8l-26-8v16l8 6v6l-12-4-12 4v-6l8-6V64l-26 8v-8l26-16V30a4 4 0 0 1 4-4z" fill="#b8c6e3"/></svg>
          <h3>No flights on this day</h3>
          <p>${next ? `The next flight on this route is on <b>${fmtLongDate(next.departure_time)}</b>.` : 'There are no upcoming flights on this route. Try another city.'}</p>
          ${next ? `<button class="btn btn-coral" id="go-next">Show ${fmtDay(next.departure_time)}</button>` : ''}
        </div>`;
      if (next) document.getElementById('go-next').addEventListener('click', () => { dateInput.value = isoDate(next.departure_time); update(false); });
      return;
    }

    results.innerHTML = list.map((f, i) => {
      const mins = minutesBetween(f.departure_time, f.arrival_time);
      const enough = f.seats_left >= pax;
      return `
      <article class="flight-card" style="--i:${i}">
        <div class="fc-air">
          <span class="fc-logo">${PLANE_SVG}</span>
          <div><b>${f.flight_no}</b><small>${escapeHtml(f.airline_name)} · ${escapeHtml(f.aircraft_model)}</small></div>
        </div>
        <div class="fc-times">
          <div class="fc-time"><strong>${fmtTime(f.departure_time)}</strong><span>${f.origin_code}</span></div>
          <div class="fc-line"><small>${fmtDuration(mins)} · Non-stop</small><div class="bar">${PLANE_SVG}</div><small>${f.status === 'delayed' ? '<span style="color:var(--warn)">Delayed</span>' : 'On time'}</small></div>
          <div class="fc-time right"><strong>${fmtTime(f.arrival_time)}</strong><span>${f.destination_code}</span></div>
        </div>
        <div class="fc-price">
          <small>From / person</small>
          <strong>${fmtPKR(f.base_price)}</strong>
          <span class="seats-left ${f.seats_left <= 6 ? 'low' : ''}">${f.seats_left} seats left</span>
          ${enough
            ? `<a class="btn btn-coral" href="book.html?flight=${f.flight_id}&pax=${pax}">Select</a>`
            : `<button class="btn btn-ghost-dark" disabled>Not enough seats</button>`}
        </div>
      </article>`;
    }).join('');
  }

  async function update(reloadRoute = true) {
    if (fromSel.value === toSel.value) { toast('From and To cannot be the same city', 'bad'); return; }
    history.replaceState(null, '', `?${new URLSearchParams({ from: fromSel.value, to: toSel.value, date: dateInput.value, pax: paxSel.value })}`);
    results.innerHTML = '<div class="skeleton" style="height:150px;margin-bottom:16px"></div><div class="skeleton" style="height:150px"></div>';
    if (reloadRoute) await loadRoute();
    dayFlights = routeFlights.filter(f => isoDate(f.departure_time) === dateInput.value);
    renderHeader(); renderDates(); renderResults();
  }

  document.getElementById('search-form').addEventListener('submit', e => { e.preventDefault(); update(true); });
  paxSel.addEventListener('change', () => { renderHeader(); renderResults(); });
  document.querySelectorAll('#sort button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#sort button').forEach(x => x.classList.toggle('on', x === b));
    sortBy = b.dataset.sort; renderResults();
  }));

  update(true);
})();
