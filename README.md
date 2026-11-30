# SkyLink: Airline Reservation and Airport Operations System

Frontend (HTML, CSS, JS)  ->  Backend (Node.js + Express)  ->  Database (PostgreSQL)
Pages call URLs with get / post / patch / delete. Express runs the SQL query and sends the data back.

## Folders
- database/schema.sql  : creates the 16 tables
- database/seed.sql    : sample data (airports, aircraft, 72 seats, 5 flights, users)
- backend/             : server.js (APIs), db.js (Postgres connection), .env (your password)
- frontend/            : index.html (flights), login.html, signup.html, account.html, auth.js, app.js, style.css
- backend/routes/auth.js, backend/middleware/auth.js : login, signup and role checks

## One-time setup
1. Install VS Code, Node.js (LTS) and PostgreSQL (with pgAdmin). Remember the Postgres password.
2. pgAdmin: right-click Databases > Create > Database, name it `skylink`.
3. Click `skylink` > Query Tool. Open database/schema.sql, run it (F5). Then open seed.sql and run it.
4. In the backend folder, copy `.env.example`, rename the copy to `.env`, and write your Postgres password.
5. Open the skylink folder in VS Code, then in the terminal:
   cd backend
   npm install
   npm start
6. Open http://localhost:3000 in the browser.
   Check http://localhost:3000/api/health : it should say "database": "connected".

Optional: add a line `JWT_SECRET=any_long_random_text` to your .env (used to sign login tokens).

Sample logins (password for all: password123):
admin@skylink.com, airline@skylink.com, airport@skylink.com, passenger@skylink.com

## 7-day plan (6 steps: database, connect, APIs, queries, frontend, pages)
| Day | Work | Step | Status |
|---|---|---|---|
| 1 | Create database and 16 tables, add sample data | 1. Database | Done |
| 2 | Connect Postgres to Express, flights APIs (get, post, patch, delete), flight board page | 2-6 for flights | Done |
| 3 | Login and signup (users table), role-based pages | 3, 4, 5 | Done |
| 4 | Flight search, seat map, booking, tickets, payment | 3-6 | Next |
| 5 | Check-in, QR boarding pass, baggage tracker | 3-6 | |
| 6 | Admin panel: airports, aircraft, maintenance, loyalty, notifications | 3-6 | |
| 7 | Dashboard charts, design polish, testing, final report | 6 | |

## APIs so far
| Method | URL | What it does |
|---|---|---|
| GET | /api/health | Checks the database connection |
| POST | /api/auth/signup | Creates a passenger account (password is hashed with bcrypt) |
| POST | /api/auth/login | Logs in and returns a token (JWT) |
| GET | /api/auth/me | The logged-in user's details |
| GET | /api/flights | All flights with airport names |
| POST | /api/flights | Adds a flight (admin, airline staff) |
| PATCH | /api/flights/:id | Changes a flight's status (admin, airline staff, airport staff) |
| DELETE | /api/flights/:id | Deletes a flight (admin, airline staff; blocked if it has tickets) |
| GET | /api/airports | Airports for dropdowns |
| GET | /api/aircraft | Aircraft for dropdowns |
