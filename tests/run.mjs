// Tes aturan cek SK. Jalankan: node tests/run.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { cekSK, normNomor, deteksi } from '../rules.js';

const require = createRequire(import.meta.url);
const dir = new URL('./fixtures/', import.meta.url);
const wilayah = JSON.parse(fs.readFileSync(new URL('../wilayah.json', import.meta.url), 'utf8'));
const base = { kec: 'Cisoka', desa: 'Carenang', kel: false, wilayah };
const P = { ...base, jenis: 'pengurus', posyandu: 'Mawar 1' };
const TP = { ...base, jenis: 'tp' };

const cases = [
  { no: 1, file: '01-pengurus-benar.txt', opt: P, noErr: true, noWarn: true },
  { no: 2, file: '02-pengurus-tanpa-kader.txt', opt: P, noErr: true, warn: /kader/i },
  { no: 3, file: '03-nomor-beda.txt', opt: P, err: /nomor SK tidak sama/i },
  { no: 4, file: '04-nomor-ocr-xi1.txt', opt: P, noErr: true, notMatch: /nomor SK tidak sama|Tanggal di SK tidak sama|Nama Posyandu/i }, // juga "Ngvember" dan "MAWAR I"
  { no: 5, file: '05-cabut-tim-pembina.txt', opt: P, err: /dicabut salah jenis/i },
  { no: 6, file: '06-tabel-dan-dan.txt', opt: P, noErr: true, notMatch: /Kata dobel/i },
  { no: 7, file: '07-kenanga-2.txt', opt: { ...P, posyandu: 'Kenanga 2' }, noErr: true, notMatch: /Nama Posyandu/i, ok: /Nama Posyandu konsisten/ },
  { no: 8, file: '08-rangkap-jabatan.txt', opt: P, err: /Rangkap jabatan: .*SITI AMINAH/i },
  { no: 9, file: '09-bidang-gabung.txt', opt: P, noErr: true, info: /digabung \(diperbolehkan\)/, ok: /6 SPM lengkap/ },
  { no: 10, file: '10-tp-judul-salah.txt', opt: TP, err: /Judul SK Tim Pembina tidak sesuai/ },
  { no: 11, file: '11-pengurus-benar.docx', opt: P, noErr: true, docx: true, info: /Pekerjaan Umum dan Perumahan.*digabung/ },
  { no: 12, file: '12-tp-benar.txt', opt: TP, noErr: true, noWarn: true },
  // Tambahan: SK dengan banyak kesalahan — semua harus terdeteksi
  { no: 13, file: '13-banyak-salah.txt', opt: P, all: [
    ['err', /Nama Posyandu tidak konsisten/], ['err', /Tanggal di SK tidak sama/], ['err', /nama desa\/kelurahan lain.*Caringin/],
    ['warn', /Kepmendagri 100\.3-2834/], ['warn', /PP 43\/2014/], ['warn', /Masa bakti berbeda/], ['warn', /Bendahara/],
    ['err', /Ketua bidang belum lengkap \(5 dari 6\)/], ['err', /Diktum biaya/], ['warn', /Kata dobel.*mengelola/],
  ] },
  { no: 14, file: '12-tp-benar.txt', opt: { ...base, desa: 'Bunder', kec: 'Cikupa', kel: true, jenis: 'tp' }, all: [
    ['err', /Kepala SK tidak sesuai/], ['warn', /kop kelurahan/], ['err', /nama desa\/kelurahan lain.*Carenang/],
  ] },
  { no: 15, file: '01-pengurus-benar.txt', opt: TP, all: [['err', /Jenis SK tertukar/], ['err', /Judul SK Tim Pembina/]] },
];

let gagal = 0;
const tulis = (ok, label, detail) => { console.log((ok ? '  ✔ ' : '  ✘ ') + label + (ok || !detail ? '' : '\n      ' + detail)); if (!ok) gagal++; };

// Unit: normalisasi nomor
console.log('Normalisasi nomor SK');
tulis(normNomor('188/12/Ds.Crp/XI1/2026') === normNomor('188/12/Ds.Crp/XI/2026'), '"XI1" = "XI"');
tulis(normNomor('188/12/Ds.Crp/X1/2026') === normNomor('188/12/Ds.Crp/XI/2026'), '"X1" = "XI"');
tulis(normNomor('188 / 12 / Ds. Crp / XI / 2O26') === normNomor('188/12/Ds.Crp/XI/2026'), 'spasi, titik, O→0');
tulis(normNomor('188/12/Ds.Crp/XI/2026') !== normNomor('188/13/Ds.Crp/XI/2026'), '12 ≠ 13');

// Unit: rules.js juga bisa di-require (CommonJS)
try { tulis(typeof require('../rules.js').cekSK === 'function', 'rules.js bisa di-require() di Node'); }
catch (e) { tulis(false, 'rules.js bisa di-require() di Node', e.message); }

