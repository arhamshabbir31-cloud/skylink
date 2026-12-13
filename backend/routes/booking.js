// Day 4: flight search, seat map, booking and payment
const express = require('express');
const pool = require('../db');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();

const BUSINESS_MULTIPLIER = 1.75; // business seats cost 75% more
const seatPrice = (base, seatClass) =>
  Math.round(Number(base) * (seatClass === 'business' ? BUSINESS_MULTIPLIER : 1));

const FLIGHT_SELECT = `
  SELECT f.flight_id, f.flight_no, f.departure_time, f.arrival_time, f.base_price, f.status,
         o.airport_id AS origin_id, o.city AS origin_city, o.iata_code AS origin_code, o.name AS origin_name,
         d.airport_id AS destination_id, d.city AS destination_city, d.iata_code AS destination_code, d.name AS destination_name,
         a.model AS aircraft_model, al.name AS airline_name,
         ((SELECT COUNT(*) FROM seats s WHERE s.aircraft_id = f.aircraft_id)
           - (SELECT COUNT(*) FROM tickets t WHERE t.flight_id = f.flight_id))::int AS seats_left
  FROM flights f
  JOIN airports o ON f.origin_id = o.airport_id
  JOIN airports d ON f.destination_id = d.airport_id
  JOIN aircraft a ON f.aircraft_id = a.aircraft_id
  JOIN airlines al ON a.airline_id = al.airline_id`;

const BOOKABLE = "f.status NOT IN ('cancelled','departed','arrived') AND f.departure_time > NOW()";

