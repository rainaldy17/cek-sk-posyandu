// OCR contoh PDF/foto di Node (tesseract.js) lalu jalankan cekSK.
// Pakai: node tests/ocr-node.mjs [file.pdf|file.jpg ...]
// Tanpa argumen: semua PDF di samples/ + contoh scan di tests/fixtures/.
// Opsi (env): JENIS=tp|pengurus  KEC=Cisoka  DESA=Carenang  POSYANDU="Mawar 1"
// Butuh pdftoppm (poppler-utils) untuk mengubah halaman PDF jadi gambar.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createWorker } from 'tesseract.js';
import { cekSK } from '../rules.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const wilayah = JSON.parse(fs.readFileSync(path.join(root, 'wilayah.json'), 'utf8'));
let files = process.argv.slice(2);
if (!files.length) {
  const s = path.join(root, 'samples');
  if (fs.existsSync(s)) files.push(...fs.readdirSync(s).filter(f => /\.(pdf|jpe?g|png)$/i.test(f)).map(f => path.join(s, f)));
  files.push(path.join(root, 'tests/fixtures/01-pengurus-scan.pdf'));
}
const kec = process.env.KEC || 'Cisoka', desa = process.env.DESA || 'Carenang';
const d = (wilayah[kec] || []).find(x => x[0] === desa) || [desa, 'desa'];
const opt = { jenis: process.env.JENIS || 'pengurus', kec, desa, kel: d[1] === 'kel', posyandu: process.env.POSYANDU || 'Mawar 1', wilayah };

const worker = await createWorker('ind', 1, { langPath: path.join(root, 'vendor/lang'), gzip: true, cacheMethod: 'none' });
await worker.setParameters({ preserve_interword_spaces: '1' });

for (const f of files) {
  const t0 = Date.now();
  let imgs = [f];
  let tmp = null;
  if (/\.pdf$/i.test(f)) {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ceksk-'));
    execFileSync('pdftoppm', ['-r', '200', '-gray', '-png', f, path.join(tmp, 'p')]);
    imgs = fs.readdirSync(tmp).sort().map(x => path.join(tmp, x));
  }
  const teks = [];
  const confs = [];
  for (const im of imgs) {
    const { data } = await worker.recognize(im);
    teks.push(data.text); confs.push(Math.round(data.confidence));
  }
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  const R = cekSK(teks.join('\n\n'), opt);
  const n = l => R.filter(r => r.lvl === l).length;
  console.log(`\n=== ${path.relative(root, f)} — ${imgs.length} halaman, confidence ${confs.join('/')}, ${((Date.now() - t0) / 1000).toFixed(1)} dtk`);
  console.log(`    error ${n('err')}, warning ${n('warn')}, info ${n('info')}, ok ${n('ok')}`);
  for (const r of R.filter(r => r.lvl === 'err' || r.lvl === 'warn')) console.log(`    [${r.lvl}] ${r.judul}${r.ket ? ' — ' + r.ket.slice(0, 140) : ''}`);
  if (process.env.TEKS) console.log(teks.join('\n---\n'));
}
await worker.terminate();
