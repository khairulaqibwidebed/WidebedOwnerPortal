// Tenant portal "How to check in" (10 Dec 2026, Khairul). The guide is written in the PMS (Portfolio > Properties >
// Check-in guide): checkInGuides/{unitId} replaces checkInGuides/{propertyId} for that unit. Files are shown through
// signed 2-hour links to api/file.js (k=checkin). A link is only ever made for a file listed in this tenant's own guide.
import { createHmac } from 'node:crypto';
import { pms, getDoc } from './_lib.js';

const HOURS = 2;
export const signGuideFile = (fileId, exp) => createHmac('sha256', process.env.TENANT_SESSION_SECRET || '').update(`checkin-file:${fileId}:${exp}`).digest('base64url').slice(0, 32);

export async function checkInInfo(b) {
  const own = b.unitId ? await getDoc(pms(), `checkInGuides/${encodeURIComponent(b.unitId)}`) : null;
  const guide = own || (b.propertyId ? await getDoc(pms(), `checkInGuides/${encodeURIComponent(b.propertyId)}`) : null);
  const exp = (Math.floor(Date.now() / 3600000) + HOURS) * 3600000;
  const file = f => (f && /^[A-Za-z0-9_-]{10,80}$/.test(f.fileId || '') ? { name: f.name || 'file', mimeType: f.mimeType || '',
    url: `/api/file?k=checkin&f=${f.fileId}&e=${exp}&s=${signGuideFile(f.fileId, exp)}` } : null);
  return { steps: (guide?.steps || []).map(s => ({ title: s.title || '', text: s.text || '', link: /^https:\/\//i.test(s.link || '') ? s.link : '',
    images: (s.images || []).map(file).filter(Boolean), video: file(s.video) })) };
}
