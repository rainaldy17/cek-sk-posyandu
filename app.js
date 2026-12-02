import { cekSK } from './rules.js';
import { bacaSemua, jenisFile } from './reader.js';

const $ = s => document.querySelector(s);
const MAX_FILE = 8;
const MAX_MB = 20;
const KEY = 'ceksk.wilayah';

const el = {
  form: $('#form'), kec: $('#kec'), desa: $('#desa'), posyandu: $('#posyandu'), stepPos: $('#stepPosyandu'),
  numUpload: $('#numUpload'), file: $('#file'), cam: $('#cam'), camBtn: $('#camBtn'), camHint: $('#camHint'),
  list: $('#fileList'), fileMsg: $('#fileMsg'), formMsg: $('#formMsg'), btnCek: $('#btnCek'),
  progress: $('#progress'), progText: $('#progText'), progBar: $('#progBar'),
  hasil: $('#hasil'), ringkasan: $('#ringkasan'), sumber: $('#sumber'), temuan: $('#temuan'), teks: $('#teks'),
  btnWA: $('#btnWA'), btnLagi: $('#btnLagi'),
};

let wilayah = {};
let files = [];
let terakhir = null;

// ---------- Penyimpanan pilihan wilayah (hanya ini yang disimpan) ----------
const simpan = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* abaikan */ } };
const muat = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };

const labelDesa = ([nama, tipe]) => (tipe === 'kel' ? 'Kel. ' : 'Desa ') + nama;

function isiDesa(kec, pilih) {
  el.desa.innerHTML = '';
  const list = wilayah[kec] || [];
  el.desa.disabled = !list.length;
  el.desa.append(new Option(list.length ? '— Pilih desa/kelurahan —' : '— Pilih kecamatan dulu —', ''));
  for (const d of list) el.desa.append(new Option(labelDesa(d), d[0]));
  if (pilih && list.some(d => d[0] === pilih)) el.desa.value = pilih;
}

async function init() {
  try {
    wilayah = await (await fetch('wilayah.json')).json();
  } catch {
    el.formMsg.textContent = 'Data wilayah gagal dimuat. Periksa koneksi lalu muat ulang halaman.';
    el.formMsg.hidden = false;
    return;
  }
  for (const k of Object.keys(wilayah).sort((a, b) => a.localeCompare(b, 'id'))) el.kec.append(new Option(k, k));
  const s = muat();
  if (s && wilayah[s.kec]) { el.kec.value = s.kec; isiDesa(s.kec, s.desa); }
}

el.kec.addEventListener('change', () => { isiDesa(el.kec.value); simpan({ kec: el.kec.value, desa: '' }); });
el.desa.addEventListener('change', () => simpan({ kec: el.kec.value, desa: el.desa.value }));

el.form.addEventListener('change', e => {
  if (e.target.name !== 'jenis') return;
  const p = e.target.value === 'pengurus';
  el.stepPos.hidden = !p;
  el.numUpload.textContent = p ? '4' : '3';
});

// Tombol kamera hanya relevan di HP/tablet
const sentuh = matchMedia('(pointer: coarse)').matches;
el.camBtn.hidden = !sentuh;
el.camHint.hidden = !sentuh;

// ---------- Daftar file ----------
const ukuran = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';

function pesanFile(t) { el.fileMsg.textContent = t || ''; el.fileMsg.hidden = !t; }

function tambah(list) {
  const pesan = [];
  for (const f of list) {
    const j = jenisFile(f);
    if (j === 'doc') { pesan.push('"' + f.name + '" adalah file Word lama (.doc). Simpan ulang sebagai .docx atau PDF, lalu unggah lagi.'); continue; }
    if (j === 'lain') { pesan.push('"' + f.name + '" tidak didukung. Pakai PDF, Word (.docx), atau foto JPG/PNG.'); continue; }
    if (f.size > MAX_MB * 1048576) { pesan.push('"' + f.name + '" lebih dari ' + MAX_MB + ' MB. Perkecil ukuran file atau foto, lalu unggah lagi.'); continue; }
    if (files.length >= MAX_FILE) { pesan.push('Maksimal ' + MAX_FILE + ' file. File lain tidak ditambahkan.'); break; }
    files.push(f);
  }
  pesanFile(pesan.join(' '));
  tampilFile();
}