// GET /api/search?from=1&to=2&date=2026-12-20
router.get('/search', async (req, res) => {
  const { from, to, date, limit } = req.query;
  const where = [BOOKABLE];
  const params = [];
  if (from) { params.push(from); where.push(`f.origin_id = $${params.length}`); }
  if (to)   { params.push(to);   where.push(`f.destination_id = $${params.length}`); }
  if (date) { params.push(date); where.push(`f.departure_time::date = $${params.length}`); }
  const max = Math.min(Number(limit) || 200, 200);
  try {
    const result = await pool.query(
      `${FLIGHT_SELECT} WHERE ${where.join(' AND ')} ORDER BY f.departure_time LIMIT ${max}`, params);
    res.json(result.rows);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// GET /api/routes  -> popular routes with the lowest fare (home page cards)
router.get('/routes', async (req, res) => {
  const result = await pool.query(`
    SELECT o.airport_id AS origin_id, o.city AS origin_city, o.iata_code AS origin_code,
           d.airport_id AS destination_id, d.city AS destination_city, d.iata_code AS destination_code,
           MIN(f.base_price) AS from_price, COUNT(*)::int AS flights,
           MIN(f.departure_time) AS next_departure,
           ROUND(AVG(EXTRACT(EPOCH FROM (f.arrival_time - f.departure_time)) / 60))::int AS minutes
    FROM flights f
    JOIN airports o ON o.airport_id = f.origin_id
    JOIN airports d ON d.airport_id = f.destination_id
    WHERE ${BOOKABLE}
    GROUP BY o.airport_id, d.airport_id
    ORDER BY flights DESC, from_price
    LIMIT 8`);
  res.json(result.rows);
});

// GET /api/stats  -> numbers for the home page counters
router.get('/stats', async (req, res) => {
  const result = await pool.query(`
    SELECT (SELECT COUNT(*) FROM airports)::int AS airports,
           (SELECT COUNT(*) FROM flights f WHERE ${BOOKABLE})::int AS upcoming_flights,
           (SELECT COUNT(*) FROM aircraft)::int AS aircraft,
           (SELECT COUNT(*) FROM tickets)::int AS tickets_sold`);
  res.json(result.rows[0]);
});

// GET /api/flights/:id/details  -> one flight
router.get('/flights/:id/details', async (req, res) => {
  const result = await pool.query(`${FLIGHT_SELECT} WHERE f.flight_id = $1`, [req.params.id]);
  if (result.rowCount === 0) return res.status(404).json({ error: 'Flight not found' });
  res.json(result.rows[0]);
});

// GET /api/flights/:id/seats  -> seat map with taken / free and price
router.get('/flights/:id/seats', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT s.seat_id, s.seat_no, s.seat_class, f.base_price,
             (t.ticket_id IS NOT NULL) AS taken
      FROM flights f
      JOIN seats s ON s.aircraft_id = f.aircraft_id
      LEFT JOIN tickets t ON t.seat_id = s.seat_id AND t.flight_id = f.flight_id
      WHERE f.flight_id = $1
      ORDER BY LENGTH(s.seat_no), s.seat_no`, [req.params.id]);
    res.json(result.rows.map(r => ({
      seat_id: r.seat_id, seat_no: r.seat_no, seat_class: r.seat_class,
      taken: r.taken, price: seatPrice(r.base_price, r.seat_class)
    })));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// POST /api/bookings  -> booking + passengers + tickets + payment, all or nothing (SQL transaction)
// body: { flight_id, payment_method, passengers: [{ full_name, passport_no, date_of_birth, phone, seat_id }] }
router.post('/bookings', requireLogin, async (req, res) => {
  const { flight_id, payment_method, passengers } = req.body;
  if (!flight_id || !Array.isArray(passengers) || passengers.length === 0) {
    return res.status(400).json({ error: 'Choose a flight and add at least one passenger' });
  }
  if (passengers.length > 6) return res.status(400).json({ error: 'Maximum 6 passengers per booking' });
  if (new Set(passengers.map(p => Number(p.seat_id))).size !== passengers.length) {
    return res.status(400).json({ error: 'Each passenger needs a different seat' });
  }
  for (const p of passengers) {
    if (!p.full_name || !p.passport_no || !p.seat_id) {
      return res.status(400).json({ error: 'Every passenger needs a name, passport number and seat' });
    }
  }
  if (new Set(passengers.map(p => String(p.passport_no).trim().toUpperCase())).size !== passengers.length) {
    return res.status(400).json({ error: 'Two passengers cannot have the same passport number' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // lock the flight row so two people cannot book the same seat at the same moment
    const flight = (await client.query(
      `SELECT flight_id, flight_no, aircraft_id, base_price, status, departure_time
       FROM flights WHERE flight_id = $1 FOR UPDATE`, [flight_id])).rows[0];
    if (!flight) throw { status: 404, message: 'Flight not found' };
    if (['cancelled', 'departed', 'arrived'].includes(flight.status) || new Date(flight.departure_time) < new Date()) {
      throw { status: 400, message: 'This flight can no longer be booked' };
    }

    // seats must belong to this aircraft and still be free
    const seatIds = passengers.map(p => Number(p.seat_id));
    const seats = (await client.query(
      `SELECT s.seat_id, s.seat_no, s.seat_class,
              EXISTS (SELECT 1 FROM tickets t WHERE t.flight_id = $1 AND t.seat_id = s.seat_id) AS taken
       FROM seats s WHERE s.aircraft_id = $2 AND s.seat_id = ANY($3::int[])`,
      [flight_id, flight.aircraft_id, seatIds])).rows;
    if (seats.length !== seatIds.length) throw { status: 400, message: 'One of the seats does not exist on this flight' };
    const taken = seats.filter(s => s.taken).map(s => s.seat_no);
    if (taken.length) throw { status: 409, message: `Seat ${taken.join(', ')} was just booked by someone else. Please pick another.` };
    const seatById = Object.fromEntries(seats.map(s => [s.seat_id, s]));

    const total = passengers.reduce((sum, p) => sum + seatPrice(flight.base_price, seatById[p.seat_id].seat_class), 0);

    const booking = (await client.query(
      `INSERT INTO bookings (user_id, total_amount, status) VALUES ($1, $2, 'confirmed') RETURNING *`,
      [req.user.user_id, total])).rows[0];

    const tickets = [];
    for (const p of passengers) {
      // same passport = same passenger record (keeps loyalty points together)
      const passenger = (await client.query(
        `INSERT INTO passengers (full_name, passport_no, date_of_birth, phone)
         VALUES ($1, UPPER($2), $3, $4)
         ON CONFLICT (passport_no) DO UPDATE
           SET full_name = EXCLUDED.full_name,
               date_of_birth = COALESCE(EXCLUDED.date_of_birth, passengers.date_of_birth),
               phone = COALESCE(EXCLUDED.phone, passengers.phone)
         RETURNING passenger_id`,
        [p.full_name.trim(), String(p.passport_no).trim(), p.date_of_birth || null, p.phone || null])).rows[0];

      const seat = seatById[p.seat_id];
      const price = seatPrice(flight.base_price, seat.seat_class);
      const ticket = (await client.query(
        `INSERT INTO tickets (booking_id, passenger_id, flight_id, seat_id, price)
         VALUES ($1, $2, $3, $4, $5) RETURNING ticket_id`,
        [booking.booking_id, passenger.passenger_id, flight_id, seat.seat_id, price])).rows[0];

      // loyalty: 1 point for every 100 PKR
      const points = Math.floor(price / 100);
      const loyalty = (await client.query(
        `INSERT INTO loyalty_accounts (passenger_id, points) VALUES ($1, $2)
         ON CONFLICT (passenger_id) DO UPDATE SET points = loyalty_accounts.points + EXCLUDED.points
         RETURNING points`,
        [passenger.passenger_id, points])).rows[0];
      const tier = loyalty.points >= 5000 ? 'Platinum' : loyalty.points >= 1000 ? 'Gold' : 'Silver';
      await client.query('UPDATE loyalty_accounts SET tier = $1 WHERE passenger_id = $2', [tier, passenger.passenger_id]);

      tickets.push({ ticket_id: ticket.ticket_id, full_name: p.full_name.trim(), seat_no: seat.seat_no,
                     seat_class: seat.seat_class, price, points, total_points: loyalty.points, tier });
    }

    const method = ['card', 'jazzcash', 'easypaisa', 'cash'].includes(payment_method) ? payment_method : 'card';
    const payment = (await client.query(
      `INSERT INTO payments (booking_id, amount, method, status) VALUES ($1, $2, $3, 'paid') RETURNING payment_id`,
      [booking.booking_id, total, method])).rows[0];

    await client.query(
      `INSERT INTO notifications (user_id, message) VALUES ($1, $2)`,
      [req.user.user_id, `Booking #${booking.booking_id} for flight ${flight.flight_no} is confirmed (${tickets.length} seat${tickets.length > 1 ? 's' : ''}).`]);

    await client.query('COMMIT');
    res.status(201).json({ booking_id: booking.booking_id, flight_no: flight.flight_no, total, method,
                           payment_id: payment.payment_id, tickets });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ error: 'One of these seats was just taken. Please pick another.' });
    res.status(err.status || 500).json({ error: err.message || 'Booking failed' });
  } finally {
    client.release();
  }
});

