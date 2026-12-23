// The pages of a PDF as pictures. Browsers can show a PDF but don't let a page look inside, so this fetches Mozilla's PDF
// reader (pdf.js, Apache 2.0) the first time one is dropped: one exact version, checked against its fingerprint before it
// runs. The PDF itself is read here and goes nowhere.
const AT = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/';
const PARTS = [
  ['legacy/build/pdf.min.mjs', 'sha384-8Nzt4NtLKsO5Ksqwrdc+JzLh0297H8590bi0lcBPKcMRxReio/DNZsRsiBMZydqe'],
  ['legacy/build/pdf.worker.min.mjs', 'sha384-h2OX4gf3I6e1sZFfB/7wpAKzqaygzUba1e7GWT5x1gZqWrNDRIrSERQHlEFPSfu+'],
];
// Illustrator puts a PDF inside its own files.
export const isPdf = (f) => /\.(pdf|ai)$/i.test(f.name) || f.type === 'application/pdf';
export const MOST_PAGES = 200;
/** Safari, on a page opened from a file. */
export const noBlob = () => location.protocol === 'file:' && /AppleWebKit/.test(navigator.userAgent) && !/Chrom/.test(navigator.userAgent);
let lib = null;
async function reader() {
  if (lib) return lib;
  let urls;
  try { urls = await Promise.all(PARTS.map(async ([p, integrity]) => { const r = await fetch(AT + p, { integrity, referrerPolicy: 'no-referrer', credentials: 'omit' }); if (!r.ok) throw new Error(String(r.status)); const bytes = await r.arrayBuffer(); return { bytes, url: URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' })) }; })); } catch { throw new Error('To read a PDF, this page fetches Mozilla\'s PDF reader from the internet, and it could not. Your file is not sent. Try again online, or export the pages as PNG.'); }
  let got; // Safari takes no module from a blob: address on a page opened from a file, but does from a data: one
  try { if (noBlob()) throw 0; got = await import(urls[0].url); got.GlobalWorkerOptions.workerSrc = urls[1].url; } catch {
    const inline = ({ bytes }) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(new Blob([bytes], { type: 'text/javascript' })); });
    got = await import(await inline(urls[0])); globalThis.pdfjsWorker = await import(await inline(urls[1])); // reads in the page itself
  }
  return (lib = got);
}
/** How large to draw a page: sharp enough to read and zoom, 1,600 pixels on its short side at most and 2,800 on its long one. */
export const drawScale = (w, h) => Math.min(3, 1600 / Math.min(w, h), 2800 / Math.max(w, h));
/** Every page as a picture file, "page 01.png" and on: { files, left } with how many pages were left out. */
export async function pdfPages(file, { most = MOST_PAGES, onStep = () => {} } = {}) {
  const pdfjs = await reader(), job = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: `${AT}cmaps/`, cMapPacked: true, standardFontDataUrl: `${AT}standard_fonts/`, wasmUrl: `${AT}wasm/`, iccUrl: `${AT}iccs/` });
  let doc;
  try { doc = await job.promise; } catch (e) { throw new Error(/\.ai$/i.test(file.name) ? 'There is no picture in this Illustrator file. Save it with "Create PDF Compatible File" on, or export it as SVG.' : e?.name === 'PasswordException' ? 'This PDF needs a password. Save a copy without one, then drop that.' : 'This PDF could not be read. Export its pages as PNG.'); }
  const n = Math.min(doc.numPages, most), files = [], wide = String(doc.numPages).length;
  try {
    for (let i = 1; i <= n; i++) {
      onStep(i, n);
      const page = await doc.getPage(i), base = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: drawScale(base.width, base.height) }), canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: '#ffffff' }).promise;
      const blob = (type, q) => new Promise((ok) => canvas.toBlob(ok, type, q));
      let b = await blob('image/png');
      if (b.size > 600e3) { const s = [await blob('image/webp', 0.9), await blob('image/jpeg', 0.9)].filter((x) => x && x.type !== 'image/png').sort((x, y) => x.size - y.size)[0]; if (s && s.size < b.size) b = s; } // photos; lines and letters stay sharp as PNG
      files.push(new File([b], `page ${String(i).padStart(wide, '0')}.${{ 'image/png': 'png', 'image/webp': 'webp' }[b.type] || 'jpg'}`, { type: b.type }));
      page.cleanup(); canvas.width = canvas.height = 0;
    }
  } finally { job.destroy(); }
  return { files, left: doc.numPages - n };
}
