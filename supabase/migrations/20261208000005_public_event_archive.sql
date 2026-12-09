-- Allow explicitly completed public events to appear in the public past-events archive.
BEGIN;
DROP POLICY IF EXISTS events_read_published ON public.events;
CREATE POLICY events_read_published ON public.events
  FOR SELECT TO anon, authenticated
  USING (
    (status = 'published' OR (status = 'completed' AND visibility = 'public'))
    AND (visibility = 'public' OR (auth.uid() IS NOT NULL AND public.has_collective_role('member')))
  );
COMMIT;
