// The tenant's own proof of payment, as items for components/Viewer.vue (23 Dec 2026)
export const proofItems = files => files.map(f => ({ name: f.name, mimeType: f.mimeType, url: /^image\//.test(f.mimeType) ? f.url + '&w=1600' : f.url, download: f.url + '&dl=1' }));
