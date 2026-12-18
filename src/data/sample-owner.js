// Made-up owner data for the owner tutorials (18 Dec 2026), so every step has something to show. lib/api.js answers with it
// while such a tutorial runs; nothing is saved, and anything that would send or open a real file is refused.
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const SAMPLE_UNIT = 'sample-unit', SAMPLE_REPAIR = 'sample-repair';
export const SAMPLE_PHOTO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#eceef1"/><text x="300" y="312" text-anchor="middle" font-family="sans-serif" font-size="40" fill="#6b7280">Sample photo</text></svg>') + '#';

export function sampleOwner(action, today = new Date()) {
  const y = today.getFullYear(), m = today.getMonth(), d = today.getDate();
  const inDays = n => iso(new Date(y, m, d + n));
  const unit = { id: SAMPLE_UNIT, code: 'A-10-01', property: 'Sample Residence', propertyId: 'sample-property', hasPhoto: false,
    propertyInfo: { address: '1 Sample Road', city: 'Kuala Lumpur' }, details: { type: '2-bedroom apartment', bedrooms: 2, bathrooms: 2, sizeSqft: 850, carParks: 1 },
    occupied: false, feePct: 15, arrangement: 'Short stay', owner_since: iso(new Date(y - 1, 0, 1)) };
  const where = { unit: unit.code, property: unit.property };
  const stays = [
    { id: 'sample-next', ...where, arrival: inDays(6), departure: inDays(10), nights: 4, grossRental: 720, grossPer: 'stay' },
    { id: 'sample-past', ...where, arrival: inDays(-40), departure: inDays(-36), nights: 4, grossRental: 680, grossPer: 'stay' }
  ];
  // Last month, paid this month. In January the sample month is January itself, so "this year" is never empty.
  const payments = [{ id: 'sample-pay', ...where, month: iso(new Date(y, m === 0 ? 0 : m - 1, 1)).slice(0, 7), amount: 2150, paidDate: iso(new Date(y, m, Math.min(d, 10))),
    ref: 'SAMPLE-0001', arrangement: 'Short stay', hasPdf: true }];
  const ticket = { id: SAMPLE_REPAIR, ...where, unitId: unit.id, title: 'Air-conditioner not cold', date: inDays(-6), status: 'In progress', hasFiles: true };
  const answers = {
    overview: { profile: { name: 'Sample Owner', email: 'owner@example.com' }, units: [unit] },
    stays: { stays, today: iso(today) },
    payments: { payments },
    tickets: { tickets: [ticket] },
    ticket: { ticket },
    ticketFiles: { files: [{ id: 'sample-photo', name: 'Sample photo', mimeType: 'image/svg+xml' }] },
    bookingRequests: { requests: [] }
  };
  return answers[action] || null;
}
