-- SkyLink sample data. Run AFTER schema.sql.
-- Every sample user's password is: password123

INSERT INTO users (name, email, password_hash, role, phone) VALUES
('Admin', 'admin@skylink.com', '$2b$10$GXSIZoSOOWu59HVKfLFxkOfZTutvWzGhr6fZQjrqMDW6x7QovvnaW', 'admin', '03001234567'),
('Ali Raza', 'airline@skylink.com', '$2b$10$GXSIZoSOOWu59HVKfLFxkOfZTutvWzGhr6fZQjrqMDW6x7QovvnaW', 'airline_staff', '03011234567'),
('Sana Khan', 'airport@skylink.com', '$2b$10$GXSIZoSOOWu59HVKfLFxkOfZTutvWzGhr6fZQjrqMDW6x7QovvnaW', 'airport_staff', '03021234567'),
('Usman Tariq', 'passenger@skylink.com', '$2b$10$GXSIZoSOOWu59HVKfLFxkOfZTutvWzGhr6fZQjrqMDW6x7QovvnaW', 'passenger', '03031234567');

INSERT INTO airlines (name, iata_code, country) VALUES
('SkyLink Air', 'SL', 'Pakistan'),
('Blue Horizon', 'BH', 'UAE');

INSERT INTO airports (name, city, country, iata_code) VALUES
('Allama Iqbal International', 'Lahore', 'Pakistan', 'LHE'),
('Jinnah International', 'Karachi', 'Pakistan', 'KHI'),
('Islamabad International', 'Islamabad', 'Pakistan', 'ISB'),
('Dubai International', 'Dubai', 'UAE', 'DXB'),
('Hamad International', 'Doha', 'Qatar', 'DOH');

INSERT INTO aircraft (airline_id, model, registration_no, capacity) VALUES
(1, 'Airbus A320', 'AP-SLA', 24),
(1, 'Boeing 737', 'AP-SLB', 24),
(2, 'Airbus A321', 'A6-BHA', 24);

-- 24 seats per aircraft: rows 1-2 business (A-D), rows 3-6 economy (A-D)
INSERT INTO seats (aircraft_id, seat_no, seat_class)
SELECT a.aircraft_id, r || l, CASE WHEN r <= 2 THEN 'business' ELSE 'economy' END
FROM aircraft a, generate_series(1, 6) r, unnest(ARRAY['A','B','C','D']) l;

INSERT INTO maintenance_records (aircraft_id, service_date, description, next_service_date) VALUES
(1, '2026-10-01', 'Engine check and oil change', '2027-01-01'),
(2, '2026-09-15', 'Landing gear inspection', '2026-12-15'),
(3, '2026-11-01', 'Cabin and seat inspection', '2027-02-01');

INSERT INTO flights (flight_no, aircraft_id, origin_id, destination_id, departure_time, arrival_time, base_price, status) VALUES
('SL101', 1, 1, 2, '2026-12-05 08:00', '2026-12-05 09:45', 18000, 'scheduled'),
('SL102', 1, 2, 1, '2026-12-05 12:00', '2026-12-05 13:45', 18000, 'scheduled'),
('SL201', 2, 3, 4, '2026-12-06 22:00', '2026-12-07 01:00', 65000, 'scheduled'),
('SL305', 2, 1, 3, '2026-12-07 07:30', '2026-12-07 08:30', 14000, 'delayed'),
('BH500', 3, 4, 5, '2026-12-08 10:00', '2026-12-08 11:15', 40000, 'scheduled');

INSERT INTO passengers (full_name, passport_no, date_of_birth, phone) VALUES
('Usman Tariq', 'AB1234567', '2000-05-14', '03031234567'),
('Ayesha Usman', 'AB7654321', '2002-08-20', '03031234568');

INSERT INTO loyalty_accounts (passenger_id, points, tier) VALUES
(1, 1200, 'Gold'),
(2, 300, 'Silver');

INSERT INTO bookings (user_id, total_amount, status) VALUES (4, 36000, 'confirmed');

INSERT INTO tickets (booking_id, passenger_id, flight_id, seat_id, price) VALUES
(1, 1, 1, (SELECT seat_id FROM seats WHERE aircraft_id = 1 AND seat_no = '3A'), 18000),
(1, 2, 1, (SELECT seat_id FROM seats WHERE aircraft_id = 1 AND seat_no = '3B'), 18000);

INSERT INTO payments (booking_id, amount, method, status) VALUES (1, 36000, 'card', 'paid');

INSERT INTO check_ins (ticket_id) VALUES (1);
INSERT INTO boarding_passes (checkin_id, gate, boarding_time, qr_code) VALUES
(1, 'A4', '2026-12-05 07:30', 'SL101-3A-0001');

INSERT INTO baggage (ticket_id, weight_kg, status) VALUES (1, 20, 'checked_in');

INSERT INTO notifications (user_id, message) VALUES
(4, 'Your booking #1 for flight SL101 is confirmed.'),
(4, 'Check-in is open for flight SL101.');

-- Next, run day4_flights.sql to add flights for the coming 21 days.
