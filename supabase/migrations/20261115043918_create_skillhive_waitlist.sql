/*
# Restrict SkillHive waitlist permissions

1. Modified Tables
- `waitlist_signups`: remove browser access to SELECT, UPDATE, and DELETE.
- `waitlist_signups`: keep INSERT available for the public early-access form.

2. Security
- Anonymous and signed-in visitors can submit a signup only.
- The browser cannot read, modify, or delete stored email addresses.
- Row Level Security remains enabled with the existing insert policy.

3. Important notes
- This is intentionally insert-only because waitlist emails are private contact data.
- Admin review and export should use a protected server-side workflow in a future phase.
*/

REVOKE ALL ON TABLE public.waitlist_signups FROM anon, authenticated;
GRANT INSERT ON TABLE public.waitlist_signups TO anon, authenticated;
