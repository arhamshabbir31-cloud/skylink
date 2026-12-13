# SkyLink: Airline Reservation and Airport Operations System

Frontend (HTML, CSS, JS)  ->  Backend (Node.js + Express)  ->  Database (PostgreSQL)
Pages call URLs with get / post / patch / delete. Express runs the SQL query and sends the data back.

## Folders
- database/schema.sql  : creates the 16 tables
- database/seed.sql    : sample data (airports, aircraft, 72 seats, 5 flights, users)
- backend/             : server.js (APIs), db.js (Postgres connection), .env (your password)
- frontend/            : index.html (home), search.html, book.html, trips.html, checkin.html, flights.html + airport.html + admin.html (staff),
                         login.html, signup.html, account.html
- frontend/site.css    : the design (colours, fonts, animations); fonts/ and img/ are used by it
- frontend/*.js        : auth.js (login + menu), ui.js (shared helpers), home.js, search.js, book.js, app.js (staff board)
- backend/routes/auth.js, backend/middleware/auth.js : login, signup and role checks

## One-time setup
1. Install VS Code, Node.js (LTS) and PostgreSQL (with pgAdmin). Remember the Postgres password.
2. pgAdmin: right-click Databases > Create > Database, name it `skylink`.
3. Click `skylink` > Query Tool. Open database/schema.sql, run it (F5). Then open seed.sql and run it.
   Then open database/day4_flights.sql and run it (adds daily flights for the next 21 days; run it again any time to add more).
   Optional: run database/demo_bookings.sql to fill the Reports page with about 70 sample bookings.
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

## Features
| Part | What it does |
|---|---|
| Database | 16 PostgreSQL tables with keys, checks and sample data |
| Login | Sign up, log in (JWT), four roles: admin, airline staff, airport staff, passenger |
| Home page | Animated hero, live routes map, popular routes, departures board, stats |
| Booking | Search with a 7-day fare strip, seat map, passengers, payment, loyalty points |
| My Trips | All bookings as tickets, upcoming and past |
| Check-in | Online check-in with bags, boarding pass with QR code, live baggage tracker |
| Airport desk | Staff check passengers in, verify boarding passes, update bag status |
| Manage flights | Staff add flights, change status (delayed, boarding...) and delete |
| Admin panel | Users and roles, airports, aircraft with seat maps, maintenance, loyalty |
| Notifications | Bell in the menu: booking, check-in, bag and role updates |
| Reports | Revenue chart (30 days), top routes, economy vs business, payment methods, seats sold |

## APIs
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
| GET | /api/search?from=&to=&date= | Upcoming flights on a route, with seats left |
| GET | /api/routes | Popular routes with the lowest fare (home page) |
| GET | /api/stats | Counts for the home page (airports, flights, aircraft, tickets) |
| GET | /api/flights/:id/details | One flight |
| GET | /api/flights/:id/seats | Seat map: every seat, taken or free, and its price |
| POST | /api/bookings | Books seats in one SQL transaction: booking + passengers + tickets + payment + loyalty points (login needed) |
| GET | /api/bookings/mine | The logged-in user's bookings and tickets |
| GET | /api/tickets/:id | One ticket: check-in state, boarding pass, bags (owner or staff) |
| POST | /api/tickets/:id/checkin | Check in with bags, in one transaction: check_ins + boarding_passes + baggage |
| GET | /api/staff/flights | Staff: flights from today with check-in counts |
| GET | /api/staff/flights/:id/passengers | Staff: passenger list with check-in and bags |
| GET | /api/staff/verify/:code | Staff: check a boarding pass QR code at the gate |
| PATCH | /api/baggage/:id | Staff: move a bag (checked_in, loaded, in_transit, arrived, lost) |
| GET | /api/admin/overview | Admin: counts for the panel |
| GET, PATCH, DELETE | /api/admin/users | Admin: list users, change role, delete (not if they have bookings) |
| GET | /api/airlines | Airlines |
| POST, PATCH, DELETE | /api/admin/airports | Admin: add, edit, delete airports (not if flights use them) |
| GET, POST, DELETE | /api/admin/aircraft | Admin and airline staff: fleet; a new aircraft gets its seat map automatically |
| GET, POST, DELETE | /api/admin/maintenance | Admin and airline staff: service records and next service date |
| GET, PATCH | /api/admin/loyalty | Admin: points and tiers |
| GET | /api/admin/reports | Admin and airline staff: numbers for the Reports charts |
| GET | /api/notifications/mine | The logged-in user's notifications |
| PATCH | /api/notifications/read-all | Mark them all as read |
| GET | /api/aircraft | Aircraft for dropdowns |

## Booking rules (checked in the backend, not just the page)
- You must be logged in to book.
- A seat can be sold only once per flight (UNIQUE(flight_id, seat_id) + a locked flight row during booking).
- Business seats cost 75% more than the base fare.
- Everything is saved in one transaction: if any step fails, nothing is saved.
- Loyalty: 1 point per PKR 100. Silver from 0, Gold from 1,000, Platinum from 5,000 points.
- Payment is a demo: card numbers are never sent to the server; only method and amount are saved.

## Check-in rules
- Online check-in opens 48 hours before departure and closes 45 minutes before. Before that, a countdown is shown.
- Up to 2 checked bags per passenger: 23 kg each in economy, 32 kg in business.
- Gate is the same for everyone on a flight; boarding starts 30 minutes before departure.
- Each boarding pass gets a unique code, shown as a QR code (frontend/vendor/qrcode.js, MIT licence).
- Airport staff can check passengers in at the desk, verify codes at the gate and update bag status.
  The passenger's bag tracker refreshes every 15 seconds.
