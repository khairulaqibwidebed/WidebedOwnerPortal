# Widebed Owner Portal: setup (26 Nov 2026)

A separate website for property owners. Own Firebase project, own GitHub repo, own Vercel project.
It reads the PMS only through its server functions (`api/`), with a service account key kept in Vercel.

## What the owner can do
- Register (only if their email is an owner or co-owner email in the PMS), verify the email, sign in, forgot password.
- Property and Units (read only), Check-ins and check-outs (dates, nights and gross rental, no guest names), Payments (only PAID months: Owner Statement PDF, pay slip), Maintenance (status only, photos and videos), Profile (name, email, change password).
- Installable on a phone (PWA).

## How it stays safe
- The browser never talks to the PMS. `/api/portal` checks the owner's portal login, requires a VERIFIED email, finds the PMS owner by that email (re-checked every time), and returns only that owner's units.
- The portal's own Firestore refuses every browser request (`firestore.rules`). Only the server writes `ownerLinks/{uid}`.
- No guest names, no booking amounts, no costs, no bank details leave the server. Tickets marked "Hide from owner" in the PMS never reach the portal.
- A switched-off owner, or an owner whose contact email changes, loses access within a minute.

## Steps for Khairul (one thing at a time)

### 1. New Firebase project
console.firebase.google.com > Add project (for example `widebed-owner-portal`, free Spark plan).
- Build > Authentication > Get started > Sign-in method > Email/Password > Enable.
- Build > Firestore Database > Create database (production mode, asia-southeast1).
- Build > Firestore > Rules: paste the contents of `firestore.rules`, Publish.
- Project settings > General > Your apps > Web app (`</>`) > register app. Copy the config values (apiKey, authDomain, projectId, appId).
- Authentication > Settings > Authorized domains: add the Vercel domain of the portal once you have it.
- Authentication > Templates: change the "Email address verification" and "Password reset" sender name to Widebed (optional).

### 2. Service account keys (never paste them in chat or git)
- Portal project: Project settings > Service accounts > Generate new private key. This is `PORTAL_ADMIN_JSON`.
- PMS project (widebed-pmsdashboard): same page > Generate new private key. This is `PMS_ADMIN_JSON`. (The PMS Vercel project already has one as `FIREBASE_ADMIN_JSON`; you can paste that same key.)
  The portal only reads from the PMS. If you want to be extra careful, make a separate service account in Google Cloud IAM with the role "Cloud Datastore Viewer" and use its key.

### 3. GitHub and Vercel
- New GitHub repo (for example `widebed-owner-portal`), push this folder.
- Vercel > Add New Project > import that repo. Framework: Vite.
- Environment variables (Production AND Preview):
  - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` (from step 1)
  - `PORTAL_FIREBASE_API_KEY` (same value as `VITE_FIREBASE_API_KEY`)
  - `PORTAL_ADMIN_JSON`, `PMS_ADMIN_JSON` (step 2, paste the whole JSON)
  - Drive (same values the PMS Vercel project uses): `DRIVE_SCRIPT_URL` and `DRIVE_SCRIPT_KEY`, or `GOOGLE_SERVICE_ACCOUNT_JSON` and `DRIVE_ROOT_FOLDER_ID`
- Deploy, then add the Vercel domain to Firebase Authorized domains (step 1).

### 4. In the PMS
- Owners need their email saved on Portfolio > Owners (contact details). A co-owner's email is saved the same way and gets their own login to the same data.
- Older owners with no saved email: a Director runs Owners > "Set up contact details" first.
- Maintenance tickets: tick "Hide from owner" on a ticket to keep it out of the portal (see HANDOFF note; needs PMS rules draft).

## Local test (optional)
```
npm install
npm run dev
```
Put the `VITE_FIREBASE_*` values in `.env.local` (never committed). The `api/` functions only run on Vercel (or `vercel dev`).

## Tests
```
npm test
```
`tests/api.test.js` checks with pretend data that an owner only sees their own units, stays, paid statements and visible tickets.
`tests/rules.test.js` needs the Firestore emulator (firebase-tools): `firebase emulators:exec --only firestore --project demo-owner-portal "npm run test:rules"`.

## Limits to know
- Reads from the PMS count against the PMS Firestore free limit (50,000 reads a day). Each owner data is kept 30 seconds on the server, so a page open costs a few dozen reads at most.
- Stays show the last 14 months and the next 3 months.
- Fixed rent units: their payment row shows, but there is no statement PDF (Finance's fixed rent summary is per property).
- Videos are streamed through the server. Very large videos depend on Vercel's streaming limits and need a real test.
- Units an owner sold earlier are not listed (only units they own now).

## Tenant portal (Stage 1, 2 Dec 2026)
The site is now called PMS-Assist. The login page has two tabs: Owner (email and password, unchanged) and Tenant
(booking no. and password). Tenants have no Firebase account. Everything is in `api/tenant.js`; tenant pages are under `/t/...`.

### What a tenant sees (Stage 1)
- My stay (`/t/stay`): unit, property and address, check-in and check-out, nights, deposit, and the main door passcode
  (only from check-in day to check-out day). Cleaning, Bills and Report a problem come in later stages.
- Sign-in opens 1 day before check-in and closes N days after check-out (Booking settings > Tenant portal in the PMS, 30 to start).
  A cancelled booking, a reset password or the end of that window signs them out on the next page open.
- 5 wrong tries for one booking no. (or 20 from one internet address) in 15 minutes locks sign-in for 15 minutes.

### Where things are kept (portal Firestore; its rules already refuse every browser request, no rules change)
- `tenantPasswords/{PMS booking id}`: the password as a scrypt hash, a version number, when and by whom it was made. Never the password.
- `tenantSettings/main`: daysAfter. `loginGuard/t_...`: wrong-try counts.

### New Vercel variables (Owner Portal project, Production AND Preview), then redeploy
- `PMS_FIREBASE_API_KEY`: the PMS project's Web API key (same value as the PMS site's `VITE_FIREBASE_API_KEY`; public, not a secret).
- `TENANT_SESSION_SECRET`: any random text, 32+ characters. Changing it signs every tenant out.
- `TENANT_AUTOMATION_KEY`: any random text, 32+ characters. Give it only to the check-in email system.
- Optional `TENANT_STAFF_ORIGINS`: the PMS address if it is NOT widebed-pms.vercel.app or one of its Vercel previews
  (for example a Hostinger domain), comma separated, like `https://pms.example.com`.
