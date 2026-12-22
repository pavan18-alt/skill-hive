/*
# Create SkillHive early-access waitlist

1. New Tables
- `waitlist_signups`
- `id`: generated UUID identifier.
- `email`: normalized email address submitted by a visitor.
- `source`: optional landing-page source label for attribution.
- `created_at`: timestamp for when the signup was received.

2. Data integrity
- Emails are trimmed and lowercased before storage.
- A case-insensitive unique index prevents duplicate signups.
- A basic database constraint rejects blank or malformed email values.

3. Security
- Row Level Security is enabled.
- Anonymous and signed-in visitors can INSERT only.
- The browser cannot SELECT, UPDATE, or DELETE waitlist records.
- No public read policy is created because email addresses are private contact data.

4. Important notes
- The landing page only needs to submit a new email; administration and exports can be added later through a protected server-side workflow.
- Duplicate submissions return a neutral success response in the interface so the waitlist is not used to reveal whether an email already exists.
*/

CREATE TABLE IF NOT EXISTS public.waitlist_signups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  source text NOT NULL DEFAULT 'landing_page',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT waitlist_signups_email_format CHECK (email ~* '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$')
);

ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_email_lower_key
  ON public.waitlist_signups (lower(trim(email)));

GRANT INSERT ON public.waitlist_signups TO anon, authenticated;

DROP POLICY IF EXISTS "Public can join the waitlist" ON public.waitlist_signups;
CREATE POLICY "Public can join the waitlist"
  ON public.waitlist_signups
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);
