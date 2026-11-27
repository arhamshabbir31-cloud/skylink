-- SkyLink: Airline Reservation and Airport Operations System
-- PostgreSQL schema: 16 tables
-- Run this in pgAdmin Query Tool on the "skylink" database.

DROP TABLE IF EXISTS notifications, boarding_passes, baggage, check_ins, payments,
  tickets, bookings, loyalty_accounts, passengers, seats, flights,
  maintenance_records, aircraft, airports, airlines, users CASCADE;

-- 1. users (login for admin, airline staff, airport staff, passenger)
CREATE TABLE users (
  user_id       SERIAL PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role          VARCHAR(20) NOT NULL DEFAULT 'passenger'
                CHECK (role IN ('admin','airline_staff','airport_staff','passenger')),
  phone         VARCHAR(20),
  created_at    TIMESTAMP DEFAULT NOW()
);

-- 2. airlines
CREATE TABLE airlines (
  airline_id SERIAL PRIMARY KEY,
  name       VARCHAR(100) NOT NULL,
  iata_code  CHAR(2) UNIQUE NOT NULL,
  country    VARCHAR(60)
);

-- 3. airports
CREATE TABLE airports (
  airport_id SERIAL PRIMARY KEY,
  name       VARCHAR(120) NOT NULL,
  city       VARCHAR(60) NOT NULL,
  country    VARCHAR(60) NOT NULL,
  iata_code  CHAR(3) UNIQUE NOT NULL
);

-- 4. aircraft
CREATE TABLE aircraft (
  aircraft_id     SERIAL PRIMARY KEY,
  airline_id      INT NOT NULL REFERENCES airlines(airline_id) ON DELETE CASCADE,
  model           VARCHAR(60) NOT NULL,
  registration_no VARCHAR(20) UNIQUE NOT NULL,
  capacity        INT NOT NULL CHECK (capacity > 0)
);

-- 5. maintenance_records
CREATE TABLE maintenance_records (
  maintenance_id    SERIAL PRIMARY KEY,
  aircraft_id       INT NOT NULL REFERENCES aircraft(aircraft_id) ON DELETE CASCADE,
  service_date      DATE NOT NULL,
  description       TEXT,
  next_service_date DATE
);

-- 6. seats
CREATE TABLE seats (
  seat_id     SERIAL PRIMARY KEY,
  aircraft_id INT NOT NULL REFERENCES aircraft(aircraft_id) ON DELETE CASCADE,
  seat_no     VARCHAR(5) NOT NULL,
  seat_class  VARCHAR(20) NOT NULL DEFAULT 'economy'
              CHECK (seat_class IN ('economy','business','first')),
  UNIQUE (aircraft_id, seat_no)
);

-- 7. flights
CREATE TABLE flights (
  flight_id      SERIAL PRIMARY KEY,
  flight_no      VARCHAR(10) NOT NULL,
  aircraft_id    INT NOT NULL REFERENCES aircraft(aircraft_id),
  origin_id      INT NOT NULL REFERENCES airports(airport_id),
  destination_id INT NOT NULL REFERENCES airports(airport_id),
  departure_time TIMESTAMP NOT NULL,
  arrival_time   TIMESTAMP NOT NULL,
  base_price     NUMERIC(10,2) NOT NULL,
  status         VARCHAR(20) NOT NULL DEFAULT 'scheduled'
                 CHECK (status IN ('scheduled','boarding','delayed','departed','arrived','cancelled')),
  CHECK (origin_id <> destination_id),
  CHECK (arrival_time > departure_time)
);

-- 8. passengers
CREATE TABLE passengers (
  passenger_id  SERIAL PRIMARY KEY,
  full_name     VARCHAR(100) NOT NULL,
  passport_no   VARCHAR(20) UNIQUE NOT NULL,
  date_of_birth DATE,
  phone         VARCHAR(20)
);

-- 9. loyalty_accounts (one per passenger)
CREATE TABLE loyalty_accounts (
  loyalty_id   SERIAL PRIMARY KEY,
  passenger_id INT UNIQUE NOT NULL REFERENCES passengers(passenger_id) ON DELETE CASCADE,
  points       INT NOT NULL DEFAULT 0,
  tier         VARCHAR(10) NOT NULL DEFAULT 'Silver'
               CHECK (tier IN ('Silver','Gold','Platinum'))
);

-- 10. bookings
CREATE TABLE bookings (
  booking_id   SERIAL PRIMARY KEY,
  user_id      INT NOT NULL REFERENCES users(user_id),
  booking_date TIMESTAMP DEFAULT NOW(),
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  status       VARCHAR(20) NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending','confirmed','cancelled'))
);

-- 11. tickets (heart of the system)
CREATE TABLE tickets (
  ticket_id    SERIAL PRIMARY KEY,
  booking_id   INT NOT NULL REFERENCES bookings(booking_id) ON DELETE CASCADE,
  passenger_id INT NOT NULL REFERENCES passengers(passenger_id),
  flight_id    INT NOT NULL REFERENCES flights(flight_id),
  seat_id      INT NOT NULL REFERENCES seats(seat_id),
  price        NUMERIC(10,2) NOT NULL,
  UNIQUE (flight_id, seat_id)            -- one seat can be sold only once per flight
);

-- 12. payments
CREATE TABLE payments (
  payment_id SERIAL PRIMARY KEY,
  booking_id INT NOT NULL REFERENCES bookings(booking_id) ON DELETE CASCADE,
  amount     NUMERIC(10,2) NOT NULL,
  method     VARCHAR(20) NOT NULL CHECK (method IN ('card','jazzcash','easypaisa','cash')),
  status     VARCHAR(20) NOT NULL DEFAULT 'paid' CHECK (status IN ('paid','refunded','failed')),
  paid_at    TIMESTAMP DEFAULT NOW()
);

-- 13. check_ins (one per ticket)
CREATE TABLE check_ins (
  checkin_id   SERIAL PRIMARY KEY,
  ticket_id    INT UNIQUE NOT NULL REFERENCES tickets(ticket_id) ON DELETE CASCADE,
  checkin_time TIMESTAMP DEFAULT NOW(),
  status       VARCHAR(20) NOT NULL DEFAULT 'checked_in'
);

-- 14. boarding_passes (one per check-in)
CREATE TABLE boarding_passes (
  pass_id       SERIAL PRIMARY KEY,
  checkin_id    INT UNIQUE NOT NULL REFERENCES check_ins(checkin_id) ON DELETE CASCADE,
  gate          VARCHAR(5),
  boarding_time TIMESTAMP,
  qr_code       VARCHAR(100) UNIQUE
);

-- 15. baggage
CREATE TABLE baggage (
  baggage_id SERIAL PRIMARY KEY,
  ticket_id  INT NOT NULL REFERENCES tickets(ticket_id) ON DELETE CASCADE,
  weight_kg  NUMERIC(5,2) NOT NULL CHECK (weight_kg > 0),
  status     VARCHAR(20) NOT NULL DEFAULT 'checked_in'
             CHECK (status IN ('checked_in','loaded','in_transit','arrived','lost'))
);

-- 16. notifications
CREATE TABLE notifications (
  notification_id SERIAL PRIMARY KEY,
  user_id         INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  message         TEXT NOT NULL,
  is_read         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMP DEFAULT NOW()
);
