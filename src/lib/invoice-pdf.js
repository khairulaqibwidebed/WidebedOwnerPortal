// Booking invoice PDF in the tenant portal (15 Dec 2026, Khairul): a tenant downloads this or next month's invoice on Bills.
// KEEP IN STEP with the PMS src/lib/booking-invoice.js (from "const W = 595.28" to the end): copied as it is. The figures come
// from the server (api/_rent.js rentInvoice -> invoiceOf, the same code as the PMS). Fonts: public/fonts/Inter-*.ttf (copied
// from the PMS), Roboto Condensed if they can't be loaded (lib/statement-pdf.js loadPdfKit).
import { loadPdfKit } from './statement-pdf.js';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = iso => (iso ? `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : '');
const span = (a, b) => `${day(a)} – ${day(b)}`;

const W = 595.28, H = 841.89, M = 40;
const INK = [0.1, 0.1, 0.1], GREY = [0.42, 0.42, 0.42], LINE = [0.78, 0.78, 0.78];
const money = v => 'RM ' + (+v || 0).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const safe = s => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim();
const lines = s => String(s || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);

// 20 Nov 2026 (Khairul): the invoice goes to customers, so it uses Inter (the PMS screen font, public/fonts, from Google
// Fonts, SIL Open Font License) instead of the statements' Roboto Condensed. If the files can't be loaded, Roboto is used.
const INVOICE_FONTS = { regular: '/fonts/Inter-Regular.ttf', bold: '/fonts/Inter-Bold.ttf' };
let interFonts;
function loadInvoiceFonts() {
  interFonts ||= Promise.all(Object.values(INVOICE_FONTS).map(async url => {
    const res = await fetch(url), bytes = new Uint8Array(await res.arrayBuffer());
    if (!res.ok || bytes[0] === 0x3c) throw new Error('Invoice font missing');   // a missing file comes back as the app's page
    return bytes;
  })).then(([regular, bold]) => ({ regular, bold })).catch(e => { interFonts = null; throw e; });
  return interFonts;
}

// The address line of a property: properties/{id}.info address and city (the city only when the address doesn't name it)
export const propertyAddressOf = p => {
  const i = p?.info || {}, a = String(i.address || '').trim(), c = String(i.city || '').trim();
  return [a, c && !a.toLowerCase().includes(c.toLowerCase()) ? c : ''].filter(Boolean).join(', ');
};
// The header: the property's name ("<name> By Widebed") and address, then the contact lines (phone, email, URL) from
// Invoice settings. Without a property name, the Invoice settings header is printed as it is.
function headerLines(inv, header) {
  const all = lines(header), name = String(inv.propertyName || '').trim();
  if (!name) return all;
  const contact = all.filter(l => /^(phone|tel|e-?mail|url|web)/i.test(l) || /@|https?:\/\//i.test(l));
  return [/widebed/i.test(name) ? name : `${name} By Widebed`, inv.propertyAddress, ...contact].filter(Boolean);
}
const SIGN_NOTE = 'NO SIGNATURE REQUIRED, COMPUTER GENERATED';
const FOOT = 48;   // space kept at the bottom of every page for the signature line

// inv from invoiceOf(); { header, terms, bank } text (terms may be changed for this invoice); folio = the booking number
// 20 Nov 2026 (Khairul): the invoice must fit on one page (a multi-month stay: one page each for the summary and every
// month). Text and spacing start 10% smaller than before and shrink in steps (to 60% at the least) until every part fits its page.
const FIT_STEPS = [0.9, 0.84, 0.78, 0.72, 0.66, 0.6];
export async function buildInvoicePdf(inv, opts) {
  const [{ lib, fontkit, fonts: roboto }, inter] = await Promise.all([loadPdfKit(), loadInvoiceFonts().catch(() => null)]);
  const bytes = inter || roboto, kit = { lib, fontkit, bytes, subset: !inter, measure: makeMeasure(fontkit, bytes) };
  // 20 Nov 2026: the sizes are tried as a dry run (measuring only, no PDF, no font embedding), then the PDF is made once.
  // Making a full PDF for every try froze the browser on a 14-month invoice.
  let k = FIT_STEPS[FIT_STEPS.length - 1];
  for (const step of FIT_STEPS) {
    if ((await layoutInvoice(kit, inv, opts, step, true)).fits) { k = step; break; }
    await new Promise(r => setTimeout(r));   // let the page breathe between tries
  }
  return (await layoutInvoice(kit, inv, opts, k)).pdf.save();
}

// Text widths straight from the font files, each word measured once and reused (also across tries). Same advance widths
// pdf-lib uses, so the dry run and the real PDF break lines the same way.
function makeMeasure(fontkit, bytes) {
  const fonts = { r: fontkit.create(bytes.regular), b: fontkit.create(bytes.bold) }, cache = new Map();
  const unit = (w, b) => {
    const key = (b ? 'b|' : 'r|') + w;
    let v = cache.get(key);
    if (v == null) { const f = b ? fonts.b : fonts.r; v = f.layout(w).advanceWidth / f.unitsPerEm; cache.set(key, v); }
    return v;
  };
  return (s, size, b) => { let t = 0; String(s).split(' ').forEach((p, i) => { if (i) t += unit(' ', b); if (p) t += unit(p, b); }); return t * size; };
}
const DRY_PAGE = { drawText() {}, drawRectangle() {} };

async function layoutInvoice({ lib, fontkit, bytes, subset, measure }, inv, { header, terms, bank, folio = '', only = null }, k, dry = false) {
  const z = n => n * k;   // every font size and gap is scaled by k
  let pdf = null, reg = null, bold = null, count = 0;
  if (!dry) {
    pdf = await lib.PDFDocument.create();
    pdf.registerFontkit(fontkit);
    // Inter is embedded whole: pdf-lib's font subsetting drops most of Inter's letters (tested 20 Nov 2026). About 350 KB a PDF.
    reg = await pdf.embedFont(bytes.regular, { subset }); bold = await pdf.embedFont(bytes.bold, { subset });
    pdf.setTitle('Invoice'); pdf.setAuthor('Widebed'); pdf.setCreator('Widebed PMS'); pdf.setProducer('Widebed PMS');
  }

  let page, y;
  const width = measure;
  const text = (s, x, yy, { size = z(10), b = false, color = INK, align = 'left' } = {}) => {
    s = safe(s); if (!s) return;
    const w = width(s, size, b), x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    page.drawText(s, { x: x0, y: yy, size, font: b ? bold : reg, color: lib.rgb(...color) });
  };
  const rule = (yy, t = 0.6, color = LINE) => page.drawRectangle({ x: M, y: yy, width: W - 2 * M, height: t, color: lib.rgb(...color) });
  const wrap = (s, w, size, b = false) => {
    const out = [];
    for (const word of safe(s).split(/\s+/).filter(Boolean)) {
      const last = out[out.length - 1];
      if (last != null && width(`${last} ${word}`, size, b) <= w) out[out.length - 1] = `${last} ${word}`; else out.push(word);
    }
    return out;
  };
  // 20 Nov 2026: addresses break after a comma and the lines come out about the same length (no lone "Kuala Lumpur" on
  // its own line). A part longer than the width falls back to breaking between words.
  const wrapAddr = (s, w, size) => {
    const parts = safe(s).split(/(?<=,)\s+/).filter(Boolean);
    if (!parts.length) return [];
    if (parts.some(p => width(p, size) > w)) return wrap(s, w, size);
    const fill = max => { const out = []; for (const p of parts) { const last = out[out.length - 1];
      if (last != null && width(`${last} ${p}`, size) <= max) out[out.length - 1] = `${last} ${p}`; else out.push(p); } return out; };
    const n = fill(w).length;
    let lo = Math.max(...parts.map(p => width(p, size))), hi = w;
    while (hi - lo > 1) { const mid = (lo + hi) / 2; if (fill(mid).length <= n) hi = mid; else lo = mid; }
    return fill(hi);
  };
  const newPage = () => { page = dry ? DRY_PAGE : pdf.addPage([W, H]); count++; y = H - 40; };
  const room = need => { if (y - need < FOOT) newPage(); };
  const heading = s => { room(z(34)); y -= z(6); text(s, M, y, { size: z(10.5), b: true }); y -= z(6); rule(y); y -= z(15); };
  const LBL = 140;   // label column width in Rent & Terms
  const kv = (label, value) => {
    const ls = wrap(value, W - 2 * M - LBL, z(10));
    room(ls.length * z(13));
    text(label, M, y, { color: GREY });
    ls.forEach((ln, i) => text(ln, M + LBL, y - i * z(13)));
    y -= ls.length * z(13) + z(2);
  };

  const drawTop = (sub) => {
    // Header: the first line is the name, the rest small underneath (all centred, as on the folio)
    headerLines(inv, header).forEach((ln, i) => {
      if (i === 0) { text(ln, W / 2, y, { size: z(15), b: true, align: 'center' }); y -= z(18); }
      else wrapAddr(ln, 360, z(9)).forEach(w => { text(w, W / 2, y, { size: z(9), color: GREY, align: 'center' }); y -= z(12); });
    });
    y -= z(14);
    text('I N V O I C E', W / 2, y, { size: z(14), b: true, align: 'center' });
    const now = new Date();
    text(`Date: ${now.getDate()} ${MON[now.getMonth()]} ${now.getFullYear()}`, W - M, y + (folio ? z(6) : 0), { size: z(9), color: GREY, align: 'right' });
    if (folio) text(`Folio No: ${folio}`, W - M, y - z(6), { size: z(9), b: true, align: 'right' });   // 20 Nov 2026: the booking number (per property)
    if (sub) { y -= z(20); text(sub, W / 2, y, { size: z(10), b: true, color: GREY, align: 'center' }); }
    y -= z(26);
  };
  const drawParticulars = () => {
    // Tenant and Property particulars side by side
    const cols = [['Tenant Particulars', inv.tenant], ['Property Particulars', inv.property]]
      .map(([t, rows]) => [t, rows.filter(([, v]) => String(v ?? '').trim())]).filter(([, rows]) => rows.length);
    if (cols.length) {
      const cw = (W - 2 * M - 24) / 2, lw = 85;
      room(z(40)); y -= z(6);
      const top = y;
      let low = y;
      cols.forEach(([t, rows], i) => {
        const x = M + i * (cw + 24);
        let yy = top;
        text(t, x, yy, { size: z(10.5), b: true }); yy -= z(6);
        page.drawRectangle({ x, y: yy, width: cw, height: 0.6, color: lib.rgb(...LINE) }); yy -= z(15);
        for (const [l, v] of rows) {
          const ls = wrap(v, cw - lw, z(10));
          text(l, x, yy, { color: GREY });
          ls.forEach((ln, j) => text(ln, x + lw, yy - j * z(13)));
          yy -= ls.length * z(13) + z(2);
        }
        low = Math.min(low, yy);
      });
      y = low - z(8);
    }
  };
  const drawRent = (title, rows, amounts, total, totalLabel) => {
    const termRows = rows.filter(([, v]) => String(v ?? '').trim());
    if (termRows.length || amounts.length) {
      heading(title);
      termRows.forEach(([l, v]) => kv(l, v));
      if (amounts.length) {
        y -= z(4);
        for (const [label, v] of amounts) { room(z(15)); text(label, M, y); text(money(v), W - M, y, { align: 'right' }); y -= z(14); }
        room(z(24)); rule(y + z(9), 0.8, INK); y -= z(6);
        text(totalLabel, M, y, { b: true, size: z(11) }); text(money(total), W - M, y, { b: true, size: z(11), align: 'right' }); y -= z(18);
      }
      y -= z(6);
    }
  };
  const drawTerms = () => {
    // T&Cs: section lines ("A. INTERPRETATION" or all capitals) in bold; numbered lines hang under their number
    const tl = lines(terms);
    if (tl.length) {
      room(z(40)); y -= z(6);
      for (const ln of tl) {
        const numbered = ln.match(/^(\d+[.)])\s+(.*)$/);
        const isHead = !numbered && (/^[A-Z][.)]\s/.test(ln) || ln === ln.toUpperCase());
        if (isHead) { room(z(20)); y -= z(3); wrap(ln, W - 2 * M, z(8), true).forEach(w => { text(w, M, y, { size: z(8), b: true }); y -= z(10); }); continue; }
        const body = numbered ? numbered[2] : ln, x = numbered ? M + z(14) : M;
        const ws = wrap(body, W - M - x, z(7.5));
        room(ws.length * z(9.5));
        if (numbered) text(numbered[1], M, y, { size: z(7.5) });
        ws.forEach(w => { text(w, x, y, { size: z(7.5) }); y -= z(9.5); });
      }
      y -= z(8);
    }
  };
  const drawBank = () => {
    const bl = lines(bank);
    if (bl.length) {
      room(z(14) + bl.length * z(9.5));   // its real height, so it stays on the page above the signature line
      text('BANK DETAILS', M, y, { size: z(8), b: true }); y -= z(11);
      for (const ln of bl) {
        // "Label: value": a wrapped value hangs under the value, not under the label; addresses break at commas
        const lv = ln.match(/^([^:]{1,24}:)\s+(.*)$/), lab = lv ? lv[1] + ' ' : '', x = M + z(14) + (lab ? width(lab, z(7.5)) : 0);
        const ws = wrapAddr(lv ? lv[2] : ln, Math.min(300, W - M - x), z(7.5));
        room(ws.length * z(9.5));
        text('•', M, y, { size: z(7.5) });
        if (lab) text(lab, M + z(14), y, { size: z(7.5) });
        ws.forEach(w => { text(w, x, y, { size: z(7.5) }); y -= z(9.5); });
      }
    }
  };

  // Page 1: the whole stay. A stay over one month (inv.months) adds a page per month: rent and that month's charges (deposit, fees).
  // 20 Nov 2026: only = a month's index downloads that month's page alone (Invoice popup > What to download)
  const multi = inv.months?.length > 1, one = multi && only != null && inv.months[only] ? only : null;
  if (one == null) {
    newPage();
    drawTop('');
    drawParticulars();
    drawRent('Rent & Terms', multi ? [...inv.terms, ['Monthly rent', money(inv.monthlyRent)]] : inv.terms, inv.amounts, inv.total, multi ? 'Total for the stay' : 'Total');
    drawTerms();
    drawBank();
  }
  if (multi) inv.months.forEach((m, i) => {
    if (one != null && i !== one) return;
    newPage();
    drawTop(`${m.label} of ${inv.months.length}`);
    drawParticulars();
    // 23 Nov 2026: a part month with a fee added into its rent shows the days only (the rent is no longer just rent / 30 x days)
    drawRent(`${m.label}`, [['Period', span(m.from, m.to)], ...(m.days ? [['Days', m.folded ? `${m.days}` : `${m.days} (monthly rent / 30 x days)`]] : [])], m.amounts, m.total, `Total for ${m.label.toLowerCase()}`);
    drawTerms();   // 20 Nov 2026 (Khairul): month pages carry the full T&Cs too
    drawBank();
  });
  const expected = one != null ? 1 : 1 + (multi ? inv.months.length : 0);
  if (dry) return { fits: count === expected };
  // 20 Nov 2026: a signature line at the bottom right of every page, with the computer-generated note in bold under it
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    const lw = 200, x0 = W - M - lw;
    page.drawRectangle({ x: x0, y: 36, width: lw, height: 0.7, color: lib.rgb(...INK) });
    text(SIGN_NOTE, x0 + lw / 2, 26, { size: 7.5, b: true, align: 'center' });
    if (pages.length > 1) text(`Page ${i + 1} of ${pages.length}`, M, 26, { size: 7.5, color: GREY });
  });
  return { pdf, fits: pages.length === expected };
}

export const invoiceFileName = (inv, bookingNo = '', only = null) => {
  const name = inv.tenant.find(([l]) => l === 'Name')?.[1] || '', part = only != null && inv.months?.[only] ? inv.months[only].label : '';
  return `Invoice ${[bookingNo, name, part].filter(Boolean).join(' ')}`.replace(/[\\/:*?"<>|]+/g, '').trim() + '.pdf';
};
