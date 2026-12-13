// Admin panel: users, airlines, airports, aircraft (+ seats), maintenance, loyalty, notifications
const express = require('express');
const pool = require('../db');
const { requireLogin, requireRole } = require('../middleware/auth');

const router = express.Router();
const adminOnly = requireRole('admin');
const fleetStaff = requireRole('admin', 'airline_staff');
const ROLES = ['admin', 'airline_staff', 'airport_staff', 'passenger'];

// small helper: run a query and send the rows, or a friendly error
// one = true -> send just the first row (for create / update)
const send = (res, promise, status = 200, one = false) =>
  promise.then(r => {
    if (one && !r.rows[0]) return res.status(404).json({ error: 'Not found' });
    res.status(status).json(one ? r.rows[0] : r.rows);
  })
         .catch(err => res.status(400).json({ error: friendly(err) }));

function friendly(err) {
  if (err.code === '23505') return 'This value already exists (it must be unique)';
  if (err.code === '23503') return /is not present/.test(err.detail || '') ? 'The selected item does not exist' : 'It is still used somewhere else, so it cannot be deleted';
  if (err.code === '23514') return 'One of the values is not allowed';
  if (err.code === '22P02' || err.code === '22007' || err.code === '22008') return 'One of the values has the wrong format';
  return err.message;
}

// ---------- overview counts ----------
router.get('/admin/overview', fleetStaff, async (req, res) => {
  const r = await pool.query(`
    SELECT (SELECT COUNT(*) FROM users)::int AS users,
           (SELECT COUNT(*) FROM airlines)::int AS airlines,
           (SELECT COUNT(*) FROM airports)::int AS airports,
           (SELECT COUNT(*) FROM aircraft)::int AS aircraft,
           (SELECT COUNT(*) FROM maintenance_records WHERE next_service_date < CURRENT_DATE + 14)::int AS service_due,
           (SELECT COUNT(*) FROM loyalty_accounts)::int AS loyalty_members`);
  res.json(r.rows[0]);
});

// ---------- users (admin only) ----------
router.get('/admin/users', adminOnly, (req, res) => send(res, pool.query(`
  SELECT u.user_id, u.name, u.email, u.role, u.phone, u.created_at,
         (SELECT COUNT(*) FROM bookings b WHERE b.user_id = u.user_id)::int AS bookings
  FROM users u ORDER BY u.user_id`)));

router.patch('/admin/users/:id', adminOnly, async (req, res) => {
  const { role } = req.body;
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Unknown role' });
  if (Number(req.params.id) === req.user.user_id && role !== 'admin') {
    return res.status(400).json({ error: 'You cannot remove your own admin role' });
  }
  const r = await pool.query('UPDATE users SET role = $1 WHERE user_id = $2 RETURNING user_id, name, role', [role, req.params.id]);
  if (!r.rowCount) return res.status(404).json({ error: 'User not found' });
  await pool.query('INSERT INTO notifications (user_id, message) VALUES ($1, $2)', [req.params.id, `Your account role is now: ${role.replace('_', ' ')}.`]);
  res.json(r.rows[0]);
});

router.delete('/admin/users/:id', adminOnly, async (req, res) => {
  if (Number(req.params.id) === req.user.user_id) return res.status(400).json({ error: 'You cannot delete your own account' });
  try {
    const r = await pool.query('DELETE FROM users WHERE user_id = $1', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'User not found' });
    res.json({ message: 'User deleted' });
  } catch (err) {
    res.status(400).json({ error: err.code === '23503' ? 'This user has bookings, so the account cannot be deleted' : friendly(err) });
  }
});

// ---------- airlines ----------
router.get('/airlines', (req, res) => send(res, pool.query(`
  SELECT al.*, (SELECT COUNT(*) FROM aircraft a WHERE a.airline_id = al.airline_id)::int AS aircraft
  FROM airlines al ORDER BY al.name`)));

router.post('/admin/airlines', adminOnly, (req, res) => {
  const { name, iata_code, country } = req.body;
  if (!name || !/^[A-Za-z0-9]{2}$/.test(iata_code || '')) return res.status(400).json({ error: 'Name and a 2-letter code are required' });
  send(res, pool.query('INSERT INTO airlines (name, iata_code, country) VALUES ($1, UPPER($2), $3) RETURNING *',
    [name.trim(), iata_code, country || null]), 201, true);
});

// ---------- airports (admin) ----------
router.post('/admin/airports', adminOnly, (req, res) => {
  const { name, city, country, iata_code } = req.body;
  if (!name || !city || !country || !/^[A-Za-z]{3}$/.test(iata_code || '')) {
    return res.status(400).json({ error: 'Name, city, country and a 3-letter code are required' });
  }
  send(res, pool.query('INSERT INTO airports (name, city, country, iata_code) VALUES ($1, $2, $3, UPPER($4)) RETURNING *',
    [name.trim(), city.trim(), country.trim(), iata_code]), 201, true);
});

