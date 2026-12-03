# Widebed Owner & Tenant Portal: December 2026 redesign

The friendly, simple redesign from the Claude Design preview, built into the real app.
Same Widebed colours. Same sign-in (Firebase for owners, booking no. for tenants), same API answers, same payment and cleaning rules.

## How to try it

1. Copy these files over your project folder (keep your own `.env.local`).
2. `npm install` is not needed for this update: no new packages. The font files are inside the project (`src/assets/fonts`).
3. `npm run dev`, then open `/login` (owners) or `/t/login` (tenants).
4. `npm test` runs the API tests (23 pass, 1 new).

Nothing is deployed. `main` and the live site are unchanged until you merge and deploy.

## What changed for people

| | Before | Now |
|---|---|---|
| Sign in | One page for both | **Owners `/login`**, **tenants `/t/login`**. Old tenant links `/login?tab=tenant&b=DM-015` still work (they forward to `/t/login` with the booking no. filled in). |
| Owner start page | Property and Units | **Home**: what was paid, 4 shortcuts, "Happening now" |
| New owner pages | | **Updates** (the bell), built from payments, repairs and stay requests already loaded |
| Words | Check-ins, Gross rental, Maintenance, In progress | **Bookings**, Rent for this stay, **Repairs**, Being fixed |
| Tenant cleaning | One long form | **One question per screen**: day, time, type, check and send |
| Tenant help | | **Help** page: questions and answers only (no phone numbers) |
| Calendars | Booking calendar started Monday, cleaning calendar started Sunday | Both start on **Monday** |
| Main buttons | White on coral #F26D4D (2.97:1, too faint) | White on deep coral #C2452B (5.02:1, readable). Coral stays for icons and highlights. |

## Layouts

* **Phone (up to 640px):** floating bottom tabs (owner: Home, Units, Bookings, Payments, Repairs; tenant: My stay, Cleaning, Help).
* **Half-screen and tablet (641-1023px):** slim icon side bar with labels, cards in 2-4 columns.
* **Desktop (1024px and up):** side menu with your name; content stops at 1180px so wide screens don't stretch.
* Checked in Chrome at 320, 360, 390, 430, 640, 768, 800, 900, 1024, 1280, 1440 and 1920px: no sideways scrolling, no clipped text, no console errors on any page.

## Round 3 (3 Dec 2026): new photos, readable titles, tenant My account

* **Photos:** the rooftop pool with the KL skyline (`public/img/header.jpg`) is behind the top of every page, owner and tenant, and behind the welcome animation. It is cropped so the KL Tower and the Petronas Twin Towers stay in view. The living room (`public/img/signin-owner.jpg`) is behind the owner sign-in. The old balcony photo (`bg-owner.jpg`) is removed. The tenant sign-in keeps `bg-tenant.jpg`.
* **Titles always readable:** the dark photo now ends right after each page's title (`src/lib/band.js`). Anything below it (building names, cleaning step titles, Help group names) sits on the light background in dark text.
* **Unit page on desktop:** the unit card and its details (facts, building, address, rented as, service fee, yours since) are side by side on top; Bookings, Payments and Repairs are below, full width. Phones unchanged.
* **Tenant My account** (`/t/account`, `src/pages/tenant/Account.vue`): booking no., status, dates, length of stay, unit, address, deposits, sign-in end date, Help and Sign out. Opened from the round letter at the top right. My stay no longer repeats the unit, deposit and Sign out. The stay is loaded once and shared (`src/lib/stay.js`). The API only sends the tenant's first name, so no email or phone is shown.
* **Help:** answers slide open and closed smoothly (no more `<details>`), and the arrow turns.
* **Cleaning:** the Next / Send button sits at the end of the page instead of floating over the calendar.
* No backend changes in round 3.

## Round 2 (3 Dec 2026): fits one screen, phone header, smooth motion

* **Desktop is more compact:** smaller text and spacing, a 232px side menu, and two columns, so Home and a unit page fit one screen (checked on 1366×768 and 1440×900).
* **Sign in on desktop:** two columns, the photo on the left and the form on the right, no scrolling. Same for owner and tenant sign-in, Create account, Check your email and Before you start.
* **Unit page on desktop:** the unit, its facts and its details (incl. the Widebed service fee) stay on the left; Bookings / Payments / Repairs are on the right. Phones keep the 4 tabs (`src/components/UnitAbout.vue`).
* **Photo backgrounds are dark now:** the half-transparent photo uses a black overlay with white text on top, on the sign-in pages and at the top of every page.
* **Phone header:** stays on top with the logo (or Back on a unit or repair), the page name, Updates and My account.
* **Overlapping buttons fixed:** the bottom tab bar is now a solid bar fixed to the bottom, and pages leave room for it. Pop-ups (Book my own unit, Sign out, photos, terms) are now drawn on top of the whole page (`<Teleport to="body">`), so they cover the tab bar. On phones their Cancel / Send buttons stay pinned at the bottom of the sheet.
* **Motion:** a welcome animation after signing in (once per visit, tap to skip, `src/components/WelcomeSplash.vue`); pages fade and slide when you move between them; cards rise in one after another; loading shows soft shimmer shapes. All of it switches off when the phone or computer is set to reduce motion.
* No backend, data or logic changes in round 2.

## Property photos (one small backend addition)

Each building can show a photo on My units and the unit page. Without one, a soft "Photo coming soon" panel shows.

* **PMS (to do on your side):** put the photo in Google Drive (the same Drive the portal can already read) and save its file ID on the property document as `properties/{propertyId}.photoFileId` (a text field). Optional: buildings without it keep working.
* **API:** `overview` now also sends `propertyId` and `hasPhoto` for each unit. It never sends the Drive file ID.
* **File route:** `GET /api/file?k=property&id=<propertyId>&f=photo&t=<token>` streams the photo only if the signed-in owner has a unit in that building, and only if the file is an image.
* New test: the overview says `hasPhoto: true` and never contains the file ID.

## Files

New: `src/components/WelcomeSplash.vue`, `src/components/UnitAbout.vue` (round 2), `src/pages/Home.vue`, `src/pages/Updates.vue`, `src/pages/tenant/Login.vue`, `src/pages/tenant/Help.vue`,
`src/components/AuthPage.vue`, `PropertyPhoto.vue`, `RepairTrack.vue`,
`src/lib/icons.js`, `overview.js` (shares the owner's units between pages), `updates.js`, `units.js`, `repairs.js`,
`public/img/bg-owner.jpg`, `bg-tenant.jpg`, `signin-owner.jpg`.

Changed: `src/app.css` (rewritten as one clean stylesheet), `App.vue`, `router.js`, `main.js`, every page in `src/pages`, the components above, `src/lib/format.js` (date helpers added),
`api/_data.js`, `api/portal.js`, `api/file.js` (property photo), `tests/api.test.js`. New font files in `src/assets/fonts` (Plus Jakarta Sans, free SIL Open Font License).

Not changed: Firebase settings, Firestore rules, `api/tenant.js`, `api/_cleaning.js`, `api/register.js`, `api/login-guard.js`, payment and cleaning logic, the PDF statement.

## Still open

* **PMS:** add the photo field (above).
* **Background photos:** `header.jpg` (pool) and `signin-owner.jpg` (living room) are the photos you supplied; `bg-tenant.jpg` is from widebed.com. Swap any file in `public/img` to change it.
* **Firestore rules tests** (`npm run test:rules`) need the Firebase emulator and were not run here. The rules file was not changed.
