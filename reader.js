// Membaca teks dari file SK di perangkat pengguna (tanpa server).
// PDF → teks bawaan (pdf.js); kalau kosong → OCR. Word (.docx) → mammoth. Foto → OCR.

const BASE = new URL('./', import.meta.url);
const url = p => new URL(p, BASE).href;

const MIN_HURUF_PDF = 200;

let pdfjsP = null;
function pdfjs() {
  if (!pdfjsP) {
    pdfjsP = import('./vendor/pdfjs/pdf.min.mjs').then(lib => {
      lib.GlobalWorkerOptions.workerSrc = url('vendor/pdfjs/pdf.worker.min.mjs');
      return lib;
    });
  }
  return pdfjsP;
}

function loadScript(src, globalName) {
  if (globalThis[globalName]) return Promise.resolve(globalThis[globalName]);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => res(globalThis[globalName]);
    s.onerror = () => rej(new Error('Gagal memuat ' + src));
    document.head.appendChild(s);
  });
}

// ---------- OCR (Tesseract.js v5), worker dibuat sekali lalu dipakai ulang ----------
let workerP = null;
let ocrLog = null;
export let bahasaOCR = null;

async function ocrWorker() {
  if (workerP) return workerP;
  workerP = (async () => {
    const Tesseract = await loadScript(url('vendor/tesseract/tesseract.min.js'), 'Tesseract');
    const opsi = {
      workerPath: url('vendor/tesseract/worker.min.js'),
      corePath: url('vendor/tesseract/core/'),
      langPath: url('vendor/lang/'),
      gzip: true,
      workerBlobURL: false,
      cacheMethod: 'none', // data bahasa di-cache oleh service worker
      logger: m => ocrLog && ocrLog(m),
      errorHandler: () => {},
    };
    for (const lang of ['ind', 'eng']) {
      try {
        const w = await Tesseract.createWorker(lang, 1, opsi);
        await w.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '3' });
        bahasaOCR = lang;
        return w;
      } catch (e) {
        console.warn('Bahasa OCR ' + lang + ' gagal dimuat', e);
      }
    }
    throw new Error('Mesin OCR gagal dimuat. Periksa koneksi internet untuk pemakaian pertama, lalu coba lagi.');
  })();
  workerP.catch(() => { workerP = null; });
  return workerP;
}

/** Grayscale → naikkan kontras → threshold Otsu. */
export function praproses(src) {
  const MAX = 2600;
  const sc = Math.min(1, MAX / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * sc);
  c.height = Math.round(src.height * sc);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data, n = d.length / 4;
  const g = new Uint8ClampedArray(n);
  const hist = new Uint32Array(256);
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    const v = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0;
    g[j] = v; hist[v]++;
  }
  // kontras: regangkan persentil 1%–99%
  let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.01) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.01) { hi = v; break; } }
  const span = Math.max(1, hi - lo);
  const h2 = new Uint32Array(256);
  for (let j = 0; j < n; j++) { const v = Math.max(0, Math.min(255, ((g[j] - lo) * 255 / span) | 0)); g[j] = v; h2[v]++; }
  // Otsu
  let sum = 0; for (let v = 0; v < 256; v++) sum += v * h2[v];
  let sumB = 0, wB = 0, best = 0, th = 128;
  for (let v = 0; v < 256; v++) {
    wB += h2[v]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sumB += v * h2[v];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; th = v; }
  }
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    const v = g[j] > th ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function putar(src, deg) {
  const c = document.createElement('canvas');
  const tukar = deg === 90 || deg === 270;
  c.width = tukar ? src.height : src.width;
  c.height = tukar ? src.width : src.height;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(deg * Math.PI / 180);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

const huruf = s => (String(s).match(/[A-Za-z]/g) || []).length;

/** OCR satu canvas; kalau hasilnya jelek, coba juga 90°/180°/270° dan pilih confidence tertinggi. */
async function ocrCanvas(canvas, onProg) {
  const w = await ocrWorker();
  const bersih = praproses(canvas);
  ocrLog = m => { if (m.status === 'recognizing text' && onProg) onProg(m.progress); };
  try {
    let r = (await w.recognize(bersih)).data;
    let best = { text: r.text, conf: r.confidence, deg: 0 };
    if (r.confidence < 60 || huruf(r.text) < 150) {
      for (const deg of [90, 180, 270]) {
        const rc = putar(bersih, deg);
        r = (await w.recognize(rc)).data;
        rc.width = rc.height = 0;
        if (r.confidence > best.conf) best = { text: r.text, conf: r.confidence, deg };
      }
    }
    return best;
  } finally {
    ocrLog = null;
    bersih.width = bersih.height = 0;
  }
}

// ---------- Jenis file ----------
export function jenisFile(f) {
  const n = (f.name || '').toLowerCase();
  if (n.endsWith('.pdf') || f.type === 'application/pdf') return 'pdf';
  if (n.endsWith('.docx') || f.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  if (n.endsWith('.doc') || f.type === 'application/msword') return 'doc';
  if (/\.(jpe?g|png|webp|heic|heif)$/.test(n) || /^image\//.test(f.type)) return 'img';
  return 'lain';
}

async function teksPdfHalaman(page) {
  const tc = await page.getTextContent();
  let out = '', prev = null;
  for (const it of tc.items) {
    if (!('str' in it)) continue;
    const x = it.transform[4], y = it.transform[5];
    const fs = Math.hypot(it.transform[0], it.transform[1]) || 10;
    if (prev) {
      if (Math.abs(y - prev.y) > fs * 0.5) { if (!out.endsWith('\n')) out += '\n'; }
      else if (x - prev.end > fs * 0.15 && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' ';
    }
    out += it.str;
    if (it.hasEOL) out += '\n';
    prev = { y, end: x + (it.width || 0) };
  }
  return out;
}

async function gambarKeCanvas(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    bmp = await new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('Foto tidak bisa dibuka. Pakai format JPG atau PNG.'));
      im.src = URL.createObjectURL(file);
    });
  }
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  c.getContext('2d').drawImage(bmp, 0, 0);
  if (bmp.close) bmp.close();
  if (bmp.src) URL.revokeObjectURL(bmp.src);
  return c;
}

