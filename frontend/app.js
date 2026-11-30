// Frontend: talks to the backend using get / post / patch / delete URLs
const API = '/api';

// Who can do what on this page
const canAddOrDelete = hasRole('admin', 'airline_staff');
const canChangeStatus = hasRole('admin', 'airline_staff', 'airport_staff');

// GET: show all flights
async function loadFlights() {
  const res = await fetch(`${API}/flights`);
  const flights = await res.json();
  const rows = document.getElementById('flight-rows');
  if (!res.ok) { rows.innerHTML = `<tr><td colspan="7">Error: ${flights.error}</td></tr>`; return; }
  if (flights.length === 0) { rows.innerHTML = '<tr><td colspan="7">No flights yet</td></tr>'; return; }

  const statuses = ['scheduled', 'boarding', 'delayed', 'departed', 'arrived', 'cancelled'];
  rows.innerHTML = flights.map(f => `
    <tr>
      <td class="code">${f.flight_no}</td>
      <td>${f.origin_city} (${f.origin_code})</td>
      <td>${f.destination_city} (${f.destination_code})</td>
      <td>${new Date(f.departure_time).toLocaleString()}</td>
      <td>${Number(f.base_price).toLocaleString()}</td>
      <td>
        ${canChangeStatus
          ? `<select class="status ${f.status}" onchange="changeStatus(${f.flight_id}, this.value)">
               ${statuses.map(s => `<option ${s === f.status ? 'selected' : ''}>${s}</option>`).join('')}
             </select>`
          : `<span class="pill ${f.status}">${f.status}</span>`}
      </td>
      <td>${canAddOrDelete ? `<button class="delete" onclick="deleteFlight(${f.flight_id})">Delete</button>` : ''}</td>
    </tr>`).join('');
}

// PATCH: change a flight's status
async function changeStatus(id, status) {
  const res = await apiFetch(`${API}/flights/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status })
  });
  if (!res.ok) showMessage((await res.json()).error, false);
  loadFlights();
}

// DELETE: remove a flight
async function deleteFlight(id) {
  const res = await apiFetch(`${API}/flights/${id}`, { method: 'DELETE' });
  const data = await res.json();
  showMessage(data.message || data.error, res.ok);
  loadFlights();
}

// POST: add a new flight from the form
document.getElementById('flight-form').addEventListener('submit', async e => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target));
  const res = await apiFetch(`${API}/flights`, {
    method: 'POST',
    body: JSON.stringify(body)
  });
  const data = await res.json();
  showMessage(res.ok ? `Flight ${data.flight_no} added` : data.error, res.ok);
  if (res.ok) { e.target.reset(); loadFlights(); }
});

// Fill the dropdowns (airports and aircraft) from the database
async function loadDropdowns() {
  const airports = await (await fetch(`${API}/airports`)).json();
  const aircraft = await (await fetch(`${API}/aircraft`)).json();
  const airportOptions = airports.map(a => `<option value="${a.airport_id}">${a.city} (${a.iata_code})</option>`).join('');
  document.getElementById('origin').innerHTML = airportOptions;
  document.getElementById('destination').innerHTML = airportOptions;
  document.getElementById('aircraft').innerHTML =
    aircraft.map(a => `<option value="${a.aircraft_id}">${a.model} (${a.registration_no})</option>`).join('');
}

function showMessage(text, ok) {
  const m = document.getElementById(canAddOrDelete ? 'message' : 'notice');
  m.hidden = false;
  m.textContent = text;
  m.style.color = ok ? '#0a8f4d' : '#c62828';
}

// Show the right things for this user
const notice = document.getElementById('notice');
if (!currentUser()) {
  notice.hidden = false;
  notice.innerHTML = 'You are browsing as a guest. <a href="login.html">Log in</a> to book or manage flights.';
} else if (!canChangeStatus) {
  notice.hidden = false;
  notice.textContent = 'Booking opens on Day 4. For now you can view all flights.';
}

loadFlights();
if (canAddOrDelete) {
  document.getElementById('add-flight').hidden = false;
  loadDropdowns();
}