// GET /api/bookings/mine  -> the logged-in user's bookings with tickets
router.get('/bookings/mine', requireLogin, async (req, res) => {
  const result = await pool.query(`
    SELECT b.booking_id, b.booking_date, b.total_amount, b.status,
           f.flight_id, f.flight_no, f.departure_time, f.arrival_time, f.status AS flight_status,
           o.city AS origin_city, o.iata_code AS origin_code,
           d.city AS destination_city, d.iata_code AS destination_code,
           p.method AS payment_method,
           json_agg(json_build_object('ticket_id', t.ticket_id, 'full_name', ps.full_name,
                    'seat_no', s.seat_no, 'seat_class', s.seat_class, 'price', t.price,
                    'checked_in', ci.checkin_id IS NOT NULL, 'gate', bp.gate,
                    'bags', (SELECT COUNT(*) FROM baggage bg WHERE bg.ticket_id = t.ticket_id)) ORDER BY s.seat_no) AS tickets
    FROM bookings b
    JOIN tickets t ON t.booking_id = b.booking_id
    JOIN passengers ps ON ps.passenger_id = t.passenger_id
    JOIN seats s ON s.seat_id = t.seat_id
    JOIN flights f ON f.flight_id = t.flight_id
    JOIN airports o ON o.airport_id = f.origin_id
    JOIN airports d ON d.airport_id = f.destination_id
    LEFT JOIN payments p ON p.booking_id = b.booking_id
    LEFT JOIN check_ins ci ON ci.ticket_id = t.ticket_id
    LEFT JOIN boarding_passes bp ON bp.checkin_id = ci.checkin_id
    WHERE b.user_id = $1
    GROUP BY b.booking_id, f.flight_id, o.airport_id, d.airport_id, p.payment_id
    ORDER BY f.departure_time DESC`, [req.user.user_id]);
  res.json(result.rows);
});

module.exports = router;