/** Hitung jumlah "halaman" untuk progress. */
export async function hitungHalaman(files) {
  let total = 0;
  const info = [];
  for (const f of files) {
    const j = jenisFile(f);
    if (j === 'pdf') {
      const lib = await pdfjs();
      const doc = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
      info.push({ f, j, doc, n: doc.numPages });
      total += doc.numPages;
    } else { info.push({ f, j, n: 1 }); total += 1; }
  }
  return { info, total };
}

/**
 * Baca semua file. progress(teks, persen).
 * Hasil: { teks, sumber:[{nama, cara}], draft:boolean, ocr:boolean }
 */
export async function bacaSemua(files, progress) {
  const { info, total } = await hitungHalaman(files);
  const bagian = [];
  const sumber = [];
  let hal = 0, draft = false, ocr = false;
  const lapor = (sub = 0) => progress('Membaca halaman ' + Math.min(hal + 1, total) + ' dari ' + total + '…', (hal + sub) / total);

  for (const it of info) {
    if (it.j === 'docx') {
      lapor();
      const mammoth = await loadScript(url('vendor/mammoth.browser.min.js'), 'mammoth');
      const r = await mammoth.extractRawText({ arrayBuffer: await it.f.arrayBuffer() });
      bagian.push(r.value);
      sumber.push({ nama: it.f.name, cara: 'dibaca dari Word' });
      draft = true; hal++;
    } else if (it.j === 'pdf') {
      const cara = new Set();
      for (let p = 1; p <= it.n; p++) {
        lapor();
        const page = await it.doc.getPage(p);
        const t = await teksPdfHalaman(page);
        if (huruf(t) >= MIN_HURUF_PDF) {
          bagian.push(t); cara.add('teks');
        } else {
          const vp = page.getViewport({ scale: 2 });
          const c = document.createElement('canvas');
          c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const r = await ocrCanvas(c, s => lapor(s));
          c.width = c.height = 0;
          bagian.push(r.text); cara.add('ocr'); ocr = true;
        }
        page.cleanup();
        hal++;
      }
      await it.doc.destroy();
      if (cara.has('teks')) draft = true;
      sumber.push({ nama: it.f.name, cara: cara.has('ocr') && cara.has('teks') ? 'dibaca dari teks PDF dan OCR (scan)' : cara.has('ocr') ? 'dibaca lewat OCR (scan)' : 'dibaca dari teks PDF' });
    } else if (it.j === 'img') {
      lapor();
      const c = await gambarKeCanvas(it.f);
      const r = await ocrCanvas(c, s => lapor(s));
      c.width = c.height = 0;
      bagian.push(r.text); ocr = true;
      sumber.push({ nama: it.f.name, cara: 'dibaca lewat OCR (scan)' + (r.deg ? ', diputar ' + r.deg + '°' : '') });
      hal++;
    }
  }
  progress('Mengecek isi SK…', 1);
  return { teks: bagian.join('\n\n'), sumber, draft, ocr };
}
