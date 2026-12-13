-- Day 4: daily flights for the next 21 days (counted from today).
-- Run this once in pgAdmin Query Tool. You can run it again later to add more future flights.

INSERT INTO flights (flight_no, aircraft_id, origin_id, destination_id, departure_time, arrival_time, base_price)
SELECT r.flight_no, r.aircraft_id, r.origin_id, r.destination_id,
       CURRENT_DATE + g * INTERVAL '1 day' + r.dep,
       CURRENT_DATE + g * INTERVAL '1 day' + r.dep + r.duration,
       r.price
FROM generate_series(1, 21) AS g,
     (VALUES
       -- airports: 1 Lahore, 2 Karachi, 3 Islamabad, 4 Dubai, 5 Doha
       ('SL101', 1, 1, 2, INTERVAL '08:00', INTERVAL '1 hour 45 minutes', 18000),
       ('SL102', 1, 2, 1, INTERVAL '12:00', INTERVAL '1 hour 45 minutes', 18000),
       ('SL110', 1, 2, 3, INTERVAL '18:00', INTERVAL '2 hours',           19500),
       ('SL305', 2, 1, 3, INTERVAL '07:30', INTERVAL '1 hour',            14000),
       ('SL201', 2, 3, 4, INTERVAL '22:00', INTERVAL '3 hours',           65000),
       ('SL202', 2, 4, 3, INTERVAL '09:00', INTERVAL '3 hours',           65000),
       ('SL410', 3, 1, 4, INTERVAL '15:00', INTERVAL '3 hours 20 minutes', 62000),
       ('BH500', 3, 4, 5, INTERVAL '10:00', INTERVAL '1 hour 15 minutes', 40000),
       ('BH501', 3, 5, 4, INTERVAL '13:00', INTERVAL '1 hour 15 minutes', 40000),
       ('BH620', 3, 2, 4, INTERVAL '19:30', INTERVAL '2 hours 10 minutes', 52000)
     ) AS r(flight_no, aircraft_id, origin_id, destination_id, dep, duration, price)
-- skip flights that already exist (so running it twice does not make duplicates)
WHERE NOT EXISTS (
  SELECT 1 FROM flights f
  WHERE f.flight_no = r.flight_no
    AND f.departure_time = CURRENT_DATE + g * INTERVAL '1 day' + r.dep
);