- Optional `TENANT_PORTAL_URL`: the address put in login links (default: the address the request came to).
For `npm run dev`, the same names go in `.env.local`.

### PMS side (Build/app)
- Add `VITE_TENANT_PORTAL_URL=https://<this portal's address>` to the PMS `.env.local` and the PMS Vercel project, then redeploy the PMS.
- Portfolio > Bookings > open a booking > Tenant portal tab: login id, whether a password was sent, the sign-in dates, and
  Reset password (Directors; Branch Directors and Operations for their own properties). The new password shows once,
  with Copy message and WhatsApp.
- Booking settings > Tenant portal: days after check-out. Directors, or staff given "Tenant portal settings" on Staff accounts.

### For the check-in email system
```
POST https://<portal address>/api/tenant
Content-Type: application/json
X-Automation-Key: <TENANT_AUTOMATION_KEY>

{ "action": "issue", "bookingNo": "DM-015" }
```
Answers:
- `200 { bookingNo, password, link, loginFrom, loginUntil }`: put the link, booking no. and password in the email.
  `link` opens the Tenant tab with the booking no. filled in. Dates are YYYY-MM-DD (Malaysia).
- `409 { code: "already_issued" }`: a password was already made (by an earlier run or by staff). Send the email without a
  password, or skip it; staff send a new one with Reset password if needed. Calling again never changes the password.
- `404 { code: "not_found" }`: no live booking with that no. (cancelled, or not in Portfolio > Bookings).
- `409` without a code: two live bookings share that booking no.; staff must fix it in the PMS.
- `401`: wrong automation key.
Call it about 1 day before check-in (the day sign-in opens). The password is never stored anywhere readable, so keep it only
long enough to send the email.

## Tenant portal Stage 2: Cleaning (2 Dec 2026)
The old cleaning links (`/clean/<token>`, Housekeeping > Tenant links, PMS `api/cleaning.js`) are gone. Old requests stay.
Every confirmed booking (not Awaiting payment) gets a Cleaning tab on the portal.

### How it works
- Days: check-in day to check-out day, inside Housekeeping > Settings (open weekdays, days of notice, how far ahead).
- The tenant picks a day, a session (AM/PM...), the type, and Cash or QR (QR only if the branch has a QR on
  Settings > Branch Management > Payment). One open request at a time.
- Operations accept by assigning a housekeeper (Cleaning Requests). Only then a QR tenant sees the QR and uploads the
  screenshot; it goes to Offline Payments as Pending (kind 'cleaning') and Finance is told.
- Change day or time: up to 24 hours before the session starts. Any change puts it back to Waiting and removes the housekeeper.
- Cancel: only if not paid. Paid by QR: change only, no cancel, no refund. Paid and rejected: the tenant picks another day.
- Sessions per property (Housekeeping > Settings > Cleanings per session): Hard = a fixed number per session; Soft = housekeepers
  on the duty calendar for that session plus or minus a number (nobody planned = no booking). Not set = Hard 2.
  One day differently: Housekeeping > Today > open a property. Waiting and accepted requests both count.
  Staff can still add or move a request into a full session after a warning.

### Data
- PMS `hkCapacity/{propertyId}` { mode, hard, offset, days { date: { mode, hard, offset } } }: new rules, Draft 1.36.
- PMS `tenantCleaning/{bookingId}` { lastRequestId, bookingNo }: written by this portal's server only (no rules needed).
- Requests are normal `cleaningRequests` with `source: 'portal'`, `linkId: 'bk_<bookingId>'`.

### Needed before it works online
- Publish PMS rules Draft 1.36 (firebase/firestore.rules).
- QR screenshots need Drive upload: set `DRIVE_SCRIPT_URL` and `DRIVE_SCRIPT_KEY` on the Owner Portal (same values as the PMS).
  `GOOGLE_SERVICE_ACCOUNT_JSON` alone is read-only here, so uploads would fail.
