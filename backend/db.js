// Step 2: Connect the PostgreSQL database to the backend (Express)
const { Pool } = require('pg');
require('dotenv').config();

// Online hosting (Render + Neon) gives one DATABASE_URL.
// On the local PC we use the separate DB_* values from .env.
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: true })
  : new Pool({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    });

module.exports = pool;
