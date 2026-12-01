-- Allow public (anon) read access on alumni_attendance for the Entries page.
-- Matches anon_read_students and anon_read_absences in 20260901163042_lock_cutoff_and_public_entries.sql.

GRANT SELECT ON public.alumni_attendance TO anon;

DROP POLICY IF EXISTS "anon_read_alumni_attendance" ON public.alumni_attendance;
CREATE POLICY "anon_read_alumni_attendance"
  ON public.alumni_attendance
  FOR SELECT
  TO anon
  USING (true);
