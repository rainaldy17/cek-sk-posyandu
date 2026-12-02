// Ubah fixture .txt menjadi PDF A4 (PDF hasil ketik). node tools/txt2pdf.cjs in.txt out.pdf
// Lampiran (mulai baris "LAMPIRAN") dimulai di halaman baru.
const { chromium } = require('playwright');
const fs = require('fs');
const [, , inp, out] = process.argv;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const t = fs.readFileSync(inp, 'utf8');
  const i = t.indexOf('\nLAMPIRAN');
  const parts = i > 0 ? [t.slice(0, i), t.slice(i + 1)] : [t];
  const pre = (s, k) => `<pre style="font:13pt/1.45 'DejaVu Serif',serif;white-space:pre-wrap;margin:0;${k ? 'break-before:page' : ''}">${esc(s)}</pre>`;
  await p.setContent(parts.map(pre).join(''));
  await p.pdf({ path: out, format: 'A4', margin: { top: '2cm', bottom: '2cm', left: '2.5cm', right: '2cm' } });
  await b.close();
})();
