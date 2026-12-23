# PMS-Assist (Widebed Owner and Tenant Portal): setup (26 Nov 2026, updated 4 Dec 2026 for the redesign)

A separate website for property owners and tenants. Own Firebase project, own GitHub repo, own Vercel project.
It reads the PMS only through its server functions (`api/`), with a service account key kept in Vercel.
What the December 2026 redesign changed, round by round: `REDESIGN-NOTES.md`.

## Pages
Owners sign in at **`/login`**, tenants at **`/t/login`** (separate pages). Old tenant links `/login?tab=tenant&b=DM-015`
still work: they forward to `/t/login` with the booking no. filled in.

Both use one layout: bottom tabs on phones (up to 640px), a slim icon bar on half-screen and tablet windows (641-1023px),
and a side menu on desktops (1024px and up, content no wider than 1180px). A welcome animation plays once per visit after signing in.

## What the owner can do
- Register (only if their email is an owner or co-owner email in the PMS), verify the email, agree to the Terms, sign in, forgot password.
- **Home** (`/home`): what was last paid, 4 shortcuts (My units, Bookings, Payments, Repairs) and "Happening now" (guests staying, the next arrival, repairs, stay requests).
- **Updates** (`/updates`, the bell): built from the payments, repairs and stay requests already loaded.
- **My units** (`/units`, read only): each unit with its building photo (or "Photo coming soon"). A unit page shows its facts, building, address, arrangement, service fee and owner-since date, plus its Bookings, Payments and Repairs.
- **Bookings** (`/stays`): Coming up / Past, dates, nights and the rent for each stay (no guest names), filter by unit. **Book my own unit** asks Widebed to book the owner's own unit (staff confirm or decline in the PMS).
- **Payments** (`/payments`): only PAID months, with the Owner Statement PDF and pay slip.
- **Repairs** (`/maintenance`): status only (New, Being fixed, Completed), with photos and videos.
- **My account** (`/profile`): name, email, change password, sign out.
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
- The password email (api/register.js) is sent by the company Apps Script (`DRIVE_SCRIPT_URL` / `_KEY`): its deployed code needs the `portalMail` action from the PMS `apps-script-uploads/Code.gs`. Deploy that BEFORE the portal, or sign-up and "Forgot password" stop working. Optional variable `PORTAL_SITE_URL` sets the address in the link.
- Authentication > Settings > User actions: untick "Enable create (sign-up)". The portal makes accounts on the server (api/register.js), so nobody may make one from a browser. Do this only after every site that uses this project has the new sign-up.
- Authentication > Settings > Password policy: 8 or more characters with upper case, lower case, number and symbol, so the password link page asks for the same as the portal. Leave "force upgrade on sign-in" off.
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
  - Accounting's Drive (14 Dec 2026; tenant receipts and owners' pay slips): `DRIVE_FINANCE_SCRIPT_URL` and `DRIVE_FINANCE_SCRIPT_KEY`, same values as the PMS. Set both projects together; steps in the PMS `apps-script-uploads/SETUP.md`
- Deploy, then add the Vercel domain to Firebase Authorized domains (step 1).

### 4. In the PMS
- Owners need their email saved on Portfolio > Owners (contact details). A co-owner's email is saved the same way and gets their own login to the same data.
- Older owners with no saved email: a Director runs Owners > "Set up contact details" first.
- Maintenance tickets: tick "Hide from owner" on a ticket to keep it out of the portal (see HANDOFF note; needs PMS rules draft).
- Building photos (optional, still to do): put the photo in Google Drive (the Drive the portal can read) and save its file ID on the
  property as `properties/{propertyId}.photoFileId` (text). The portal never sends the file ID to the browser; it streams the photo
  through `/api/file?k=property` only to owners with a unit in that building. Buildings without it show "Photo coming soon".

## Local test (optional)
```
npm install
npm run dev
```
Then open `/login` (owners) or `/t/login` (tenants).
Put the `VITE_FIREBASE_*` values in `.env.local` (never committed). The `api/` functions only run on Vercel (or `vercel dev`).

