// Tutorial guide for the owner and tenant portal (18 Dec 2026, the portal side of the PMS Tutorial Guide).
// All tutorial text is here, so Malay and Chinese can be added later without touching the walkthrough
// (components/tour/TourOverlay.vue). English only for now.
//
// Tutorial: id (the progress key: never rename a live one), side 'tenant' | 'owner', icon, minutes, title, route, steps,
//   demo (optional): the pages show sample data while it runs (data/sample-bills.js), so every step has something to show.
//   after (optional) a selector clicked when the walkthrough ends, to leave the page as it was.
// Step: target (CSS selector, or null for a card in the middle), title, body,
//   scene (optional, demo only): which screen of the sample page to show,
//   route (optional: another page to open first), before (optional: a selector clicked, when it is on screen, to open the
//   view the step is on; only ever a button that changes the view, never one that sends anything),
//   missing (optional: shown in the middle of the screen when the target is not there, e.g. nothing to pay).

import { SAMPLE_RENT_PATH } from './sample-bills.js';
import { SAMPLE_UNIT, SAMPLE_REPAIR } from './sample-owner.js';

export const UI = {
  title: 'Tutorial guide',
  intro: 'Each one opens the real page and shows you where to tap.',
  entry: 'Learn the portal step by step',
  missing: 'This is not on your screen right now. You can carry on with Next.',
  welcomeTitle: 'Take a quick tour?',
  welcome: { tenant: 'About 1 minute. See where to find your passcode, bills and help.', owner: 'About 1 minute. See where to find your units, payments and repairs.' },
  welcomeWhere: { tenant: 'You can find it later in Help.', owner: 'You can find it later in My account.' }
};

const nav = to => `[data-tour-nav="${to}"]`;
const ACCOUNT = '[data-tour="account"]';
const PAY = '[data-tour="pay"]', PAY_BACK = '[data-tour="pay-back"]';
const PAID = '[data-tour="tab-paid"]', OPEN = '[data-tour="tab-open"]';
const REPORT = '[data-tour="report"]';

