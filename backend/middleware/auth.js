// Checks the login token sent by the frontend, and the user's role
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'skylink-dev-secret-change-me';

// Any logged-in user
function requireLogin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in first' });
  try {
    req.user = jwt.verify(token, JWT_SECRET); // { user_id, name, role }
    next();
  } catch {
    res.status(401).json({ error: 'Session expired, please log in again' });
  }
}

// Only some roles, e.g. requireRole('admin', 'airline_staff')
function requireRole(...roles) {
  return (req, res, next) => requireLogin(req, res, () => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission for this' });
    }
    next();
  });
}

module.exports = { requireLogin, requireRole, JWT_SECRET };
