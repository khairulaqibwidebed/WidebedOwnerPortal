// Made-up cleaning data for the cleaning tutorial (18 Dec 2026), so every step has its screen whatever this tenant has.
// Shown only while the tutorial runs; never saved or sent. scene = the screen the step is on (data/tutorials.js).
import { SAMPLE_QR } from './sample-bills.js';

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function sampleCleaning(scene, today = new Date()) {
  const inDays = n => iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n));
  const slots = [{ id: 'am', label: 'AM', time: '10:00 AM to 12:00 PM' }, { id: 'pm', label: 'PM', time: '2:00 PM to 4:00 PM' }];
  // pay: accepted and waiting for payment. change: accepted, and it can still be moved.
  const request = scene !== 'pay' && scene !== 'change' ? null : {
    status: 'assigned', date: inDays(5), slotId: 'am', slotLabel: 'AM', slotTime: slots[0].time, typeLabel: 'Standard cleaning', payMethod: 'qr', amount: 100,
    paid: false, needsPay: scene === 'pay', canChange: scene === 'change', canCancel: false, changeUntil: scene === 'change' ? `${inDays(4)}T10:00:00` : '',
    review: null, canReview: false
  };
  return {
    enabled: true, canNew: !request, request, slots, note: '',
    days: Array.from({ length: 14 }, (_, i) => ({ date: inDays(i + 2), slots: { am: 2, pm: 1 } })),
    types: [{ id: 'std', label: 'Standard cleaning', add: 0 }, { id: 'deep', label: 'Deep cleaning', add: 50 }],
    pay: { amount: 100, qrOk: true, bankOk: true, qr: SAMPLE_QR, accountName: 'Sample account', accounts: [{ accountName: 'Sample account', bankName: 'Sample Bank', accountNo: '000000000000' }] }
  };
}
