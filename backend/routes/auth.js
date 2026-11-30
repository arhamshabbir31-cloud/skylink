// Login and signup APIs
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { requireLogin, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

function makeToken(user) {
  return jwt.sign(
    { user_id: user.user_id, name: user.name, role: user.role },
    JWT_SECRET,
    { expiresIn: '1d' }
  );
}

// POST /api/auth/signup  -> new passenger account
router.post('/signup', async (req, res) => {
  const { name, email, password, phone } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email and password are required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, phone)
       VALUES ($1, LOWER($2), $3, 'passenger', $4)
       RETURNING user_id, name, email, role`,
      [name.trim(), email.trim(), hash, phone || null]);
    const user = result.rows[0];
    res.status(201).json({ token: makeToken(user), user });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'This email is already registered' });
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
  try {
    const result = await pool.query('SELECT * FROM users WHERE email = LOWER($1)', [email.trim()]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Wrong email or password' });
    }
    res.json({
      token: makeToken(user),
      user: { user_id: user.user_id, name: user.name, email: user.email, role: user.role }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/auth/me  -> who is logged in
router.get('/me', requireLogin, async (req, res) => {
  const result = await pool.query(
    'SELECT user_id, name, email, role, phone, created_at FROM users WHERE user_id = $1',
    [req.user.user_id]);
  if (result.rowCount === 0) return res.status(404).json({ error: 'User not found' });
  res.json(result.rows[0]);
});

module.exports = router;
