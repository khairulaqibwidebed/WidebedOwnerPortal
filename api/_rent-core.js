// Tenant portal: rent months and the booking invoice (15 Dec 2026, Khairul). Pure code, no database.
// KEEP IN STEP with the PMS (Build\app). Copied as they are from:
//   src/lib/booking-invoice.js  INVOICE_DEFAULTS, MON..leaseSpan, legacyCharges..chargeLabel, invoiceOf
//   src/lib/booking-pay.js      the whole file
//   src/lib/rent-term.js        RENT_TERMS, rentTermLabel, termOf
//   src/lib/booking-settings.js feeColOf, feeModeOf
// When one of those changes in the PMS, copy it here again, or the portal shows other figures than the booking's Payments tab.

// ---- src/lib/rent-term.js ----
export const RENT_TERMS = [
  { value: 'Daily', key: 'short', label: 'Daily Lease' },
  { value: 'Monthly', key: 'mid', label: 'Monthly Lease' },
  { value: 'Yearly', key: 'long', label: 'Yearly Lease' }
];
export const rentTermLabel = v => RENT_TERMS.find(x => x.value === v)?.label || v || '';
// Copy of the PMS src/lib/lease-term.js (23 Dec 2026, KEEP IN STEP): a stay that reaches the same date next month is a whole
// month even under 30 nights (31 Jan - 28 Feb, 1 Feb - 1 Mar), so it counts as 30: a Monthly Lease
function oneMonthOn(arrival) {
  const [y, m, d] = String(arrival).slice(0, 10).split('-').map(Number);
  const last = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  const day = d === last(y, m) ? last(y, m + 1) : Math.min(d, last(y, m + 1));
  return new Date(Date.UTC(y, m, day)).toISOString().slice(0, 10);
}
export const leaseNights = (a, d) => {
  const n = a && d ? Math.max(0, Math.round((Date.parse(d) - Date.parse(a)) / 864e5)) : 0;
  return n > 0 && n < 30 && String(d).slice(0, 10) >= oneMonthOn(a) ? 30 : n;
};
export function termOf(b) {
  const t = RENT_TERMS.find(x => x.value === b?.rentType);
  if (t) return t.key;
  const n = b?.arrival && b?.departure ? leaseNights(b.arrival, b.departure) : Number(b?.nights) || 0;
  return n < 30 ? 'short' : n < 365 ? 'mid' : 'long';
}
// ---- src/lib/booking-settings.js ----
const TERM_COL = { short: 'daily', mid: 'monthly', long: 'yearly' };
export const feeColOf = b => TERM_COL[termOf(b)] || 'daily';
export const feeModeOf = (fees, key, col) => (fees || []).find(f => f.id === key)?.mode?.[col] || 'show';

// ---- src/lib/booking-pay.js ----
export const payCounts = p => p?.status === 'Checked';
// 1 Dec 2026: For month may also be a lease month's start date 'YYYY-MM-DD' (lib/booking-invoice.js leaseKey), for the second
// lease month starting in one calendar month; leaseSlot places it, a calendar-month check uses its first 7 characters.
const MONTH_KEY = /^\d{4}-\d{2}(-\d{2})?$/;
export const payMonth = p => (MONTH_KEY.test(p?.forMonth || '') ? p.forMonth : String(p?.date || '').slice(0, 7));