function tampilFile() {
  el.list.innerHTML = '';
  files.forEach((f, i) => {
    const li = document.createElement('li');
    const ic = { pdf: '📕', docx: '📘', img: '🖼️' }[jenisFile(f)] || '📄';
    li.innerHTML = '<span aria-hidden="true">' + ic + '</span><span class="fname"></span><span class="fsize"></span><button type="button" aria-label="Hapus">Hapus</button>';
    li.querySelector('.fname').textContent = (jenisFile(f) === 'img' ? 'Hal. ' + (files.slice(0, i + 1).filter(x => jenisFile(x) === 'img').length) + ' — ' : '') + f.name;
    li.querySelector('.fsize').textContent = ukuran(f.size);
    li.querySelector('button').addEventListener('click', () => { files.splice(i, 1); pesanFile(''); tampilFile(); });
    el.list.append(li);
  });
}

el.file.addEventListener('change', () => { tambah([...el.file.files]); el.file.value = ''; });
el.cam.addEventListener('change', () => {
  const f = el.cam.files[0];
  if (f) {
    const n = files.filter(x => jenisFile(x) === 'img').length + 1;
    let named = f;
    try { named = new File([f], 'foto-halaman-' + n + '.jpg', { type: f.type || 'image/jpeg' }); } catch { /* browser lama */ }
    tambah([named]);
  }
  el.cam.value = '';
});

