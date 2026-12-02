// Membuat ikon PNG dari SVG (centang hijau di atas dokumen). Jalankan: node tools/make-icons.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const svg = (pad, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<rect width="512" height="512" rx="${bg === 'round' ? 112 : 0}" fill="#0d7a4f"/>
<g transform="translate(256 256) scale(${pad}) translate(-256 -256)">
<path d="M150 88h160l78 78v258a24 24 0 0 1-24 24H150a24 24 0 0 1-24-24V112a24 24 0 0 1 24-24z" fill="#fff"/>
<path d="M310 88v54a24 24 0 0 0 24 24h54z" fill="#cfe8dc"/>
<rect x="166" y="150" width="110" height="18" rx="9" fill="#cfe8dc"/>
<rect x="166" y="192" width="170" height="18" rx="9" fill="#cfe8dc"/>
<rect x="166" y="234" width="150" height="18" rx="9" fill="#cfe8dc"/>
<circle cx="330" cy="352" r="92" fill="#f2b43c"/>
<path d="M286 352l30 30 58-62" fill="none" stroke="#0d7a4f" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
</g></svg>`;
fs.writeFileSync('icons/icon.svg', svg(0.9, 'round'));
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  for (const [name, size, pad, bg] of [['icon-192', 192, 0.9, 'round'], ['icon-512', 512, 0.9, 'round'], ['icon-maskable-512', 512, 0.72, 'square'], ['apple-touch-icon', 180, 0.82, 'square']]) {
    await p.setViewportSize({ width: size, height: size });
    await p.setContent(`<style>html,body{margin:0;background:transparent}</style><img style="display:block;width:${size}px;height:${size}px" src="data:image/svg+xml;base64,${Buffer.from(svg(pad, bg)).toString('base64')}">`);
    await p.screenshot({ path: `icons/${name}.png`, omitBackground: true });
  }
  await b.close();
})();
