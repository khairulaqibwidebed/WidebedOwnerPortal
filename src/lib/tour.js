// The running walkthrough and this person's tutorial progress (18 Dec 2026). Progress is kept in this browser only,
// per booking no. (tenant) or account (owner). components/tour/TourOverlay.vue does the page work.
import { reactive } from 'vue';
import { TUTORIALS } from '@/data/tutorials.js';
import { advance, statusOf } from '@/lib/tutorials.js';

export const tour = reactive({ who: '', progress: {}, asked: false, id: '', index: 0, done: false });
const KEY = who => `wb-tutorials:${who}`;

export const tutorialById = id => TUTORIALS.find(t => t.id === id) || null;
// The running tutorial shows made-up data instead of this person's own (data/sample-bills.js)
export const demoing = () => !!tutorialById(tour.id)?.demo;
export const ownerDemo = () => demoing() && tutorialById(tour.id).side === 'owner';
// Which screen of the sample page the current step is on ('' outside such a tutorial)
export const scene = () => tutorialById(tour.id)?.steps[tour.index]?.scene || '';

// Loads this person's copy (a different person on the same browser has their own)
export function useProgress(who) {
  if (!who || tour.who === who) return;
  let v = {};
  try { v = JSON.parse(localStorage.getItem(KEY(who)) || '{}') || {}; } catch { /* storage blocked: kept for this visit */ }
  Object.assign(tour, { who, progress: v.items || {}, asked: !!v.asked, id: '', index: 0, done: false });
}
function save() {
  try { localStorage.setItem(KEY(tour.who), JSON.stringify({ items: tour.progress, asked: tour.asked })); } catch { /* storage blocked */ }
}
export function markAsked() { tour.asked = true; save(); }

export function startTour(id) {
  const t = tutorialById(id);
  if (!t) return;
  const s = statusOf(tour.progress[id], t);
  Object.assign(tour, { id, index: s.status === 'progress' ? s.step : 0, done: false });
  markAsked();
}
export function nextStep() {
  const t = tutorialById(tour.id);
  if (!t || tour.done) return;
  tour.progress = { ...tour.progress, [t.id]: advance(tour.progress[t.id], t, tour.index) };
  save();
  if (tour.index < t.steps.length - 1) tour.index += 1; else tour.done = true;
}
export function backStep() { if (!tour.done && tour.index > 0) tour.index -= 1; }
export function endTour() { Object.assign(tour, { id: '', index: 0, done: false }); }