export const TUTORIALS = [
  // ---------- tenant ----------
  { id: 't-around', side: 'tenant', icon: 'home', minutes: 1, title: 'Find your way around', route: '/t/stay', steps: [
    { target: '.stay-grid .hero', title: 'Your stay', body: 'Your unit, check-in and check-out dates and booking no.', missing: 'Your unit and dates show at the top of My stay.' },
    { target: '.door', title: 'Door passcode', body: 'Tap Show my code to see it. It shows from your check-in day.', missing: 'Your door passcode shows on My stay.' },
    { target: nav('/t/bills'), title: 'Bills', body: 'Your rent and utility bills, and how to pay them.' },
    { target: nav('/t/help'), title: 'Help', body: 'Answers to common questions. This tutorial guide is there too.' },
    { target: ACCOUNT, title: 'My account', body: 'Your booking, unit and deposit details, and sign out.' }
  ] },
  { id: 't-pay', side: 'tenant', icon: 'pay', minutes: 2, title: 'Pay rent and utility bills', route: '/t/bills', after: PAY_BACK, demo: true, steps: [
    { target: '.card.due', before: PAY_BACK, title: 'What you need to pay', body: 'The total of every bill that is not paid yet.', missing: 'When a bill is due, the total shows at the top of Bills with a Pay bills button. A rent bill shows 7 days before it is due.' },
    { target: '.tl .ti', before: PAY_BACK, title: 'Each bill', body: 'Every bill has its own card. Late ones are marked in red. Tap a card for its details.', missing: 'Each bill that is due has its own card here.' },
    { target: PAY, before: PAY_BACK, title: 'Pay your bills', body: 'Tap Pay bills, or Next, to choose what to pay.', missing: 'The Pay bills button shows when something is due.' },
    { target: '[data-tour="pay-list"]', before: PAY, title: 'Tick the bills', body: 'Tick what you are paying. Rent months are paid in order, the earliest first.', missing: 'Here you tick the bills you are paying.' },
    { target: '.m-way', before: PAY, title: 'Choose how to pay', body: 'QR or bank transfer. Tap to change.', missing: 'Here you choose QR or bank transfer.' },
    { target: '.paybox .upload', before: PAY, title: 'Send your receipt', body: 'Pay the exact amount, add the receipt or screenshot, then tap Send receipt. The bill shows Paid once Widebed confirms the money.', missing: 'After paying, you add your receipt here and tap Send receipt.' }
  ] },
  { id: 't-docs', side: 'tenant', icon: 'doc', minutes: 1, title: 'Get your invoice and receipt', route: '/t/bills', after: OPEN, demo: true, steps: [
    { target: '.tl .ti', before: OPEN, title: 'Your rent bill', body: 'Tap a rent bill to open its page.' },
    { target: '[data-tour="invoice"]', route: SAMPLE_RENT_PATH, title: 'Get the invoice', body: 'Tap Invoice to open it, then download it.' },
    { target: PAID, before: OPEN, title: 'Paid bills', body: 'Everything you have paid is under Paid.', missing: 'Once a bill is paid, a Paid tab shows here.' },
    { target: '.ti-rc', before: PAID, title: 'Your receipt', body: 'Tap the receipt number to open it, then download it.', missing: 'Each payment Widebed has confirmed shows a receipt number. Tap it to open the receipt.' }
  ] },
  { id: 't-issue', side: 'tenant', icon: 'wrench', minutes: 1, title: 'Report an issue', route: '/t/issues', steps: [
    { target: REPORT, title: 'Something broken?', body: 'Tap Report an issue to tell Widebed.', missing: 'The Report an issue button is at the top of Issues.' },
    { target: '#isTitle', before: REPORT, title: 'What is the problem', body: 'A short title, then pick where it is and describe what happened.', missing: 'You type the problem here.' },
    { target: '[data-tour="shots"]', before: REPORT, title: 'Add photos', body: 'Up to 5 photos help us understand it. Then tap Send.', missing: 'You can add up to 5 photos, then tap Send.' },
    { target: '.is-tabs', title: 'Follow it', body: 'Open reports are here and finished ones move to Past. While a report is In review you can message Widebed from its card.' }
  ] },
  { id: 't-clean', side: 'tenant', icon: 'broom', minutes: 1, title: 'Ask for a cleaning', route: '/t/cleaning', demo: true, steps: [
    { scene: 'home', target: '.book-btn', title: 'Book a cleaning', body: 'Tap it to ask for a cleaning.' },
    { scene: 'day', target: '.cal-grid', title: 'Pick a day', body: 'Choose a day during your stay. Grey days are full or outside your stay.' },
    { scene: 'time', target: '[data-tour="times"]', title: 'Pick a time', body: 'Morning or afternoon.' },
    { scene: 'type', target: '[data-tour="types"]', title: 'Type of cleaning', body: 'Pick one. The price shows on each.' },
    { scene: 'send', target: '.pay-ways', title: 'Check and send', body: 'Choose how you will pay, then send your request. Cash goes to the housekeeper afterwards.' },
    { scene: 'pay', target: '.paybox .upload', title: 'Pay once accepted', body: 'For QR or bank transfer, pay once Widebed accepts, then add your receipt here.' },
    { scene: 'change', target: '.btn.light', title: 'Change day or time', body: 'You can change it up to 24 hours before it starts.' }
  ] },
  { id: 't-checkin', side: 'tenant', icon: 'key', minutes: 1, title: 'How to check in', route: '/t/checkin', demo: true, steps: [
    { target: '.ci-step', title: 'Follow the steps', body: 'Do them in order. Tap a photo or video to see it larger.', missing: 'Your check-in steps show here before your stay.' },
    { target: '.door', route: '/t/stay', title: 'Your passcode', body: 'On your check-in day, tap Show my code on My stay.', missing: 'Your door passcode shows on My stay.' }
  ] },
  // ---------- owner ----------
  { id: 'o-around', side: 'owner', icon: 'home', minutes: 1, title: 'Find your way around', route: '/home', demo: true, steps: [
    { target: '.home-top .hero', title: 'Your latest payment', body: 'What Widebed last paid you, with a link to your statements.' },
    { target: nav('/units'), title: 'My units', body: 'Your units and their details.' },
    { target: nav('/stays'), title: 'Bookings', body: 'Who is coming and when.' },
    { target: nav('/payments'), title: 'Payments', body: 'Money paid to you, statements and pay slips.' },
    { target: nav('/maintenance'), title: 'Repairs', body: 'How each repair is going.' },
    { target: ACCOUNT, title: 'My account', body: 'Your password, the terms, and this tutorial guide.' }
  ] },
  { id: 'o-units', side: 'owner', icon: 'building', minutes: 1, title: 'Your units', route: '/units', demo: true, steps: [
    { target: '.glass-head', title: 'By building', body: 'Your units are grouped by building.', missing: 'Your units show here once they are linked to your account.' },
    { target: '.grid-cards > a', title: 'One unit', body: 'Whether a guest is staying, the service fee and the next date. Tap the card for its bookings, payments and repairs.', missing: 'Each unit has its own card here.' },
    { target: '.seg', route: `/units/${SAMPLE_UNIT}`, title: 'Inside a unit', body: 'Its details, bookings, payments and repairs, each on its own tab.' }
  ] },
  { id: 'o-stays', side: 'owner', icon: 'cal', minutes: 1, title: 'Bookings in your units', route: '/stays', demo: true, steps: [
    { target: '.toolbar .pills', title: 'Coming up and past', body: 'Switch between bookings to come and past stays.' },
    { target: '.grid-cards > .card', title: 'Each stay', body: 'The check-in and check-out dates, nights and rent. Guest names are kept private.', missing: 'Each booking shows here with its dates and rent.' },
    { target: '.tb-book', title: 'Stay in your own unit', body: 'Tap Book my own unit to ask for dates. Widebed confirms the request.' }
  ] },
  { id: 'o-pay', side: 'owner', icon: 'pay', minutes: 1, title: 'Payments and statements', route: '/payments', demo: true, steps: [
    { target: '.hero', title: 'This year', body: 'What has been paid to you so far this year.', missing: 'A month shows here once Widebed has paid it.' },
    { target: '.pay-row', title: 'Each payment', body: 'The unit, amount, date paid and bank reference.', missing: 'Each payment shows here once it is paid.' },
    { target: '.pay-row .btn-row', title: 'Statement and pay slip', body: 'Open the monthly statement or the bank pay slip.', missing: 'Every payment has a Statement and a Pay slip button.' }
  ] },
  { id: 'o-repairs', side: 'owner', icon: 'wrench', minutes: 1, title: 'Repairs', route: '/maintenance', demo: true, steps: [
    { target: '.toolbar .pills', title: 'Filter', body: 'Show all, open or finished repairs.', missing: 'Repairs in your units show here with their status.' },
    { target: '.grid-cards > *', title: 'One repair', body: 'Its progress and photos. Tap it for more.', missing: 'Each repair has its own card with progress and photos.' },
    { target: '.page .pop > .card', route: `/maintenance/${SAMPLE_REPAIR}`, title: 'Inside a repair', body: 'Where it is now, with its photos and videos below.' }
  ] },
  { id: 'o-account', side: 'owner', icon: 'user', minutes: 1, title: 'Your account', route: '/profile', steps: [
    { target: '.acct-card', title: 'Your details', body: 'Your name and email. Contact Widebed to change them.' },
    { target: '.acct-page form', title: 'Change password', body: 'Type your current password, then the new one twice.' },
    { target: '[data-tour="signout"]', title: 'Sign out', body: 'Sign out here, especially on a shared device.' }
  ] }
];
