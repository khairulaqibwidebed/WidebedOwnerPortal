// Building photos fetched ahead of the cards (My units), so cards and photos appear together.
import { fileUrl } from '@/lib/api.js';

const ready = new Map();   // propertyId -> { url, at }
// The address of a photo fetched in the last 5 minutes, or '' (older ones are asked again: the sign-in token in it runs out)
export function readyPhoto(id) { const p = ready.get(id); return p && Date.now() - p.at < 300000 ? p.url : ''; }

function fetchOne(id) {
  return fileUrl('property', id, 'photo').then(url => new Promise(done => {
    const img = new Image();
    img.onload = () => { ready.set(id, { url, at: Date.now() }); (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(done); };
    img.onerror = done;
    img.src = url;
  })).catch(() => {});
}
// Resolves when every building photo has arrived (or failed), and after `max` ms at the latest, so a slow photo never holds the page
export function preloadPhotos(units, max = 6000) {
  const ids = [...new Set(units.filter(u => u.hasPhoto && u.propertyId).map(u => u.propertyId))].filter(id => !readyPhoto(id));
  if (!ids.length) return Promise.resolve();
  return Promise.race([Promise.all(ids.map(fetchOne)), new Promise(done => setTimeout(done, max))]);
}
