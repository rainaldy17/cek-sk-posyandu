// Tes browser (Playwright): HP 390×844 dan laptop 1366×768.
// Jalankan: node tests/e2e.cjs   (butuh playwright + chromium)
// Screenshot disimpan di tests/screenshots/.
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FX = path.join(ROOT, 'tests/fixtures');
const OUT = path.join(ROOT, 'tests/screenshots');
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.gz': 'application/gzip', '.wasm': 'application/wasm' };

// Server statis di bawah /cek-sk-posyandu/ (meniru GitHub Pages)
const server = http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (!u.startsWith('/cek-sk-posyandu/')) { res.writeHead(404); return res.end(); }
  u = u.slice('/cek-sk-posyandu'.length);
  if (u.endsWith('/')) u += 'index.html';
  const f = path.join(ROOT, u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const skenario = [
  { nama: 'hp-foto-scan', vp: 'hp', files: ['01-foto-hal1.jpg', '01-foto-hal2.jpg', '01-foto-hal3.jpg'], harap: 'Siap dikirim', cara: /OCR/ },
  { nama: 'hp-word', vp: 'hp', files: ['11-pengurus-benar.docx'], harap: 'Siap dikirim', cara: /Word/ },
  { nama: 'laptop-pdf-scan', vp: 'laptop', files: ['01-pengurus-scan.pdf'], harap: 'Siap dikirim', cara: /OCR/ },
  { nama: 'laptop-pdf-teks', vp: 'laptop', files: ['01-pengurus-teks.pdf'], harap: 'Siap dikirim', cara: /teks PDF/ },
  { nama: 'hp-sk-salah', vp: 'hp', files: ['13-banyak-salah.pdf'], harap: 'Perlu diperbaiki', cara: /teks PDF/ },
  { nama: 'laptop-tolak-doc', vp: 'laptop', tolak: true },
];

(async () => {
  await new Promise(r => server.listen(0, r));
  const BASE = `http://localhost:${server.address().port}/cek-sk-posyandu/`;
  const browser = await chromium.launch();
  let gagal = 0;
  const cek = (ok, t) => { console.log((ok ? '  ✔ ' : '  ✘ ') + t); if (!ok) gagal++; };

  for (const s of skenario) {
    console.log('\n# ' + s.nama);
    const ctx = await browser.newContext(s.vp === 'hp'
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: devices['Pixel 7'].userAgent }
      : { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errs = [];
    const luar = [];
    page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    page.on('pageerror', e => errs.push(String(e)));
    page.on('request', r => { if (!r.url().startsWith(BASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) luar.push(r.url()); });

    await page.goto(BASE);
    await page.waitForSelector('#kec option:nth-child(2)', { state: 'attached' });
    if (s.nama === 'hp-foto-scan') await page.screenshot({ path: path.join(OUT, 'hp-awal.png'), fullPage: true });
    if (s.nama === 'laptop-pdf-scan') await page.screenshot({ path: path.join(OUT, 'laptop-awal.png'), fullPage: true });
    // Alur otomatis: TIDAK memilih jenis/kecamatan/desa/posyandu, cukup unggah file

    if (s.tolak) {
      // file tidak didukung & .doc harus ditolak dengan pesan
      await page.setInputFiles('#file', [{ name: 'sk-lama.doc', mimeType: 'application/msword', buffer: Buffer.from('x') }]);
      const msg = await page.textContent('#fileMsg');
      cek(/Simpan ulang sebagai \.docx atau PDF/.test(msg), 'file .doc ditolak: ' + msg.trim().slice(0, 80));
      await page.screenshot({ path: path.join(OUT, s.nama + '-doc.png'), fullPage: false });
    } else {
      await page.setInputFiles('#file', s.files.map(f => path.join(FX, f)));
      const t0 = Date.now();
      await page.click('#btnCek');
      await page.waitForSelector('#hasil:not([hidden])', { timeout: 300000 });
      const status = (await page.textContent('#ringkasan h2')).trim();
      const sumber = await page.textContent('#sumber');
      const temuan = await page.$$eval('#temuan li', ls => ls.map(l => l.className + ': ' + l.querySelector('.t').textContent.trim()));
      console.log(`  status: ${status} (${((Date.now() - t0) / 1000).toFixed(1)} dtk)`);
      temuan.filter(t => /^(err|warn)/.test(t)).forEach(t => console.log('    ' + t));
      cek(status.includes(s.harap), 'status "' + s.harap + '"');
      const det = (await page.textContent('#terdeteksi')).replace(/\s+/g, ' ');
      cek(/SK Kepengurusan Posyandu · Desa Carenang, Kec\. Cisoka · Posyandu Mawar 1/.test(det), 'terdeteksi otomatis: ' + det.trim().slice(0, 110));
      cek(s.cara.test(sumber), 'sumber teks: ' + sumber.replace(/\s+/g, ' ').trim().slice(0, 110));
      if (/Word|teks PDF/.test(sumber)) cek(/Ini file draf/.test(sumber), 'info file draf tampil');
      // tombol WhatsApp membuka wa.me dengan teks ringkas (window.open distub agar tidak membuka situs luar saat tes)
      await page.evaluate(() => { window.__wa = null; window.open = u => { window.__wa = u; return null; }; });
      await page.click('#btnWA');
      const wa = await page.evaluate(() => window.__wa);
      cek(!!wa && wa.startsWith('https://wa.me/?text=') && decodeURIComponent(wa).includes('Hasil Cek SK Posyandu') && decodeURIComponent(wa).includes('Carenang'), 'tombol WhatsApp → wa.me dengan ringkasan');
      await page.screenshot({ path: path.join(OUT, s.nama + '.png'), fullPage: true });
      if (s.nama === 'laptop-pdf-scan') {
        // Ubah data: ganti nama Posyandu → cek ulang tanpa membaca file lagi (instan)
        await page.click('#btnUbah');
        cek(await page.$eval('#posyandu', e => e.value) === 'Mawar 1', 'form Ubah terisi hasil deteksi');
        await page.fill('#posyandu', 'Mawar 2');
        const t1 = Date.now();
        await page.click('#btnCek');
        await page.waitForSelector('#hasil:not([hidden])');
        const dt = Date.now() - t1;
        const t = await page.textContent('#temuan');
        cek(/Nama Posyandu "Mawar 2" tidak ditemukan/.test(t) && dt < 3000, 'cek ulang setelah Ubah tanpa OCR ulang (' + dt + ' ms)');
        await page.screenshot({ path: path.join(OUT, 'laptop-ubah.png'), fullPage: false });
      }
    }

    if (s.nama === 'hp-word') {
      // offline: setelah dibuka sekali, halaman tetap bisa dimuat tanpa jaringan
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(async () => (await caches.keys()).length > 0 && (await (await caches.open((await caches.keys())[0])).keys()).length > 20, null, { timeout: 60000 });
      await page.reload(); // pastikan dikontrol SW
      await ctx.setOffline(true);
      await page.reload();
      const ok = await page.waitForSelector('#kec option:nth-child(2)', { state: 'attached', timeout: 10000 }).then(() => true).catch(() => false);
      cek(ok, 'bisa dibuka saat offline');
      const sv = await page.evaluate(() => localStorage.getItem('ceksk.wilayah'));
      cek(/Cisoka/.test(sv) && /Carenang/.test(sv), 'wilayah terakhir diingat (petunjuk deteksi): ' + sv);
      cek(await page.$eval('#kec', e => e.value) === '', 'isian tetap "Otomatis" saat dibuka lagi');
      await ctx.setOffline(false);
    }
    cek(errs.length === 0, 'tidak ada error di console' + (errs.length ? ': ' + errs.join(' | ') : ''));
    cek(luar.length === 0, 'tidak ada permintaan ke server lain' + (luar.length ? ': ' + luar.join(', ') : ''));
    await ctx.close();
  }
  await browser.close();
  server.close();
  console.log(gagal ? `\n${gagal} pengecekan GAGAL` : '\nSemua tes browser lulus ✔');
  process.exit(gagal ? 1 : 0);
})();
