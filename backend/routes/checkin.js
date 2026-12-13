// Day 5: online check-in, boarding pass (QR), baggage tracking, airport staff desk
const express = require('express');
const crypto = require('crypto');
const pool = require('../db');
const { requireLogin, requireRole } = require('../middleware/auth');

const router = express.Router();

// Check-in opens 48 hours before departure and closes 45 minutes before
const OPEN_HOURS = 48;
const CLOSE_MINUTES = 45;
const BOARDING_MINUTES = 30;          // boarding starts 30 min before departure
const MAX_BAGS = 2;
const BAG_LIMIT_KG = { economy: 23, business: 32 };
const BAG_STEPS = ['checked_in', 'loaded', 'in_transit', 'arrived'];
const STAFF = ['admin', 'airline_staff', 'airport_staff'];

// Everything we need to know about one ticket
const TICKET_SELECT = `
  SELECT t.ticket_id, t.price, b.booking_id, b.user_id,
         ps.full_name, ps.passport_no,
         s.seat_no, s.seat_class,
         f.flight_id, f.flight_no, f.departure_time, f.arrival_time, f.status AS flight_status,
         o.city AS origin_city, o.iata_code AS origin_code,
         d.city AS destination_city, d.iata_code AS destination_code,
         ci.checkin_id, ci.checkin_time,
         bp.pass_id, bp.gate, bp.boarding_time, bp.qr_code
  FROM tickets t
  JOIN bookings b ON b.booking_id = t.booking_id
  JOIN passengers ps ON ps.passenger_id = t.passenger_id
  JOIN seats s ON s.seat_id = t.seat_id
  JOIN flights f ON f.flight_id = t.flight_id
  JOIN airports o ON o.airport_id = f.origin_id
  JOIN airports d ON d.airport_id = f.destination_id
  LEFT JOIN check_ins ci ON ci.ticket_id = t.ticket_id
  LEFT JOIN boarding_passes bp ON bp.checkin_id = ci.checkin_id`;

async function bagsFor(ticketId, db = pool) {
  const r = await db.query(
    'SELECT baggage_id, weight_kg, status FROM baggage WHERE ticket_id = $1 ORDER BY baggage_id', [ticketId]);
  return r.rows.map(b => ({ ...b, weight_kg: Number(b.weight_kg), tag: `SL${String(b.baggage_id).padStart(6, '0')}` }));
}

// Is check-in open for this flight right now?
function checkinWindow(t) {
  const dep = new Date(t.departure_time).getTime(), now = Date.now();
  const opensAt = new Date(dep - OPEN_HOURS * 3600e3);
  const closesAt = new Date(dep - CLOSE_MINUTES * 60e3);
  let state = 'open', reason = '';
  if (['cancelled', 'departed', 'arrived'].includes(t.flight_status)) { state = 'closed'; reason = `This flight is ${t.flight_status}.`; }
  else if (now < opensAt.getTime()) { state = 'not_yet'; reason = `Check-in opens ${OPEN_HOURS} hours before departure.`; }
  else if (now > closesAt.getTime()) { state = 'closed'; reason = `Online check-in closed ${CLOSE_MINUTES} minutes before departure.`; }
  return { state, reason, opens_at: opensAt, closes_at: closesAt };
}

// Load a ticket and make sure this user may see it (owner or staff)
async function loadTicket(req, res) {
  const r = await pool.query(`${TICKET_SELECT} WHERE t.ticket_id = $1`, [req.params.ticketId]);
  const t = r.rows[0];
  if (!t) { res.status(404).json({ error: 'Ticket not found' }); return null; }
  if (t.user_id !== req.user.user_id && !STAFF.includes(req.user.role)) {
    res.status(403).json({ error: 'This ticket belongs to another account' }); return null;
  }
  return t;
}

function publicTicket(t, bags) {
  const { user_id, ...rest } = t;
  return {
    ...rest,
    checked_in: !!t.checkin_id,
    bag_limit_kg: BAG_LIMIT_KG[t.seat_class] || 23,
    max_bags: MAX_BAGS,
    window: checkinWindow(t),
    bags
  };
}

