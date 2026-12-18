// Tutorial guide helpers (18 Dec 2026, from the PMS lib/tutorials.js). Pure, so they are easy to test.
// Progress entry per tutorial: { step, done, updatedAt }. step = how many steps the person has got past.

export function statusOf(entry, t) {
  const total = t.steps.length;
  if (entry?.done) return { status: 'done', step: total, total };
  const step = Math.max(0, Math.min(total - 1, Number(entry?.step) || 0));
  return { status: step > 0 ? 'progress' : 'new', step, total };
}

// The entry after the person moves past step index `index`. Never goes backwards; finished stays finished.
export function advance(entry, t, index, now = Date.now()) {
  const total = t.steps.length;
  if (entry?.done || index >= total - 1) return { step: total, done: true, updatedAt: now };
  return { step: Math.max(Number(entry?.step) || 0, index + 1), done: false, updatedAt: now };
}

// Where the tooltip goes. rect = the highlighted area {x, y, w, h} (null: middle of the screen); size = tooltip {w, h};
// vp = screen {w, h}. Below the area, else above, else right, else left, else along the bottom. arrow = px along the edge.
export function placeTooltip(rect, size, vp, gap = 14, margin = 12) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const midX = Math.max(margin, (vp.w - size.w) / 2);
  if (!rect) return { top: Math.round(Math.max(margin, (vp.h - size.h) / 2)), left: Math.round(midX), side: 'center', arrow: null };
  const fits = {
    bottom: vp.h - (rect.y + rect.h) - gap - margin >= size.h, top: rect.y - gap - margin >= size.h,
    right: vp.w - (rect.x + rect.w) - gap - margin >= size.w, left: rect.x - gap - margin >= size.w
  };
  const side = ['bottom', 'top', 'right', 'left'].find(s => fits[s]);
  if (!side) return { top: Math.round(Math.max(margin, vp.h - size.h - margin)), left: Math.round(midX), side: 'center', arrow: null };
  let top, left;
  if (side === 'top' || side === 'bottom') {
    left = clamp(rect.x + rect.w / 2 - size.w / 2, margin, Math.max(margin, vp.w - size.w - margin));
    top = side === 'bottom' ? rect.y + rect.h + gap : rect.y - gap - size.h;
  } else {
    top = clamp(rect.y + rect.h / 2 - size.h / 2, margin, Math.max(margin, vp.h - size.h - margin));
    left = side === 'right' ? rect.x + rect.w + gap : rect.x - gap - size.w;
  }
  const flat = side === 'top' || side === 'bottom';
  const arrow = clamp(flat ? rect.x + rect.w / 2 - left : rect.y + rect.h / 2 - top, 18, (flat ? size.w : size.h) - 18);
  return { top: Math.round(top), left: Math.round(left), side, arrow: Math.round(arrow) };
}