// Carry forward (23 Nov 2026, Khairul): a lease's months in order; once a month's total is reached, what is paid over it goes to
// the next month (and on). Nothing is saved: it is worked out from the Checked payments each time.
// months: [{ m, paid, due }] (paid = that month's own Checked payments, due = rent + that month's charges)
// returns the same rows plus carryIn, carryOut, have (paid + carryIn) and status ('paid' | 'part' | 'unpaid').
// A month with nothing due passes everything on. The last month's carryOut is what was paid over the whole stay.
export function withCarry(months) {
  let carry = 0;
  return months.map(x => {
    const carryIn = carry, have = Math.round((x.paid + carryIn) * 1000) / 1000;
    const out = x.due > 0 ? Math.max(0, have - x.due) : have;
    carry = Math.round(out * 1000) / 1000;
    const status = x.due > 0 ? (have >= x.due - 0.005 ? 'paid' : have > 0 ? 'part' : 'unpaid') : (x.paid > 0 ? 'paid' : 'unpaid');
    return { ...x, carryIn, carryOut: carry, have, status };
  });
}
// Rental / Utilities (23 Nov 2026, Khairul): a payment may pay rent and utility bills in one transfer (parts, lib/utility-bills.js).
// Only its Rental part counts towards the rent; a payment with no parts is all Rental (older payments, no data change).
// Several payment types in one payment (24 Nov 2026, Khairul): a payment may hold several Rental lines, each for its own month.
// The Rental part(s) as [{ m, amount }]; a Rental line with no month, or a payment with no parts, counts in payMonth.
export function rentalParts(p) {
  if (!Array.isArray(p?.parts) || !p.parts.length) return [{ m: payMonth(p), amount: Number(p?.amount) || 0 }];
  return p.parts.filter(x => x.type === 'rental').map(x => ({ m: MONTH_KEY.test(x.forMonth || '') ? x.forMonth : payMonth(p), amount: Number(x.amount) || 0 }));
}
export const rentalOf = p => (Array.isArray(p?.parts) && p.parts.length
  ? Math.round(p.parts.filter(x => x.type === 'rental').reduce((a, x) => a + (Number(x.amount) || 0), 0) * 1000) / 1000
  : Number(p?.amount) || 0);
// 10 Dec 2026 (Khairul): the agent commission the tenant pays is a month charge, so its Charges line counts towards that
// month's total (which includes the charge). Use these wherever "paid" is compared with what is due; the rent itself
// stays rentalParts / rentalOf.
export const isCommissionPart = x => x?.type === 'charges' && /^\s*agent comm?ission\s*$/i.test(x.note || '');   // typed by hand on Offline Payments too
export function duePaidParts(p) {
  const extra = (Array.isArray(p?.parts) ? p.parts : []).filter(isCommissionPart);
  return [...rentalParts(p), ...extra.map(x => ({ m: MONTH_KEY.test(x.forMonth || '') ? x.forMonth : payMonth(p), amount: Number(x.amount) || 0 }))];
}
export const duePaidOf = p => Math.round(duePaidParts(p).reduce((a, x) => a + x.amount, 0) * 1000) / 1000;

// ---- src/lib/booking-invoice.js ----
export const INVOICE_DEFAULTS = {
  header: [
    'PJ Centrestage By Widebed',
    '3A, Jalan 13/2, Seksyen 13, 46200 Petaling Jaya, Selangor, Malaysia',
    'Phone: +60125253141 · Email: booking@widebed.com',   // 20 Nov 2026: new number, and shortstay.com.my added
    'URL: https://klshortstay.com.my · https://shortstay.com.my'
  ].join('\n'),
  terms: [
    'TERMS & CONDITIONS – MONTHLY & DAILY RENTAL',
    'A. INTERPRETATION',
    '1. Guests must provide full names/IDs of all occupants.',
    '2. Smoking, pets, parties, and illegal activities are prohibited. Quiet hours (10 pm-8 am)',
    '3. WIDEBED may enter rooms for inspection/repairs.',
    '4. Subletting or renting to others is not allowed.',
    'B. BOOKINGS & EXTENSIONS',
    '1. No refunds for early termination.',
    '2. Extensions subject to availability and current rates.',
    'C. RENTAL & PAYMENT',
    '1. Rental fees must be paid in advance via bank transfer, cash deposit, or CC (charges apply).',
    '2. A refundable security deposit is required before arrival and may be forfeited if notice is not respected. Monthly stays exclude utilities and amenities.',
    'D. REGISTRATION, INVENTORY',
    '1. Guests must sign the registration/booking confirmation upon arrival.',
    '2. Maximum occupancy as stated in the booking. Only registered guests may stay overnight.',
    'E. CAR PARK',
    '1. Free parking, subject to availability.',
    'F. CHECK-IN / CHECK-OUT',
    '1. Provide arrival details in advance.',
    '2. After-hours arrivals (9 am–6 pm) arranged via self-check-in.',
    '3. Property/utility check done before deposit refund (monthly stay).',
    'G. ROOM CARE & DAMAGES',
    '1. Report faults/damages within 24 hours of check-in.',
    '2. Linens/towels are for in room use only; cooking appliances are allowed for basic cooking.',
    '3. Guests must maintain the room, are liable for damages, and management is not responsible for lost belongings; no hooks/nails without consent.',
    'H. HOUSE RULES',
    '1. Follow building rules: proper trash disposal, no belongings in corridors.',
    '2. Breaches incur a minimum RM200 penalty from the building management.',
    '3. Non-compliance may cancel the contract. Eviction possible for non-payment or damages.'
  ].join('\n'),
  bank: [
    'Account Name: 1 World Short Stay Sdn Bhd',
    'Bank: Malayan Banking Berhad',
    'Account No: 514422433606',
    'Swift Code: MBBEMYKLXXX',
    'Address: Menara Perkeso, Ground Floor, 281 Jalan Ampang, 50538 Kuala Lumpur'
  ].join('\n')
};


