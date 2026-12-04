// Which replies have been opened, on this device (tenant Issues and its chat page)
const KEY = 'wb-issue-seen';
export const readSeen = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
export function markSeen(t) {
  if (!t?.requestId) return;
  try { localStorage.setItem(KEY, JSON.stringify({ ...readSeen(), [t.requestId]: t.chatAt })); } catch { /* the "New reply" tag just shows again */ }
}
