// Photos the tenant adds (Issues, cleaning reviews): made smaller in the browser, then sent straight to a Drive upload
// the server opened. Moved here from pages/tenant/Issues.vue (8 Dec 2026) so both pages share it.
// Big phone photos are made smaller before sending (1600 px, JPEG), so they upload quickly and open inside the PMS.
// A picture this browser can't read is sent as it is.
export async function shrink(file) {
  try {
    const img = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    return blob ? new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}
// Never waits for ever: each step gives up with a message saying which one it was
export const within = (ms, what, p) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`${what} took too long. Please try again.`)), ms);
  p.then(resolve, reject).finally(() => clearTimeout(t));
});
export const put = (url, file) => new Promise((resolve, reject) => {
  const x = new XMLHttpRequest(), fail = why => () => reject(new Error(`A photo did not upload (${why}). Please try again.`));
  x.open('PUT', url);
  x.timeout = 90000;
  x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : fail(`Drive answered ${x.status}`)());
  x.onerror = fail('connection refused or lost');
  x.ontimeout = fail('it took too long');
  x.send(file);
});
