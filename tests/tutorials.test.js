import { describe, it, expect } from 'vitest';
import { statusOf, advance, placeTooltip } from '../src/lib/tutorials.js';
import { TUTORIALS } from '../src/data/tutorials.js';
import { sampleBills } from '../src/data/sample-bills.js';
import { sampleCleaning } from '../src/data/sample-cleaning.js';
import { sampleGuide, sampleStay } from '../src/data/sample-checkin.js';
import { sampleOwner } from '../src/data/sample-owner.js';

const t = { steps: [{}, {}, {}] };
describe('tutorial progress', () => {
  it('moves forward, finishes and stays finished', () => {
    let e = advance(undefined, t, 0, 1);
    expect(statusOf(e, t)).toMatchObject({ status: 'progress', step: 1 });
    e = advance(advance(e, t, 1, 2), t, 2, 3);
    expect(statusOf(e, t).status).toBe('done');
    expect(advance(e, t, 0, 4).done).toBe(true);
  });
  it('never goes backwards', () => expect(advance({ step: 2 }, t, 0).step).toBe(2));
});

describe('sample bills', () => {
  it('always has something to pay, to invoice and to show as paid, also across a new year', () => {
    const x = sampleBills(new Date(2026, 11, 18));
    const open = x.bills.filter(b => b.canPay), month = x.rent.months[0];
    expect(x.toPay).toBe(open.reduce((a, b) => a + b.left, 0) + month.toPay);
    expect(month).toMatchObject({ label: 'January 2027', from: '2027-01-01', to: '2027-01-31', canPay: true, invoice: true });
    expect(x.paid[0].receiptNo).toBeTruthy();
    expect(x.bills.some(b => b.status === 'paid')).toBe(true);    // the Paid tab only shows when there is one
  });
});

describe('sample cleaning', () => {
  it('gives each step of the cleaning tutorial what its screen needs', () => {
    const at = s => sampleCleaning(s, new Date(2026, 11, 28));
    expect(at('home')).toMatchObject({ canNew: true, request: null });
    expect(at('day').days[0].date).toBe('2026-12-30');
    expect(at('pay').request.needsPay).toBe(true);
    expect(at('change').request.canChange).toBe(true);
    expect(TUTORIALS.find(x => x.id === 't-clean').steps.map(s => s.scene)).toEqual(['home', 'day', 'time', 'type', 'send', 'pay', 'change']);
  });
});

describe('sample check-in', () => {
  it('has a guide to follow and a made-up passcode', () => {
    expect(sampleGuide().length).toBeGreaterThan(0);
    expect(sampleStay(new Date(2026, 11, 18))).toMatchObject({ arrival: '2026-12-18', departure: '2027-03-18', door: { passcode: '000000' } });
  });
});

describe('sample owner data', () => {
  it('answers every list the owner pages read, and nothing that sends', () => {
    for (const a of ['overview', 'stays', 'payments', 'tickets', 'ticket', 'ticketFiles', 'bookingRequests']) expect(sampleOwner(a)).toBeTruthy();
    for (const a of ['requestBooking', 'statement', 'slips', 'terms']) expect(sampleOwner(a)).toBeNull();
    expect(sampleOwner('payments', new Date(2027, 0, 5)).payments[0]).toMatchObject({ month: '2027-01', paidDate: '2027-01-05' });
  });
});

describe('tooltip placement', () => {
  const size = { w: 340, h: 200 }, vp = { w: 390, h: 800 };
  it('goes below, else above, else along the bottom', () => {
    expect(placeTooltip({ x: 16, y: 100, w: 358, h: 120 }, size, vp).side).toBe('bottom');
    expect(placeTooltip({ x: 0, y: 730, w: 80, h: 60 }, size, vp).side).toBe('top');
    expect(placeTooltip({ x: 0, y: 40, w: 390, h: 700 }, size, vp)).toMatchObject({ side: 'center', top: 588 });
    expect(placeTooltip(null, size, vp).side).toBe('center');
  });
});

describe('tutorial list', () => {
  it('has six per side, unique ids, and text on every step', () => {
    for (const side of ['tenant', 'owner']) expect(TUTORIALS.filter(x => x.side === side)).toHaveLength(6);
    expect(new Set(TUTORIALS.map(x => x.id)).size).toBe(TUTORIALS.length);
    for (const s of TUTORIALS.flatMap(x => x.steps)) { expect(s.title).toBeTruthy(); expect(s.body).toBeTruthy(); }
  });
});