router.patch('/admin/airports/:id', adminOnly, (req, res) => {
  const { name, city, country } = req.body;
  send(res, pool.query(`UPDATE airports SET name = COALESCE($1, name), city = COALESCE($2, city), country = COALESCE($3, country)
                        WHERE airport_id = $4 RETURNING *`, [name || null, city || null, country || null, req.params.id]), 200, true);
});

router.delete('/admin/airports/:id', adminOnly, async (req, res) => {
  try {
    await pool.query('DELETE FROM airports WHERE airport_id = $1', [req.params.id]);
    res.json({ message: 'Airport deleted' });
  } catch (err) {
    res.status(400).json({ error: err.code === '23503' ? 'Flights use this airport, so it cannot be deleted' : friendly(err) });
  }
});

// ---------- aircraft (admin + airline staff) ----------
router.get('/admin/aircraft', fleetStaff, (req, res) => send(res, pool.query(`
  SELECT a.aircraft_id, a.model, a.registration_no, a.capacity, al.name AS airline_name, al.airline_id,
         COUNT(s.seat_id) FILTER (WHERE s.seat_class = 'business')::int AS business_seats,
         COUNT(s.seat_id) FILTER (WHERE s.seat_class = 'economy')::int AS economy_seats,
         (SELECT COUNT(*) FROM flights f WHERE f.aircraft_id = a.aircraft_id AND f.departure_time > NOW())::int AS upcoming_flights,
         (SELECT MAX(m.next_service_date) FROM maintenance_records m WHERE m.aircraft_id = a.aircraft_id) AS next_service
  FROM aircraft a
  JOIN airlines al ON al.airline_id = a.airline_id
  LEFT JOIN seats s ON s.aircraft_id = a.aircraft_id
  GROUP BY a.aircraft_id, al.airline_id
  ORDER BY a.aircraft_id`)));

// new aircraft + its seat map (4 seats per row: A B | C D), in one transaction
router.post('/admin/aircraft', fleetStaff, async (req, res) => {
  const { airline_id, model, registration_no } = req.body;
  const businessRows = Number(req.body.business_rows ?? 2), economyRows = Number(req.body.economy_rows ?? 4);
  if (!airline_id || !model || !registration_no) return res.status(400).json({ error: 'Airline, model and registration are required' });
  if (!(businessRows >= 0 && businessRows <= 6 && economyRows >= 1 && economyRows <= 30)) {
    return res.status(400).json({ error: 'Business rows: 0-6, economy rows: 1-30' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const plane = (await client.query(
      `INSERT INTO aircraft (airline_id, model, registration_no, capacity) VALUES ($1, $2, UPPER($3), $4) RETURNING *`,
      [airline_id, model.trim(), registration_no.trim(), (businessRows + economyRows) * 4])).rows[0];
    await client.query(
      `INSERT INTO seats (aircraft_id, seat_no, seat_class)
       SELECT $1, r || l, CASE WHEN r <= $2::int THEN 'business' ELSE 'economy' END
       FROM generate_series(1, $2::int + $3::int) r, unnest(ARRAY['A','B','C','D']) l`,
      [plane.aircraft_id, businessRows, economyRows]);
    await client.query('COMMIT');
    res.status(201).json(plane);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: friendly(err) });
  } finally { client.release(); }
});

router.delete('/admin/aircraft/:id', fleetStaff, async (req, res) => {
  try {
    await pool.query('DELETE FROM aircraft WHERE aircraft_id = $1', [req.params.id]);
    res.json({ message: 'Aircraft deleted' });
  } catch (err) {
    res.status(400).json({ error: err.code === '23503' ? 'This aircraft has flights, so it cannot be deleted' : friendly(err) });
  }
});

// ---------- maintenance (admin + airline staff) ----------
router.get('/admin/maintenance', fleetStaff, (req, res) => send(res, pool.query(`
  SELECT m.*, a.model, a.registration_no,
         (m.next_service_date - CURRENT_DATE) AS days_left
  FROM maintenance_records m JOIN aircraft a ON a.aircraft_id = m.aircraft_id
  ORDER BY m.service_date DESC, m.maintenance_id DESC`)));

router.post('/admin/maintenance', fleetStaff, (req, res) => {
  const { aircraft_id, service_date, description, next_service_date } = req.body;
  if (!aircraft_id || !service_date) return res.status(400).json({ error: 'Aircraft and service date are required' });
  if (next_service_date && next_service_date <= service_date) return res.status(400).json({ error: 'Next service must be after the service date' });
  send(res, pool.query(
    `INSERT INTO maintenance_records (aircraft_id, service_date, description, next_service_date) VALUES ($1, $2, $3, $4) RETURNING *`,
    [aircraft_id, service_date, description || null, next_service_date || null]), 201, true);
});

router.delete('/admin/maintenance/:id', fleetStaff, (req, res) =>
  pool.query('DELETE FROM maintenance_records WHERE maintenance_id = $1', [req.params.id])
    .then(() => res.json({ message: 'Record deleted' }))
    .catch(err => res.status(400).json({ error: friendly(err) })));

