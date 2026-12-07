// Live data (Dec 2026): a kept list is asked for again quietly, and the pages are told to redraw only when the answer changed.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/firebase.js', () => ({ auth: { currentUser: { uid: 'u1', getIdToken: async () => 'tok' } } }));
let answer = { payments: [{ id: 'p1', amount: 100 }] }, sent = 0;
globalThis.fetch = async () => { sent++; return { ok: true, json: async () => JSON.parse(JSON.stringify(answer)) }; };

const { call, refreshCalls, clearCalls } = await import('../src/lib/api.js');
const { live } = await import('../src/lib/live.js');

describe('live data', () => {
  beforeEach(() => { clearCalls(); sent = 0; answer = { payments: [{ id: 'p1', amount: 100 }] }; });
  it('asks again for the lists a page used, and redraws only when something changed', async () => {
    expect((await call('payments')).payments).toHaveLength(1);
    const v0 = live.v;
    await refreshCalls();
    expect(sent).toBe(2); expect(live.v).toBe(v0);            // same answer: nothing to redraw
    answer = { payments: [{ id: 'p1', amount: 100 }, { id: 'p2', amount: 50 }] };   // the PMS marked another month paid
    await refreshCalls();
    expect(live.v).toBe(v0 + 1);
    expect((await call('payments')).payments).toHaveLength(2);   // the page's quiet reload gets the new list at once
    expect(sent).toBe(3);
  });
  it('does not ask for lists nobody opened, or anything after signing out', async () => {
    await refreshCalls(); expect(sent).toBe(0);
    await call('tickets'); clearCalls(); await refreshCalls(); expect(sent).toBe(1);
  });
});
