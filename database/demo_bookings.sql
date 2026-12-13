-- OPTIONAL sample data for the Reports page.
-- Adds about 70 demo bookings (made over the last 30 days) on upcoming flights,
-- under one demo account (demo@skylink.com, password: password123).
-- Run once in pgAdmin Query Tool, AFTER day4_flights.sql. Running it again does nothing.

DO $$
DECLARE
  demo_user INT; f RECORD; s RECORD; b INT; p INT; i INT := 0; d TIMESTAMP; m TEXT;
BEGIN
  INSERT INTO users (name, email, password_hash, role)
  VALUES ('Demo Customers', 'demo@skylink.com', '$2b$10$GXSIZoSOOWu59HVKfLFxkOfZTutvWzGhr6fZQjrqMDW6x7QovvnaW', 'passenger')
  ON CONFLICT (email) DO NOTHING;
  SELECT user_id INTO demo_user FROM users WHERE email = 'demo@skylink.com';

  IF EXISTS (SELECT 1 FROM bookings WHERE user_id = demo_user) THEN
    RAISE NOTICE 'Demo bookings are already there';
    RETURN;
  END IF;

  FOR f IN SELECT * FROM flights WHERE departure_time > NOW() + INTERVAL '3 hours' ORDER BY random() LIMIT 70 LOOP
    i := i + 1;
    d := NOW() - (random() * 29) * INTERVAL '1 day';
    m := (ARRAY['card', 'card', 'card', 'jazzcash', 'easypaisa', 'cash'])[1 + floor(random() * 6)::int];

    INSERT INTO bookings (user_id, booking_date, total_amount, status)
    VALUES (demo_user, d, 0, 'confirmed') RETURNING booking_id INTO b;

    FOR s IN SELECT st.* FROM seats st
             WHERE st.aircraft_id = f.aircraft_id
               AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.flight_id = f.flight_id AND t.seat_id = st.seat_id)
             ORDER BY random() LIMIT 1 + floor(random() * 3)::int LOOP
      INSERT INTO passengers (full_name, passport_no)
      VALUES ('Demo Passenger ' || i || s.seat_no, 'DM' || b || s.seat_no) RETURNING passenger_id INTO p;
      INSERT INTO tickets (booking_id, passenger_id, flight_id, seat_id, price)
      VALUES (b, p, f.flight_id, s.seat_id, ROUND(f.base_price * CASE WHEN s.seat_class = 'business' THEN 1.75 ELSE 1 END));
    END LOOP;

    UPDATE bookings SET total_amount = (SELECT COALESCE(SUM(price), 0) FROM tickets WHERE booking_id = b) WHERE booking_id = b;
    INSERT INTO payments (booking_id, amount, method, status, paid_at)
    SELECT b, total_amount, m, 'paid', d FROM bookings WHERE booking_id = b;
  END LOOP;
  RAISE NOTICE 'Added % demo bookings', i;
END $$;