// Deteksi otomatis jenis SK, wilayah, dan nama Posyandu dari isi SK
console.log('\nDeteksi otomatis');
{
  const b = fs.readFileSync(new URL('01-pengurus-benar.txt', dir), 'utf8');
  const ganti = (desa, kec, kel) => {
    let t = b.replace(/CARENANG/g, desa.toUpperCase()).replace(/Carenang/g, desa).replace(/CISOKA/g, kec.toUpperCase());
    if (kel) t = t.replace(/KEPALA DESA/g, 'LURAH').replace(/Kepala Desa/g, 'Lurah').replace(/\bDESA\b/g, 'KELURAHAN').replace(/\bDesa\b/g, 'Kelurahan').replace(/APBDesa [A-Za-z ]+\./, 'APBD Kabupaten Tangerang.');
    return t;
  };
  const kasus = [
    ['SK Kepengurusan Carenang', b, { jenis: 'pengurus', kec: 'Cisoka', desa: 'Carenang', kel: false, posyandu: 'Mawar 1' }],
    ['SK TP Carenang', fs.readFileSync(new URL('12-tp-benar.txt', dir), 'utf8'), { jenis: 'tp', kec: 'Cisoka', desa: 'Carenang', posyandu: null }],
    ['Desa Sukamulya (Kec. Sukamulya), bukan Kel. Sukamulya (Cikupa)', ganti('Sukamulya', 'Sukamulya', false), { kec: 'Sukamulya', desa: 'Sukamulya', kel: false }],
    ['Kel. Sukamulya (Kec. Cikupa)', ganti('Sukamulya', 'Cikupa', true), { kec: 'Cikupa', desa: 'Sukamulya', kel: true }],
    ['Desa Caringin di Kec. Legok (ada juga di Cisoka)', ganti('Caringin', 'Legok', false), { kec: 'Legok', desa: 'Caringin' }],
    ['Desa Sentul Jaya, bukan Sentul', ganti('Sentul Jaya', 'Balaraja', false), { kec: 'Balaraja', desa: 'Sentul Jaya' }],
    ['Desa Sentul, bukan Sentul Jaya', ganti('Sentul', 'Balaraja', false), { kec: 'Balaraja', desa: 'Sentul' }],
    ['Kenanga 2', fs.readFileSync(new URL('07-kenanga-2.txt', dir), 'utf8'), { posyandu: 'Kenanga 2' }],
  ];
  for (const [label, teks, harap] of kasus) {
    const d = deteksi(teks, wilayah);
    const beda = Object.entries(harap).filter(([k, v]) => d[k] !== v);
    tulis(!beda.length, label, 'dapat ' + JSON.stringify(d));
  }
  // hasil deteksi langsung dipakai cekSK: SK benar tetap tanpa error
  for (const t of [ganti('Sukamulya', 'Cikupa', true), ganti('Caringin', 'Legok', false)]) {
    const d = deteksi(t, wilayah);
    const R = cekSK(t, { ...d, wilayah });
    tulis(!R.some(r => r.lvl === 'err'), 'cekSK dengan hasil deteksi ' + d.desa + ' tanpa error', R.filter(r => r.lvl === 'err').map(r => r.judul).join(' | '));
  }
}

for (const c of cases) {
  let text;
  if (c.docx) {
    const mammoth = require('mammoth');
    text = (await mammoth.extractRawText({ path: new URL(c.file, dir).pathname })).value;
  } else text = fs.readFileSync(new URL(c.file, dir), 'utf8');
  const R = cekSK(text, c.opt);
  if (c.docx) { const d = deteksi(text, wilayah); tulis(d.jenis === 'pengurus' && d.desa === 'Carenang' && d.posyandu === 'Mawar 1', 'deteksi otomatis dari Word', JSON.stringify(d)); }
  const by = l => R.filter(r => r.lvl === l);
  const fmt = rs => rs.map(r => `[${r.lvl}] ${r.judul}`).join(' | ') || '-';
  console.log(`\n#${c.no} ${c.file}`);
  if (c.noErr) tulis(!by('err').length, 'tanpa error', fmt(by('err')));
  if (c.noWarn) tulis(!by('warn').length, 'tanpa warning', fmt(by('warn')));
  if (c.err) tulis(by('err').some(r => c.err.test(r.judul)), 'ada error ' + c.err, fmt(R));
  if (c.warn) tulis(by('warn').some(r => c.warn.test(r.judul + ' ' + r.ket)), 'ada warning ' + c.warn, fmt(R));
  if (c.warn) tulis(!by('err').some(r => c.warn.test(r.judul)), 'bukan error ' + c.warn, fmt(by('err')));
  if (c.info) tulis(by('info').some(r => c.info.test(r.judul)), 'ada info ' + c.info, fmt(R));
  if (c.ok) tulis(by('ok').some(r => c.ok.test(r.judul)), 'ada ok ' + c.ok, fmt(R));
  if (c.notMatch) tulis(!R.some(r => r.lvl !== 'ok' && c.notMatch.test(r.judul)), 'tidak ada ' + c.notMatch, fmt(R.filter(r => c.notMatch.test(r.judul))));
  for (const [lvl, re] of c.all || []) tulis(R.some(r => r.lvl === lvl && re.test(r.judul)), `ada ${lvl} ${re}`, fmt(R));
  if (process.env.VERBOSE) console.log('    ' + fmt(R));
}

console.log(gagal ? `\n${gagal} pengecekan GAGAL` : '\nSemua tes lulus ✔');
process.exit(gagal ? 1 : 0);