const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = iso => (iso ? `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : '');
const num = v => Math.round((+v || 0) * 1000) / 1000;   // 3 decimals in sums; 2 on the page
// 20 Nov 2026 (Khairul): the security deposit and other fees typed on the booking form are saved as charges on the first month
// in the booking's Payments tab (b.monthCharges), so there is one place for them and nothing is counted twice.
export const FEE_LABELS = [['securityDeposit', 'Security deposit'], ['utilityDeposit', 'Utility deposit'], ['internetFee', 'Internet fees'], ['carparkFee', 'Carpark fees'], ['cleaningFee', 'Cleaning fees'],
  ['taFee', 'Tenancy agreement fees'], ['taStampFee', 'Tenancy agreement stamping fees'],
  ['gatewayFee', 'Payment gateway charges'], ['cardFee', 'Credit card charges'], ['othersFee', 'Others']];

// Months from the move-in date: the same day each month (31 Jan -> 28/29 Feb when the month is shorter); the rest is a part month
const iso = d => d.toISOString().slice(0, 10);
function addMonths(a, n) {
  const [y, m, d] = a.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last)); return iso(t);
}
// 24 Nov 2026 (Khairul): a move-in on the last day of a month runs end of month to end of month (30 Nov -> 31 Dec -> 31 Jan -> 28 Feb),
// so 30 Nov - 31 Dec is one month, not one month and a day.
const isMonthEnd = d => { const [y, m, dd] = d.split('-').map(Number); return dd === new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const anniversary = (arrival, n) => {
  if (!isMonthEnd(arrival)) return addMonths(arrival, n);
  const [y, m] = arrival.split('-').map(Number); return iso(new Date(Date.UTC(y, m + n, 0)));
};
// fullLast (20 Nov 2026): an early termination with no notice pays the last part month in full
// monthly (24 Nov 2026, Khairul): a Monthly Lease (30 to 364 nights, not ended early) is charged in whole months only. A stay
// shorter than its first month end (30 Nov - 30 Dec) is still one month. Yearly leases and early terminations keep the last
// part month by days.
// 25 Nov 2026 (Khairul): a Monthly Lease counts 30 nights per month from the check-in; the nights left over are a new month
// charged by nights (rent / 30 x nights). 25 Nov - 23 Feb (90 nights) = 3 months of 30 nights; 25 Nov - 26 Feb (93 nights)
// = 3 months + a 4th of 3 nights. Yearly leases and early terminations keep calendar months (below).
// 25 Nov 2026 (Khairul): extraNight (the booking's "Last night is part of the month" switch): a stay that ends exactly ONE
// night past a whole month or year (15 Dec - 15 Jan, a 31-day month) has that night in its last month at the same rent,
// instead of a 1-night month of its own.
function monthsOf(arrival, departure, rent, fullLast = false, { monthly = false, extraNight = false } = {}) {
  const out = monthsRaw(arrival, departure, rent, fullLast, { monthly });
  const last = out[out.length - 1];
  if (extraNight && out.length > 1 && Math.round((Date.parse(last.to) - Date.parse(last.from)) / 86400000) === 1) { out.pop(); out[out.length - 1].to = last.to; }
  return out;
}
function monthsRaw(arrival, departure, rent, fullLast = false, { monthly = false } = {}) {
  if (!arrival || !departure || departure <= arrival) return [];
  const out = [];
  if (monthly) {
    const plus = (d, n) => iso(new Date(Date.parse(d) + n * 86400000));
    const total = Math.round((Date.parse(departure) - Date.parse(arrival)) / 86400000);
    // A stay under 30 nights that got here covers a whole calendar month: one full month
    if (total < 30) return [{ label: 'Month 1', from: arrival, to: departure, days: 0, rent: num(rent) }];
    for (let i = 0, at = arrival; i * 30 < total && i < 120; i++) {
      const nights = Math.min(30, total - i * 30), to = plus(arrival, i * 30 + nights);
      out.push({ label: `Month ${i + 1}`, from: at, to, days: nights < 30 ? nights : 0, rent: num(nights < 30 ? rent / 30 * nights : rent) });
      at = to;
    }
    return out;
  }
  let from = arrival;
  for (let i = 1; i <= 120; i++) {
    const to = anniversary(arrival, i);
    if (to > departure) break;
    out.push({ label: `Month ${i}`, from, to, days: 0, rent: num(rent) }); from = to;
  }
  if (from < departure) {
    const days = Math.round((Date.parse(departure) - Date.parse(from)) / 86400000);
    out.push({ label: `Month ${out.length + 1}`, from, to: departure, days: fullLast ? 0 : days, rent: num(fullLast ? rent : rent / 30 * days) });
  }
  return out;
}
// 24 Nov 2026 (Khairul): a lease's months, the same for the invoice, the booking's Payments tab, the Bookings list and the
// offline payment form. b = { arrival, departure, earlyTermination }; rent = the monthly rent. [] for a stay under 30 nights.
// Each: { m: 'YYYY-MM' the month starts in (payments' For month and month charges use it), label, from, to, days, rent }.
export function leaseMonths(b, rent) {
  const n = leaseNights(b?.arrival, b?.departure);
  if (n < 30) return [];
  const et = b.earlyTermination && b.earlyTermination.date ? b.earlyTermination : null;
  return monthsOf(b.arrival, b.departure, Number(rent) || 0, et?.type === 'sudden', { monthly: n < 365 && !et, extraNight: !!b.extraNight })
    .map(x => ({ ...x, m: x.from.slice(0, 7), rent: Math.round(x.rent * 100) / 100 }));
}
// Which lease month a calendar month ('YYYY-MM', a payment's For month or a month charge) counts in: the last month that starts
// in it or before it (a month before the stay counts in the first)
// 27 Nov 2026 (Khairul): a Monthly Lease runs in 30-night months, so two can start in one calendar month (1 Dec - 31 Dec, then
// 31 Dec - 30 Jan). A 'YYYY-MM' key goes on the FIRST lease month starting in it; a charge for a later one is keyed by that
// month's start date 'YYYY-MM-DD' (leaseKey) and goes on the month it falls in.
export const leaseSlot = (months, ym) => {
  const k = String(ym || ''), m = x => String(x.from || x.m || '').slice(0, 7); let at = 0;
  if (k.length > 7) { months.forEach((x, i) => { if (String(x.from || '') <= k) at = i; }); return at; }
  const first = months.findIndex(x => m(x) === k); if (first >= 0) return first;
  months.forEach((x, i) => { if (m(x) <= k) at = i; }); return at;
};
// The month charge key for lease month i: 'YYYY-MM' for the first month starting in that calendar month, else its start date
export const leaseKey = (months, i) => { const k = String(months[i]?.from || '').slice(0, 7); return months.findIndex(x => String(x.from || '').slice(0, 7) === k) === i ? k : months[i].from; };
// "30 Nov – 31 Dec 2026"
export const leaseSpan = x => (x ? `${day(x.from).replace(/ \d{4}$/, x.from.slice(0, 4) === x.to.slice(0, 4) ? '' : ` ${x.from.slice(0, 4)}`)} – ${day(x.to)}` : '');

export function legacyCharges(b) {
  if (!b || b.feesInPayments) return [];
  const note = String(b.othersNote || '').trim();
  return FEE_LABELS.map(([k, label]) => ({ key: k, label, amount: num(k === 'securityDeposit' ? (b.securityDeposit || b.deposit) : b[k]), ...(k === 'othersFee' && note ? { note } : {}) }))
    .filter(c => c.amount > 0).map(c => ({ ...c, amount: Math.round(c.amount * 100) / 100 }));
}
// 20 Nov 2026 (Khairul): one line per charge in a month. A charge of the same kind (Others: same note too) is added into the
// line already there instead of making a second one.
const sameCharge = (a, b) => a.key === b.key && (a.key !== 'othersFee' || String(a.note || '').trim() === String(b.note || '').trim());
export function addInto(list, c) {
  const out = (list || []).map(x => ({ ...x })), at = out.find(x => sameCharge(x, c));
  if (at) at.amount = Math.round(((+at.amount || 0) + (+c.amount || 0)) * 100) / 100; else out.push({ ...c });
  return out;
}
export const mergeCharges = list => (list || []).reduce((out, c) => addInto(out, c), []);
// Every charge on the booking by month { 'YYYY-MM': [...] }: the old fields (if any) first on the check-in month, then the month charges
export function allMonthCharges(b) {
  const out = {};
  Object.entries(b?.monthCharges || {}).forEach(([m, l]) => { if (Array.isArray(l)) out[m] = l.map(x => ({ ...x })); });
  const old = legacyCharges(b), m = String(b?.arrival || '').slice(0, 7);
  if (old.length && m) out[m] = [...old, ...(out[m] || [])];
  Object.keys(out).forEach(k => { out[k] = mergeCharges(out[k]); });   // same kind in a month = one line
  return out;
}
// The security deposit on a booking: Security deposit charges in every month
export const depositOf = b => Object.values(allMonthCharges(b)).flat().filter(c => c.key === 'securityDeposit').reduce((t, c) => t + num(c.amount), 0);
const span = (a, b) => `${day(a)} – ${day(b)}`;
// A month charge's name: "Others (note)" when Others has a note; the label saved with it, else the fee's own label
export const chargeLabel = c => {
  const note = String(c?.note || '').trim();
  if (c?.key === 'othersFee') return note ? `Others (${note})` : 'Others';
  return c?.label || FEE_LABELS.find(([k]) => k === c?.key)?.[1] || 'Charge';
};


export function invoiceOf(b, t, { propertyName = '', unitCode = '', unitType = '', propertyAddress = '', fees = null } = {}) {
  const nights = b.arrival && b.departure ? Math.round((Date.parse(b.departure) - Date.parse(b.arrival)) / 86400000) : null;
  const termN = b.arrival && b.departure ? leaseNights(b.arrival, b.departure) : null;
  const longTerm = termN != null && termN >= 30;
  const rental = num(longTerm ? (b.monthlyRent || b.rental) : b.rental);
  // 20 Nov 2026 (Khairul): a stay longer than one month gets a page per month after the summary page. Months run from the
  // move-in date (19 Oct - 19 Nov is month 1, 19 Nov - 19 Dec month 2); a last part month is charged by days (rent / 30 x days).
  // 20 Nov 2026: the deposit and fees are month charges too (older bookings: their old fields on the check-in month, see allMonthCharges).
  const et = b.earlyTermination && b.earlyTermination.date ? b.earlyTermination : null;
  const months = longTerm && rental > 0 ? monthsOf(b.arrival, b.departure, rental, et?.type === 'sudden', { monthly: termN < 365 && !et, extraNight: !!b.extraNight }) : [];   // 24 Nov 2026: Monthly Lease in whole months
  // 20 Nov 2026: extra charges added to a month on the booking (Portfolio > Bookings > Total Payments), b.monthCharges
  // { 'YYYY-MM': [{ key, label, amount, note }] }. On a multi-month invoice each goes on the month that starts in that
  // calendar month (a later calendar month with no invoice month of its own goes on the last one).
  const extras = Object.entries(allMonthCharges(b)).sort(([x], [y]) => x.localeCompare(y))
    .flatMap(([ym, list]) => (Array.isArray(list) ? list : []).map(c => ({ ym, key: c.key, label: chargeLabel(c), v: num(c.amount) }))).filter(c => c.v > 0);
  // 23 Nov 2026: fees added into the rent (see above) and the ones still printed as lines
  const col = feeColOf(b), into = c => Array.isArray(fees) && feeModeOf(fees, c.key, col) === 'intoRent';
  const folded = extras.filter(into), asLines = extras.filter(c => !into(c)), add = list => num(list.reduce((t, c) => t + c.v, 0));
  let amounts, monthlyRent = rental, perNight = null;
  if (months.length > 1) {
    const slot = ym => leaseSlot(months, ym);   // 27 Nov 2026: same as the Payments tab
    months.forEach((m, i) => {
      m.folded = add(folded.filter(c => slot(c.ym) === i));
      m.rent = num(m.rent + m.folded);
      m.amounts = [[m.days ? `Rent (${m.days} day${m.days === 1 ? '' : 's'})` : 'Monthly rent', m.rent], ...asLines.filter(c => slot(c.ym) === i).map(c => [c.label, c.v])].filter(([, v]) => v > 0);
      m.total = m.amounts.reduce((t, [, v]) => t + v, 0);
    });
    // The monthly rent shown: what most full months show (a One-off fee added into the first month doesn't count)
    if (folded.length) {
      const seen = new Map();
      months.filter(m => !m.days).forEach(m => seen.set(m.rent, (seen.get(m.rent) || 0) + 1));
      monthlyRent = [...seen.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0])[0]?.[0] ?? rental;
    }
    amounts = [...months.map(m => [`${m.label} rent (${span(m.from, m.to)})`, m.rent]),
      ...asLines.map(c => [`${months[slot(c.ym)].label}: ${c.label}`, c.v])].filter(([, v]) => v > 0);
  } else {
    const shown = num(rental + add(folded));
    if (longTerm) monthlyRent = shown;
    // Short term: the rate per night shown = the stay's rental (fees added in) / nights, to 2 decimals; the total stays exact
    else if (nights > 0 && shown > 0) perNight = Math.round(shown / nights * 100) / 100;
    amounts = [[longTerm ? 'Monthly rent' : 'Rental', shown],
      ...asLines.map(c => [c.ym === String(b.arrival || '').slice(0, 7) ? c.label : `${c.label} (${MON[+c.ym.slice(5, 7) - 1]} ${c.ym.slice(0, 4)})`, c.v])].filter(([, v]) => v > 0);
  }
  return {
    months: months.length > 1 ? months : [], monthlyRent, perNight,
    propertyName: propertyName || b.propertyName || '', propertyAddress,
    tenant: [['Name', t?.name], ['Email', t?.email], ['Phone number', t?.phone], ['Company name', t?.company]],
    property: [['Property', propertyName || b.propertyName], ['Unit', unitCode || b.unitCode], ['Type', unitType]],
    terms: [['Type of rent', rentTermLabel(b.rentType)], ['Move-in date', day(b.arrival)], ['Move-out date', day(b.departure)], ['Total nights', nights == null || nights < 0 ? '' : String(nights)],
      ...(perNight != null ? [['Rate per night', `${money(perNight)} (total for ${nights} night${nights === 1 ? '' : 's'}: ${money(amounts[0]?.[1])})`]] : []),
      ...(et ? [['Early termination', `${et.type === 'sudden' ? 'Without notice' : 'With notice'} (was ${day(et.originalDeparture)})`]] : [])],
    amounts,
    total: amounts.reduce((s, [, v]) => s + v, 0)
  };
}

const money = v => 'RM ' + (+v || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