// ---------- loyalty (admin) ----------
router.get('/admin/loyalty', adminOnly, (req, res) => send(res, pool.query(`
  SELECT l.loyalty_id, l.points, l.tier, p.passenger_id, p.full_name, p.passport_no,
         (SELECT COUNT(*) FROM tickets t WHERE t.passenger_id = p.passenger_id)::int AS trips
  FROM loyalty_accounts l JOIN passengers p ON p.passenger_id = l.passenger_id
  ORDER BY l.points DESC`)));

router.patch('/admin/loyalty/:passengerId', adminOnly, (req, res) => {
  const points = Math.round(Number(req.body.points));
  if (!(points >= 0)) return res.status(400).json({ error: 'Points must be 0 or more' });
  send(res, pool.query(`
    UPDATE loyalty_accounts SET points = $1,
      tier = CASE WHEN $1 >= 5000 THEN 'Platinum' WHEN $1 >= 1000 THEN 'Gold' ELSE 'Silver' END
    WHERE passenger_id = $2 RETURNING *`, [points, req.params.passengerId]), 200, true);
});

// ---------- notifications (every logged-in user) ----------
router.get('/notifications/mine', requireLogin, (req, res) => send(res, pool.query(
  `SELECT notification_id, message, is_read, created_at FROM notifications
   WHERE user_id = $1 ORDER BY created_at DESC, notification_id DESC LIMIT 30`, [req.user.user_id])));

router.patch('/notifications/read-all', requireLogin, (req, res) =>
  pool.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND NOT is_read', [req.user.user_id])
    .then(r => res.json({ updated: r.rowCount }))
    .catch(err => res.status(400).json({ error: friendly(err) })));

// ---------- reports (admin + airline staff) ----------
router.get('/admin/reports', fleetStaff, async (req, res) => {
  try {
    const q = sql => pool.query(sql).then(r => r.rows);
    const [totals, daily, routes, classes, methods, load, tiers, checkin] = await Promise.all([
      q(`SELECT COALESCE(SUM(p.amount), 0)::float AS revenue,
                (SELECT COUNT(*) FROM bookings)::int AS bookings,
                (SELECT COUNT(*) FROM tickets)::int AS tickets,
                (SELECT COALESCE(ROUND(AVG(price)), 0) FROM tickets)::float AS avg_fare
         FROM payments p WHERE p.status = 'paid'`),
      // revenue per day for the last 30 days (days with no sales show 0)
      q(`SELECT d::date::text AS day,
                COALESCE(SUM(p.amount), 0)::float AS revenue,
                COUNT(p.payment_id)::int AS bookings
         FROM generate_series(CURRENT_DATE - 29, CURRENT_DATE, INTERVAL '1 day') d
         LEFT JOIN payments p ON p.paid_at::date = d::date AND p.status = 'paid'
         GROUP BY d ORDER BY d`),
      q(`SELECT o.iata_code || ' → ' || de.iata_code AS route, o.city AS origin_city, de.city AS destination_city,
                COUNT(t.ticket_id)::int AS tickets, SUM(t.price)::float AS revenue
         FROM tickets t
         JOIN flights f ON f.flight_id = t.flight_id
         JOIN airports o ON o.airport_id = f.origin_id
         JOIN airports de ON de.airport_id = f.destination_id
         GROUP BY o.airport_id, de.airport_id ORDER BY revenue DESC LIMIT 6`),
      q(`SELECT s.seat_class AS label, COUNT(*)::int AS tickets, SUM(t.price)::float AS revenue
         FROM tickets t JOIN seats s ON s.seat_id = t.seat_id GROUP BY s.seat_class ORDER BY revenue DESC`),
      q(`SELECT method AS label, COUNT(*)::int AS payments, SUM(amount)::float AS revenue
         FROM payments WHERE status = 'paid' GROUP BY method ORDER BY revenue DESC`),
      // how full are the next flights
      q(`SELECT f.flight_id, f.flight_no, f.departure_time, o.iata_code AS origin_code, de.iata_code AS destination_code,
                a.capacity, COUNT(t.ticket_id)::int AS sold
         FROM flights f
         JOIN aircraft a ON a.aircraft_id = f.aircraft_id
         JOIN airports o ON o.airport_id = f.origin_id
         JOIN airports de ON de.airport_id = f.destination_id
         LEFT JOIN tickets t ON t.flight_id = f.flight_id
         WHERE f.departure_time > NOW() AND f.status <> 'cancelled'
         GROUP BY f.flight_id, a.aircraft_id, o.airport_id, de.airport_id
         ORDER BY f.departure_time LIMIT 8`),
      q(`SELECT tier AS label, COUNT(*)::int AS members FROM loyalty_accounts GROUP BY tier`),
      // check-in rate for flights leaving in the next 48 hours
      q(`SELECT COUNT(t.ticket_id)::int AS tickets, COUNT(ci.checkin_id)::int AS checked_in
         FROM tickets t JOIN flights f ON f.flight_id = t.flight_id
         LEFT JOIN check_ins ci ON ci.ticket_id = t.ticket_id
         WHERE f.departure_time BETWEEN NOW() AND NOW() + INTERVAL '48 hours'`)
    ]);
    res.json({ totals: totals[0], daily, routes, classes, methods, load, tiers, checkin: checkin[0] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