// ---------- Cek ----------
function setProgress(t, p) { el.progText.textContent = t; el.progBar.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%'; }

el.form.addEventListener('submit', async e => {
  e.preventDefault();
  const jenis = (el.form.querySelector('input[name=jenis]:checked') || {}).value;
  const kurang = [];
  if (!jenis) kurang.push('jenis SK');
  if (!el.kec.value) kurang.push('kecamatan');
  if (!el.desa.value) kurang.push('desa/kelurahan');
  if (jenis === 'pengurus' && !el.posyandu.value.trim()) kurang.push('nama Posyandu');
  if (!files.length) kurang.push('file SK');
  if (kurang.length) { el.formMsg.textContent = 'Lengkapi dulu: ' + kurang.join(', ') + '.'; el.formMsg.hidden = false; return; }
  el.formMsg.hidden = true;

  const d = (wilayah[el.kec.value] || []).find(x => x[0] === el.desa.value);
  const opt = { jenis, kec: el.kec.value, desa: d[0], kel: d[1] === 'kel', posyandu: jenis === 'pengurus' ? el.posyandu.value.trim() : '', wilayah };

  el.btnCek.disabled = true;
  el.form.hidden = true;
  el.progress.hidden = false;
  setProgress('Menyiapkan…', 0);
  try {
    const baca = await bacaSemua(files, setProgress);
    const R = cekSK(baca.teks, opt);
    terakhir = { opt, R, baca };
    tampilHasil(terakhir);
  } catch (err) {
    console.error(err);
    el.form.hidden = false;
    el.formMsg.textContent = 'Gagal membaca file: ' + (err && err.message ? err.message : err) + ' Coba file lain atau scan ulang.';
    el.formMsg.hidden = false;
  } finally {
    el.progress.hidden = true;
    el.btnCek.disabled = false;
  }
});

const URUT = { err: 0, warn: 1, info: 2, ok: 3 };
const IKON = { err: '❌', warn: '⚠️', info: 'ℹ️', ok: '✅' };
const namaJenis = j => j === 'tp' ? 'SK Tim Pembina Posyandu' : 'SK Kepengurusan Posyandu';
const namaWil = o => (o.kel ? 'Kel. ' : 'Desa ') + o.desa + ', Kec. ' + o.kec;

function status(R) {
  const e = R.filter(r => r.lvl === 'err').length, w = R.filter(r => r.lvl === 'warn').length;
  if (e) return { cls: 'err', judul: 'Perlu diperbaiki', ket: e + ' kesalahan' + (w ? ' dan ' + w + ' peringatan' : '') + '. Perbaiki dulu sebelum dikirim ke PIC.' };
  if (w) return { cls: 'warn', judul: 'Hampir siap', ket: w + ' peringatan. Cek lagi poin berwarna kuning.' };
  return { cls: 'ok', judul: 'Siap dikirim', ket: 'Tidak ditemukan kesalahan. Pastikan tanda tangan dan cap sudah ada.' };
}

function tampilHasil({ opt, R, baca }) {
  const s = status(R);
  el.ringkasan.className = 'summary ' + s.cls;
  el.ringkasan.innerHTML = '<h2><span aria-hidden="true">' + IKON[s.cls] + '</span><span></span></h2><p class="k"></p><p class="meta"></p>';
  el.ringkasan.querySelector('h2 span:last-child').textContent = s.judul;
  el.ringkasan.querySelector('.k').textContent = s.ket;
  el.ringkasan.querySelector('.meta').textContent = namaJenis(opt.jenis) + ' · ' + namaWil(opt) + (opt.posyandu ? ' · Posyandu ' + opt.posyandu : '');

  el.sumber.innerHTML = '';
  for (const x of baca.sumber) {
    const p = document.createElement('p');
    p.textContent = '📄 ' + x.nama + ' — ' + x.cara;
    el.sumber.append(p);
  }
  if (baca.draft) {
    const p = document.createElement('p');
    p.className = 'draft';
    p.textContent = 'ℹ️ Ini file draf. Setelah benar, cetak, tanda tangani, cap, lalu scan ulang sebelum dikirim.';
    el.sumber.append(p);
  }

  el.temuan.innerHTML = '';
  [...R].sort((a, b) => URUT[a.lvl] - URUT[b.lvl]).forEach(r => {
    const li = document.createElement('li');
    li.className = r.lvl;
    li.innerHTML = '<div class="t"><span class="ic" aria-hidden="true">' + IKON[r.lvl] + '</span><span></span></div>' + (r.ket ? '<p class="k"></p>' : '');
    li.querySelector('.t span:last-child').textContent = r.judul;
    if (r.ket) li.querySelector('.k').textContent = r.ket;
    el.temuan.append(li);
  });
  el.teks.textContent = baca.teks || '(kosong)';
  el.hasil.hidden = false;
  el.hasil.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function teksWA({ opt, R }) {
  const s = status(R);
  const b = ['*Hasil Cek SK Posyandu*', namaJenis(opt.jenis), namaWil(opt)];
  if (opt.posyandu) b.push('Posyandu ' + opt.posyandu);
  b.push('Status: *' + s.judul + '*', '');
  const e = R.filter(r => r.lvl === 'err'), w = R.filter(r => r.lvl === 'warn');
  if (e.length) { b.push('❌ Perlu diperbaiki:'); e.forEach((r, i) => b.push((i + 1) + '. ' + r.judul)); b.push(''); }
  if (w.length) { b.push('⚠️ Peringatan:'); w.forEach((r, i) => b.push((i + 1) + '. ' + r.judul)); b.push(''); }
  if (!e.length && !w.length) b.push('Tidak ditemukan kesalahan.', '');
  b.push('_Dicek otomatis dengan aplikasi Cek SK Posyandu. Tanda tangan dan cap tidak dicek._');
  return b.join('\n');
}

el.btnWA.addEventListener('click', () => {
  if (!terakhir) return;
  const t = teksWA(terakhir);
  window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener');
});

el.btnLagi.addEventListener('click', () => {
  files = []; terakhir = null; tampilFile(); pesanFile('');
  el.posyandu.value = '';
  el.hasil.hidden = true;
  el.teks.textContent = '';
  el.form.hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// ---------- PWA: instal & update ----------
const installBox = $('#installBox'), btnInstall = $('#btnInstall'), iosHint = $('#iosHint');
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let deferred = null;
if (!standalone && ios) { installBox.hidden = false; iosHint.hidden = false; }
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferred = e;
  installBox.hidden = false; btnInstall.hidden = false;
});
btnInstall.addEventListener('click', async () => {
  if (!deferred) return;
  deferred.prompt();
  await deferred.userChoice.catch(() => {});
  deferred = null; btnInstall.hidden = true; installBox.hidden = iosHint.hidden;
});
window.addEventListener('appinstalled', () => { installBox.hidden = true; });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const banner = $('#updateBanner');
  // Muat ulang HANYA setelah pengguna menekan "Muat ulang" (bukan saat SW pertama kali mengambil alih halaman)
  let mintaReload = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (mintaReload) { mintaReload = false; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(reg => {
    const tunjuk = w => { banner.hidden = false; $('#btnReload').onclick = () => { mintaReload = true; w.postMessage('SKIP_WAITING'); }; };
    if (reg.waiting && navigator.serviceWorker.controller) tunjuk(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) tunjuk(w); });
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(err => console.warn('Service worker gagal didaftarkan', err));
}

init();
