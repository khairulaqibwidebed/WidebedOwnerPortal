// Offline payment receipt PDF in the tenant portal (15 Dec 2026, Khairul): the RC receipt the PMS made when Accounting set the
// payment to Checked. v = the printed values the PMS saved (offlineReceipts/{RC-xxxx}.values), sent by api/_rent.js receipt,
// so it prints exactly as the PMS copy. KEEP IN STEP with the PMS src/lib/receipt-pdf.js (letterhead constants and
// buildReceiptPdf): copied as they are.
import { loadPdfKit } from './statement-pdf.js';

// Letterhead, as on the reference receipt
const NAME = 'WIDEBED Property Rental Management';
// Two lines, as on the reference, so the address ends well before "OWNED BY" on the right (11 Dec 2026: they touched)
const ADDRESS = ['HQ: 01-01, First Floor, Micasa Shoppes, 368-A, Jalan Tun Razak, 50400, Kuala Lumpur,', 'Malaysia'];
const CONTACT = 'Phone: +60125503141; Email : customerservice@widebed.com';
const URL = 'URL : klshortstay.com.my';
const OWNED = 'OWNED BY: 1 WORLD SHORT STAY';
const REG = 'Reg. Number: 201101 02 6921';

const money = v => 'RM ' + (Math.round((Number(v) || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = iso => (/^\d{4}-\d{2}-\d{2}/.test(iso || '') ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const uniq = list => [...new Set(list.map(x => String(x || '').trim()).filter(Boolean))];

export async function buildReceiptPdf(v) {
  const { lib, fontkit, fonts } = await loadPdfKit();
  const pdf = await lib.PDFDocument.create();
  pdf.registerFontkit(fontkit);
  // Helvetica, as eZee's receipt; anything it can't write (a name in Chinese characters, say) uses the app's Roboto
  const helv = await pdf.embedFont(lib.StandardFonts.Helvetica), helvB = await pdf.embedFont(lib.StandardFonts.HelveticaBold);
  const other = await pdf.embedFont(fonts.regular, { subset: true }), otherB = await pdf.embedFont(fonts.bold, { subset: true });
  const fontFor = (s, bold) => { try { (bold ? helvB : helv).encodeText(s); return bold ? helvB : helv; } catch { return bold ? otherB : other; } };
  pdf.setTitle(`Receipt ${v.no}`); pdf.setAuthor('Widebed PMS'); pdf.setCreator('Widebed PMS'); pdf.setProducer('Widebed PMS');
  const W = 595.28, H = 841.89, L = 40, R = W - 40;
  const page = pdf.addPage([W, H]);
  const black = lib.rgb(0, 0, 0), grey = lib.rgb(0.55, 0.55, 0.55);
  const width = (s, size, bold) => fontFor(s, bold).widthOfTextAtSize(s, size);
  // y is measured from the top of the page, to the text's baseline
  const text = (s, x, y, { size = 8.5, bold = false, align = 'left' } = {}) => {
    s = String(s ?? ''); if (!s) return;
    const w = width(s, size, bold);
    page.drawText(s, { x: align === 'center' ? x - w / 2 : align === 'right' ? x - w : x, y: H - y, size, font: fontFor(s, bold), color: black });
  };
  const line = (x0, x1, y, { thick = 0.9, dash = null, color = black } = {}) =>
    page.drawLine({ start: { x: x0, y: H - y }, end: { x: x1, y: H - y }, thickness: thick, color, ...(dash ? { dashArray: dash } : {}) });
  // Words in lines no wider than max; past the last allowed line the text ends with "…"
  const wrap = (s, max, size, most) => {
    const out = [];
    for (const word of String(s || '').split(/\s+/).filter(Boolean)) {
      const last = out[out.length - 1];
      if (last != null && width(`${last} ${word}`, size) <= max) out[out.length - 1] = `${last} ${word}`; else out.push(word);
    }
    if (out.length > most) { out.length = most; let l = out[most - 1]; while (l && width(l + '…', size) > max) l = l.slice(0, -1); out[most - 1] = l + '…'; }
    return out;
  };
  // Payment code + purpose can be long: up to 3 lines
  const remark = wrap(v.remark, R - L - 100, 8.5, 3);

  const copy = (top, title, underline) => {
    text(NAME, W / 2, top + 14, { size: 11, bold: true, align: 'center' });
    text(ADDRESS[0], W / 2, top + 26, { size: 7.5, align: 'center' });
    text(OWNED, R, top + 26, { size: 5.5, align: 'right' });
    text(ADDRESS[1], W / 2, top + 35, { size: 7.5, align: 'center' });
    text(CONTACT, W / 2, top + 46, { size: 7.5, align: 'center' });
    text(REG, R, top + 46, { size: 5.5, align: 'right' });
    text(URL, W / 2, top + 57, { size: 7.5, align: 'center' });
    text(title, W / 2, top + 76, { size: 12, bold: true, align: 'center' });
    if (underline) { const w = width(title, 12, true); line(W / 2 - w / 2, W / 2 + w / 2, top + 78, { thick: 0.8 }); }
    line(L, R, top + 84, { thick: 1 });
    // Two columns: label, value on a dotted line
    const cell = (label, value, x, vx, vEnd, y) => { text(label, x, y, { bold: true }); text(value, vx, y); line(vx, vEnd, y + 3, { thick: 0.5, dash: [1.5, 1.5], color: grey }); };
    const rows = [['Room', v.room, 'Receipt No.', v.no], ['Guest Name', v.guest, 'Folio No.', v.folio],
      ['Payment Date', v.paymentDate, 'Entered On', v.enteredOn], ['Pay Method', v.mode, 'Amount', v.amount]];
    rows.forEach(([a, av, b, bv], i) => {
      const y = top + 102 + i * 18;
      cell(a, wrap(av, 165, 8.5, 1)[0] || '', L + 10, L + 100, 300, y);
      cell(b, wrap(bv, R - 410, 8.5, 1)[0] || '', 320, 410, R, y);
    });
    const ry = top + 102 + 4 * 18;
    text('Remark', L + 10, ry, { bold: true });
    (remark.length ? remark : ['']).forEach((l, i) => { text(l, L + 100, ry + i * 12); line(L + 100, R, ry + i * 12 + 3, { thick: 0.5, dash: [1.5, 1.5], color: grey }); });
    // Footer row: the text sits in the middle of its two lines (it was pressed against the bottom one)
    const fy = ry + Math.max(remark.length, 1) * 12 + 8;
    line(L, R, fy, { thick: 1 });
    text('User', L + 10, fy + 13, { bold: true });
    text(v.user, L + 100, fy + 13);
    text('Guest Signature', 340, fy + 13, { align: 'center' });
    text('Authorized Signatory', 480, fy + 13, { align: 'center' });
    line(L, R, fy + 19, { thick: 1 });
  };
  copy(40, 'Receipt', false);
  line(L, R, H / 2, { thick: 0.4, dash: [4, 3], color: grey });   // where to cut the page in two
  copy(H / 2 + 30, 'Receipt [Duplicate Copy]', true);
  return pdf.save();
}
