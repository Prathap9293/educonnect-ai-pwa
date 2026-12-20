# AcharyaVana AI — Mobile-first PWA starter (v0.2)

Premium modern visual style: navy blue + white.

## Included

- Responsive mobile-first student web app
- Tutor search and subject filters
- Demo booking flow with date and time selection
- Local booking history (saved in this browser/device)
- AI study assistant placeholder
- Preview membership plan selector
- PWA manifest, install prompt and service worker
- Starter Supabase PostgreSQL schema

## Run / preview

This is a static web app. It can be hosted on a static hosting service. A service worker and installable PWA require HTTPS (or localhost).

For a quick preview, open `index.html` in a browser. Some PWA features will not work from a `file://` URL. Deploy the folder to a static host to test installation/offline behavior.

## Mobile-only publishing workflow

1. Create a GitHub account or sign in using your phone browser.
2. Create a new repository named `educonnect-ai-pwa`.
3. Upload the contents of this project folder to the repository (not just the ZIP).
4. Create a free project on a static hosting provider such as Netlify or Cloudflare Pages.
5. Connect the GitHub repository and deploy the site.
6. Open the HTTPS website in Chrome on Android. Use the browser menu and choose **Add to Home screen** or **Install app** when offered.

Provider dashboards and free-plan limits can change; check their current terms before publishing.

## Current demo limitations

This version is a front-end prototype:
- Tutor data is sample data embedded in `app.js`.
- Booking records are stored only in local browser storage on the current device.
- There is no real student sign-in, teacher notification, payment, subscription billing, video call, or AI model connection.
- The AI screen intentionally explains that the backend is not connected.
- Proposed plan prices are examples, not active offers.

Do not collect real student data or accept money until authentication, database access controls, server-side booking validation, payment verification, privacy disclosures and security testing are complete.

## Supabase setup (next milestone)

1. Create a Supabase project.
2. Open SQL Editor.
3. Review and run `supabase/schema.sql`.
4. Build signup/login and profile creation using Supabase Auth.
5. Add server-side booking creation that atomically checks and reserves availability.
6. Add a secure server-side AI endpoint. Never place a private OpenAI API key in browser code.
7. Integrate a payment provider with server-side order creation and verified webhooks.

## Recommended next build

Version 0.3: Supabase authentication, student profile creation, live verified-teacher directory, server-validated booking requests, and teacher-side booking management.


## Teacher profile module (v1)

1. Deploy the updated project files to the same Netlify site.
2. In Supabase SQL Editor, run `teacher_profile_policies.sql` once.
3. Sign in with an account registered as **Teacher**.
4. Open Profile and complete the Teacher profile form.
5. The profile remains pending and is not bookable until an administrator approves it through a trusted admin process.

This update adds teacher profile submission only. It does not implement administrator approval UI, teacher availability, real bookings, payments, or production verification. Do not collect sensitive identity documents in this preview. Review all RLS policies and test with separate student and teacher accounts before real users use the platform.
