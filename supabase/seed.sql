-- DEVELOPMENT ONLY: Mon-Sun 09:00-18:00 Asia/Seoul is a placeholder, not DSU policy.
-- No users, passwords, admin membership, bookings or approved domains are seeded.
-- Repeatable: existing inventory/schedules/configuration are never overwritten.
BEGIN;
INSERT INTO public.labs (id, name, location_notes) VALUES
  ('10000000-0000-4000-8000-000000000001', 'Lab A', 'Development inventory; confirm campus location'),
  ('10000000-0000-4000-8000-000000000002', 'Lab B', 'Development inventory; confirm campus location'),
  ('10000000-0000-4000-8000-000000000003', 'Lab C', 'Development inventory; confirm campus location'),
  ('10000000-0000-4000-8000-000000000004', 'Lab D', 'Development inventory; confirm campus location')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.computers (lab_id, pc_number)
SELECT l.id, n FROM public.labs l CROSS JOIN generate_series(1, 4) AS n
WHERE l.name IN ('Lab A', 'Lab B', 'Lab C', 'Lab D')
ON CONFLICT (lab_id, pc_number) DO NOTHING;

INSERT INTO public.lab_schedules (lab_id, day_of_week, open_time, close_time)
SELECT l.id, d, TIME '09:00', TIME '18:00'
FROM public.labs l CROSS JOIN generate_series(0, 6) AS d
WHERE l.name IN ('Lab A', 'Lab B', 'Lab C', 'Lab D')
ON CONFLICT (lab_id, day_of_week) DO NOTHING;
COMMIT;
