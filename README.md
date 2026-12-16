# EduConnect AI PWA v0.3 – Supabase authentication preview

This version adds browser-side Supabase email/password sign-up and sign-in for Student and Teacher accounts.

## Included
- Existing mobile-first PWA tutor browsing and demo booking UI.
- Supabase JS v2 browser client loaded from jsDelivr.
- Student/Teacher registration and email/password sign-in.
- Profile lookup from `public.profiles` after sign-in.
- Sign-out.
- `supabase/config.js` contains the project URL and publishable key supplied for this project.
- `supabase/security_hardening.sql` is an additional SQL script to restrict users from changing their own role.

## Important before testing
1. In Supabase, run `supabase/security_hardening.sql` in SQL Editor.
2. Confirm the existing `handle_new_user` trigger is installed and uses the exact enum labels `Student`, `Teacher`, `Admin`.
3. In Authentication settings, configure the Site URL and Redirect URLs to include your Netlify URL: `https://educonnect-ai-pwa.netlify.app/**` (and the exact site URL).
4. Email confirmation may be enabled. If so, new users must click the confirmation email before signing in.
5. Test with your own non-sensitive test email first.

## Deployment from Android
Upload the contents of this folder to the root of your GitHub repository, replacing the old files. Keep `icons/` and `supabase/` folders. Netlify should deploy automatically from the connected GitHub repository.

## Security and scope
- The Supabase publishable key is intended for browser use; it is not a secret. Never add a `service_role` or secret key to this project.
- RLS must be correctly configured on every table. The starter schema policies are not a complete production authorization design.
- Teacher sign-up does not create a verified teacher listing. Admin review and teacher-profile policies still need to be built.
- This version does not yet implement live tutor bookings, payment processing, subscriptions, or an AI service. Existing tutor data and demo bookings remain local/sample features.
- Before real student information or payments are used, complete RLS review, server-side booking/payment validation, privacy review, and end-to-end testing.
