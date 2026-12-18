// Made-up bills for the two bill tutorials (18 Dec 2026), so they look the same for every tenant, with or without real bills.
// Shown only while such a tutorial runs; never saved or sent. Dates follow today: rent for next month, the rest paid last month.
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const SAMPLE_RENT_PATH = '/t/rent/sample';
export const SAMPLE_QR = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><rect x="2" y="2" width="216" height="216" rx="12" fill="#fff" stroke="#c9bdb6" stroke-width="3" stroke-dasharray="9 7"/><g font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#6b7280"><text x="110" y="106" font-size="24">SAMPLE QR</text><text x="110" y="134" font-size="14">not for payment</text></g></svg>');

export function sampleBills(today = new Date()) {
  const y = today.getFullYear(), m = today.getMonth();
  const day = (month, d) => iso(new Date(y, month, d));
  const rent = {
    key: 'sample', label: `${FULL[(m + 1) % 12]} ${new Date(y, m + 1, 1).getFullYear()}`, from: day(m + 1, 1), to: day(m + 2, 0),
    state: 'due', due: 1500, paid: 0, left: 1500, toPay: 1500, waiting: 0, carryIn: 0, rejected: null, canPay: true, invoice: true,
    lines: [{ label: 'Rent', kind: 'rent', amount: 1500 }], payments: []
  };
  const power = (id, month, status) => ({
    id, status, canPay: status !== 'paid', left: status === 'paid' ? 0 : 80, waiting: 0, rejected: null,
    lines: [{ kind: 'electricity', label: 'Electricity', from: day(month, 1), to: day(month + 1, 0), amount: 80 }]
  });
  const earlier = power('sample-paid', m - 2, 'paid');
  return {
    toPay: 1580,
    bills: [power('sample-open', m - 1, 'open'), earlier],
    rent: { term: 'Monthly Lease', from: day(m - 3, 1), to: day(m + 8, 0), nextShows: '', shortened: null, months: [rent] },
    paid: [{ id: 'sample-pay', amount: 80, date: day(m - 1, 5), mode: 'Online banking / QR', receiptNo: 'RC-SAMPLE',
      items: [{ type: 'bill', id: earlier.id, kind: 'electricity', label: 'Electricity', from: earlier.lines[0].from, to: earlier.lines[0].to, amount: 80 }] }],
    checking: [],
    pay: { qr: SAMPLE_QR, bank: true, accountName: 'Sample account', accounts: [{ accountName: 'Sample account', bankName: 'Sample Bank', accountNo: '000000000000' }] }
  };
}
