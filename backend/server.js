// SkyLink backend
// Frontend -> (get / post / patch / delete URL) -> Express -> SQL query -> PostgreSQL
const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();
const pool = require('./db');
const authRoutes = require('./routes/auth');
const bookingRoutes = require('./routes/booking');
const checkinRoutes = require('./routes/checkin');
const adminRoutes = require('./routes/admin');
const { requireRole } = require('./middleware/auth');

const app = express();
app.use(cors());
app.use(express.json());

// Serve the frontend pages (HTML, CSS, JS)
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// Login and signup: /api/auth/signup, /api/auth/login, /api/auth/me
app.use('/api/auth', authRoutes);

// Day 4: search, seats, bookings
app.use('/api', bookingRoutes);

// Day 5: check-in, boarding pass, baggage, airport staff desk
app.use('/api', checkinRoutes);

// Admin panel: users, airports, aircraft, maintenance, loyalty, notifications
app.use('/api', adminRoutes);

// Only these roles can add, change or delete flights
const flightStaff = requireRole('admin', 'airline_staff');

// Test: is the database connected?
app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW() AS time');
    res.json({ database: 'connected', time: result.rows[0].time });
  } catch (err) {
    res.status(500).json({ database: 'not connected', error: err.message });
  }
});

// ---------- FLIGHTS ----------

// GET all flights (with airport names)
app.get('/api/flights', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT f.flight_id, f.flight_no, f.departure_time, f.arrival_time,
             f.base_price, f.status, f.aircraft_id, f.origin_id, f.destination_id,
             o.city AS origin_city, o.iata_code AS origin_code,
             d.city AS destination_city, d.iata_code AS destination_code,
             a.model AS aircraft_model
      FROM flights f
      JOIN airports o ON f.origin_id = o.airport_id
      JOIN airports d ON f.destination_id = d.airport_id
      JOIN aircraft a ON f.aircraft_id = a.aircraft_id
      ORDER BY f.departure_time`);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST add a new flight
app.post('/api/flights', flightStaff, async (req, res) => {
  const { flight_no, aircraft_id, origin_id, destination_id,
          departure_time, arrival_time, base_price } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO flights (flight_no, aircraft_id, origin_id, destination_id,
                            departure_time, arrival_time, base_price)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [flight_no, aircraft_id, origin_id, destination_id,
       departure_time, arrival_time, base_price]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PATCH change a flight's status (e.g. delayed, boarding) - airport staff can do this too
app.patch('/api/flights/:id', requireRole('admin', 'airline_staff', 'airport_staff'), async (req, res) => {
  try {
    const result = await pool.query(
      'UPDATE flights SET status = $1 WHERE flight_id = $2 RETURNING *',
      [req.body.status, req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Flight not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE a flight
app.delete('/api/flights/:id', flightStaff, async (req, res) => {
  try {
    const result = await pool.query('DELETE FROM flights WHERE flight_id = $1', [req.params.id]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Flight not found' });
    res.json({ message: 'Flight deleted' });
  } catch (err) {
    res.status(400).json({ error: 'Cannot delete: this flight already has tickets' });
  }
});

// ---------- AIRPORTS and AIRCRAFT (for dropdowns) ----------
app.get('/api/airports', async (req, res) => {
  const result = await pool.query('SELECT * FROM airports ORDER BY city');
  res.json(result.rows);
});

app.get('/api/aircraft', async (req, res) => {
  const result = await pool.query('SELECT * FROM aircraft ORDER BY aircraft_id');
  res.json(result.rows);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SkyLink running at http://localhost:${PORT}`));