## Tests
```
npm test
```
`tests/api.test.js` checks with pretend data that an owner only sees their own units, stays, paid statements and visible tickets.
`tests/rules.test.js` needs the Firestore emulator (firebase-tools): `firebase emulators:exec --only firestore --project demo-owner-portal "npm run test:rules"`.

## Limits to know
- Reads from the PMS count against the PMS Firestore free limit (50,000 reads a day). Each owner data is kept 30 seconds on the server, so a page open costs a few dozen reads at most.
  The browser also keeps the owner's lists (overview, bookings, payments, repairs, booking requests) for 60 seconds per tab
  (`src/lib/api.js`) and loads them in the background right after sign-in; asking for or cancelling a booking, accepting the terms and signing out clear them.
- Pages can be slow because the API runs in Washington (USA) by default while the database is in Asia. Not done yet, needs your OK:
  `"regions": ["sin1"]` in `vercel.json` (check the Firestore location first). See `REDESIGN-NOTES.md`, "Why pages load slowly".
- Stays show the last 14 months and the next 3 months.
- Fixed rent units: their payment row shows, but there is no statement PDF (Finance's fixed rent summary is per property).
- Videos are streamed through the server. Very large videos depend on Vercel's streaming limits and need a real test.
- Units an owner sold earlier are not listed (only units they own now).

## Tenant portal (Stage 1, 2 Dec 2026)
The site is now called PMS-Assist. Tenants sign in on their own page, `/t/login` (booking no. and password); owners keep
`/login`. Tenants have no Firebase account. Everything is in `api/tenant.js`; tenant pages are under `/t/...`.

### What a tenant sees
- **My stay** (`/t/stay`): check-in and check-out, nights, and the main door passcode (only from check-in day to check-out day).
- **Cleaning** (`/t/cleaning`, Stage 2 below): one question per screen (day, time, type, check and send).
- **Help** (`/t/help`): questions and answers only (no phone numbers).
- **My account** (`/t/account`, the round letter at the top right): booking no., status, dates, length of stay, unit, address,
  deposits, the date sign-in ends, Help and Sign out. Only the tenant's first name is sent, so no email or phone is shown.
- Bills and Report a problem come in later stages.
- Sign-in opens M days before check-in (7 to start, same PMS setting) and closes N days after check-out (Booking settings > Tenant portal in the PMS, 30 to start).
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
- Optional `TENANT_PASSWORD_WEBHOOK_URL`: a Widebed Automation webhook URL. When set, a staff Make/Reset password
  (only that — the check-in email's own `issue` call already knows) best-effort notifies it so an automation workflow
  can email the tenant their login right away. See "Notifying an automation on staff Make/Reset" below.
- `TENANT_PASSWORD_WEBHOOK_SECRET`: needed only if that webhook step has "Requires a signature" on. Its signing secret
  (`whsec_...`, available from the webhook step's details any time you need it again). Without it, every call is
  rejected 401 and nothing shows on the workflow's Executions page — it looks like nothing happened, with no error on
  the PMS side either.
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
  `link` (`/login?tab=tenant&b=...`) opens the tenant sign-in page (`/t/login`) with the booking no. filled in. Dates are YYYY-MM-DD (Malaysia).
- `409 { code: "already_issued" }`: a password was already made (by an earlier run or by staff). Send the email without a
  password, or skip it; staff send a new one with Reset password if needed. Calling again never changes the password.
- `404 { code: "not_found" }`: no live booking with that no. (cancelled, or not in Portfolio > Bookings).
- `409` without a code: two live bookings share that booking no.; staff must fix it in the PMS.
- `401`: wrong automation key.
Call it any time from the day sign-in opens. The password is never stored anywhere readable, so keep it only
long enough to send the email.

### Notifying an automation on staff Make/Reset
Set `TENANT_PASSWORD_WEBHOOK_URL` to a Widebed Automation Webhook Trigger's URL and a staff "Make password" / "Reset
password" click (Portfolio > Bookings > Tenant portal tab) POSTs there after the password is made:
```
{ "bookingNo": "DM-015", "tenantName": "...", "tenantEmail": "...", "password": "...", "link": "...", "loginFrom": "...", "loginUntil": "..." }
```
`tenantName`/`tenantEmail` come from `tenants/{id}/private/contact` (or `offlineBookings/{id}/private/contact` for a
booking with no linked tenant); nothing is sent if there is no email on file. This call is best-effort and never blocks
or fails the staff action — if the automation is slow, down, or the URL is unset, Make/Reset still works exactly as
before. It never fires for the check-in email's own `issue` call, which already has everything it needs to email the
tenant itself.

If the webhook step has "Requires a signature" on (it does by default), also set `TENANT_PASSWORD_WEBHOOK_SECRET` to
its signing secret, or the automation rejects every call with 401 and logs no run at all — nothing shows on the
Executions page, and nothing shows as an error here either, since the call is best-effort. The server signs the exact
JSON body with HMAC-SHA256 and sends it as `x-widebed-signature`, matching what the webhook step checks.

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
- Review (8 Dec 2026): once a cleaning is Done, the tenant rates it once on the portal: 1 to 5 stars, a comment (optional)
  and up to 5 photos (optional). Final once sent. Operations get a notification ("Low rating" for 1 or 2 stars). The card
  stays on the last cleaning until the tenant asks for another. Photos: Drive / Cleaning Reviews / <month> / "Cleaning review
  <unit> <date> (<last 5 of request id>)". PMS: Housekeeping > Requests shows the stars in the list and the full
  review (comment, photo links) when a request is opened.

### Data
- PMS `hkCapacity/{propertyId}` { mode, hard, offset, days { date: { mode, hard, offset } } }: new rules, Draft 1.36.
- PMS `tenantCleaning/{bookingId}` { lastRequestId, bookingNo }: written by this portal's server only (no rules needed).
- Requests are normal `cleaningRequests` with `source: 'portal'`, `linkId: 'bk_<bookingId>'`.
- Review on the request: `tenantReview` { stars, comment, photos [{ name, url }], driveFolderId, driveFolderUrl } and
  `tenantReviewAt`, written by this portal's server only. No rules change: staff can only update open requests, never done ones.

### Needed before it works online
- Publish PMS rules Draft 1.36 (firebase/firestore.rules).
- QR screenshots need Drive upload: set `DRIVE_SCRIPT_URL` and `DRIVE_SCRIPT_KEY` on the Owner Portal (same values as the PMS).
  `GOOGLE_SERVICE_ACCOUNT_JSON` alone is read-only here, so uploads would fail.

## Tenant portal: Utility bills (7 Dec 2026)
Page `/t/bills` (tab Bills, tile on My stay). Code: `api/_bills.js`, `src/pages/tenant/Bills.vue`.
- Operations save a bill in the PMS (Utility Forms, `utilityBills`). The tenant sees it at once (read live, nothing copied).
- The tenant ticks bills, pays by the branch QR or by bank transfer (no payment gateway) and uploads the receipt
  (Drive: Offline Payments / month / folder, same as Cleaning).
- That makes a PMS `offlinePayments` record, status Pending, `source: 'tenantPortal'`, `tenantBills [{ billId, amount }]`, an
  empty Utilities part. Finance are notified. The bill stays Unpaid and shows "Being checked"; it can't be paid twice.
- Accounting set the payment to Checked on Offline Payments: the PMS links it to the bills in the same save and they turn Paid
  (or Partly paid). Deleting the payment makes the bills payable again.
- Bank details: PMS Settings > Branch Management > a branch > Payment (new Bank and Account no. boxes, PMS rules Draft 1.39).
  No QR and no account no. = the tenant is told to contact Widebed.
- Bill page `/t/bills/<id>` (`src/pages/tenant/BillPage.vue`): charges, payments and the files Operations attached to the bill
  (its Drive folder). Files open in the in-page viewer through signed 2-hour links (`/api/file?k=bill`, checked against the
  bill's folder). Pictures are sent as Drive's resized WebP copy; Download gives the original.