// GET /api/tickets/:ticketId  -> ticket, check-in state, boarding pass, bags
router.get('/tickets/:ticketId', requireLogin, async (req, res) => {
  try {
    const t = await loadTicket(req, res); if (!t) return;
    res.json(publicTicket(t, await bagsFor(t.ticket_id)));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/tickets/:ticketId/checkin  body: { bags: [20, 15] }  (kg per bag)
// check-in + boarding pass + bags saved together in one transaction
router.post('/tickets/:ticketId/checkin', requireLogin, async (req, res) => {
  const bags = Array.isArray(req.body.bags) ? req.body.bags.map(Number) : [];
  const client = await pool.connect();
  try {
    const t = await loadTicket(req, res); if (!t) return;
    if (t.checkin_id) return res.status(409).json({ error: 'This passenger is already checked in' });
    const w = checkinWindow(t);
    if (w.state !== 'open' && !STAFF.includes(req.user.role)) return res.status(400).json({ error: w.reason });
    if (w.state === 'closed') return res.status(400).json({ error: w.reason });

    const limit = BAG_LIMIT_KG[t.seat_class] || 23;
    if (bags.length > MAX_BAGS) return res.status(400).json({ error: `Maximum ${MAX_BAGS} checked bags per passenger` });
    if (bags.some(kg => !(kg > 0) || kg > limit)) return res.status(400).json({ error: `Each bag must weigh between 1 and ${limit} kg` });

    await client.query('BEGIN');
    const checkin = (await client.query(
      `INSERT INTO check_ins (ticket_id, status) VALUES ($1, 'checked_in') RETURNING checkin_id, checkin_time`,
      [t.ticket_id])).rows[0];

    // gate: same gate for every passenger on a flight (A1 - A12)
    const gate = `A${(t.flight_id % 12) + 1}`;
    const boarding = new Date(new Date(t.departure_time).getTime() - BOARDING_MINUTES * 60e3);
    const qr = `SKYLINK-${t.flight_no}-${t.seat_no}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    await client.query(
      `INSERT INTO boarding_passes (checkin_id, gate, boarding_time, qr_code) VALUES ($1, $2, $3, $4)`,
      [checkin.checkin_id, gate, boarding, qr]);

    for (const kg of bags) {
      await client.query(`INSERT INTO baggage (ticket_id, weight_kg, status) VALUES ($1, $2, 'checked_in')`, [t.ticket_id, kg]);
    }
    await client.query(
      `INSERT INTO notifications (user_id, message) VALUES ($1, $2)`,
      [t.user_id, `${t.full_name} is checked in for ${t.flight_no}. Gate ${gate}, boarding ${boarding.toTimeString().slice(0, 5)}.`]);
    await client.query('COMMIT');

    const fresh = (await pool.query(`${TICKET_SELECT} WHERE t.ticket_id = $1`, [t.ticket_id])).rows[0];
    res.status(201).json(publicTicket(fresh, await bagsFor(t.ticket_id)));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') return res.status(409).json({ error: 'This passenger is already checked in' });
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// ---------- Airport staff ----------

// GET /api/staff/flights  -> flights from today onwards, with check-in counts
router.get('/staff/flights', requireRole(...STAFF), async (req, res) => {
  const r = await pool.query(`
    SELECT f.flight_id, f.flight_no, f.departure_time, f.status,
           o.iata_code AS origin_code, d.iata_code AS destination_code,
           COUNT(t.ticket_id)::int AS passengers,
           COUNT(ci.checkin_id)::int AS checked_in
    FROM flights f
    JOIN airports o ON o.airport_id = f.origin_id
    JOIN airports d ON d.airport_id = f.destination_id
    LEFT JOIN tickets t ON t.flight_id = f.flight_id
    LEFT JOIN check_ins ci ON ci.ticket_id = t.ticket_id
    WHERE f.departure_time >= CURRENT_DATE
    GROUP BY f.flight_id, o.airport_id, d.airport_id
    ORDER BY (COUNT(t.ticket_id) = 0), f.departure_time
    LIMIT 60`);
  res.json(r.rows);
});

// GET /api/staff/flights/:flightId/passengers  -> passenger list with check-in + bags
router.get('/staff/flights/:flightId/passengers', requireRole(...STAFF), async (req, res) => {
  const r = await pool.query(`${TICKET_SELECT} WHERE t.flight_id = $1 ORDER BY LENGTH(s.seat_no), s.seat_no`, [req.params.flightId]);
  const list = [];
  for (const t of r.rows) list.push(publicTicket(t, await bagsFor(t.ticket_id)));
  res.json(list);
});

// GET /api/staff/verify/:code  -> scan a boarding pass QR at the gate
router.get('/staff/verify/:code', requireRole(...STAFF), async (req, res) => {
  const r = await pool.query(`${TICKET_SELECT} WHERE bp.qr_code = $1`, [req.params.code.trim().toUpperCase()]);
  if (!r.rows[0]) return res.status(404).json({ valid: false, error: 'No boarding pass with this code' });
  const t = r.rows[0];
  res.json({ valid: true, ticket: publicTicket(t, await bagsFor(t.ticket_id)) });
});

// PATCH /api/baggage/:id  body: { status }  -> move a bag along: checked_in -> loaded -> in_transit -> arrived (or lost)
router.patch('/baggage/:id', requireRole(...STAFF), async (req, res) => {
  const { status } = req.body;
  if (![...BAG_STEPS, 'lost'].includes(status)) return res.status(400).json({ error: 'Unknown bag status' });
  try {
    const r = await pool.query(
      `UPDATE baggage SET status = $1 WHERE baggage_id = $2
       RETURNING baggage_id, ticket_id, weight_kg, status`, [status, req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'Bag not found' });
    const bag = r.rows[0];
    // tell the passenger who booked
    await pool.query(
      `INSERT INTO notifications (user_id, message)
       SELECT b.user_id, $2 FROM tickets t JOIN bookings b ON b.booking_id = t.booking_id WHERE t.ticket_id = $1`,
      [bag.ticket_id, `Bag SL${String(bag.baggage_id).padStart(6, '0')} is now: ${status.replace('_', ' ')}.`]);
    res.json({ ...bag, weight_kg: Number(bag.weight_kg) });
  } catch (err) { res.status(400).json({ error: err.message }); }
});

module.exports = router;
