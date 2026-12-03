import { cekSK, deteksi } from './rules.js';
import { bacaSemua, jenisFile } from './reader.js';

const $ = s => document.querySelector(s);
const MAX_FILE = 8;
const MAX_MB = 20;
const KEY = 'ceksk.wilayah';

const el = {
  form: $('#form'), kec: $('#kec'), desa: $('#desa'), posyandu: $('#posyandu'), dataSK: $('#dataSK'),
  file: $('#file'), cam: $('#cam'), camBtn: $('#camBtn'), camHint: $('#camHint'), btnAuto: $('#btnAuto'),
  list: $('#fileList'), fileMsg: $('#fileMsg'), formMsg: $('#formMsg'), autoMsg: $('#autoMsg'), btnCek: $('#btnCek'),
  progress: $('#progress'), progText: $('#progText'), progBar: $('#progBar'),
  hasil: $('#hasil'), ringkasan: $('#ringkasan'), terdeteksi: $('#terdeteksi'), sumber: $('#sumber'), temuan: $('#temuan'), teks: $('#teks'),
  btnWA: $('#btnWA'), btnLagi: $('#btnLagi'),
};

let wilayah = {};
let files = [];
let versiFile = 0;      // naik setiap daftar file berubah
let bacaan = null;      // {versi, baca}: teks yang sudah dibaca (hanya di memori, tidak disimpan)
let terakhir = null;

// ---------- Penyimpanan wilayah terakhir (hanya ini yang disimpan; dipakai sebagai petunjuk deteksi) ----------
const simpan = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* abaikan */ } };
const muat = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };

const labelDesa = ([nama, tipe]) => (tipe === 'kel' ? 'Kel. ' : 'Desa ') + nama;

function isiDesa(kec, pilih) {
  el.desa.innerHTML = '';
  const list = wilayah[kec] || [];
  el.desa.disabled = !list.length;
  el.desa.append(new Option(list.length ? '— Pilih desa/kelurahan —' : 'Otomatis (dari isi SK)', ''));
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
}

el.kec.addEventListener('change', () => isiDesa(el.kec.value));

function setOtomatis() {
  el.form.querySelector('input[name=jenis][value=""]').checked = true;
  el.kec.value = ''; isiDesa('');
  el.posyandu.value = '';
}
el.btnAuto.addEventListener('click', setOtomatis);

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
  versiFile++;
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

function pesanAuto(t) { el.autoMsg.textContent = t || ''; el.autoMsg.hidden = !t; }

el.form.addEventListener('submit', async e => {
  e.preventDefault();
  if (!files.length) { el.formMsg.textContent = 'Unggah dulu file SK (PDF, Word, atau foto).'; el.formMsg.hidden = false; return; }
  el.formMsg.hidden = true;
  pesanAuto('');

  // Pilihan manual (kosong = otomatis)
  const manual = {
    jenis: (el.form.querySelector('input[name=jenis]:checked') || {}).value || '',
    kec: el.kec.value, desa: el.desa.value, posyandu: el.posyandu.value.trim(),
  };

  el.btnCek.disabled = true;
  el.form.hidden = true;
  el.progress.hidden = false;
  setProgress('Menyiapkan…', 0);
  try {
    // Baca file hanya sekali; kalau hanya data SK yang diubah, pakai teks yang sudah dibaca
    if (!bacaan || bacaan.versi !== versiFile) bacaan = { versi: versiFile, baca: await bacaSemua(files, setProgress) };
    const baca = bacaan.baca;

    const auto = deteksi(baca.teks, wilayah, muat());
    const jenis = manual.jenis || auto.jenis;
    let kec = manual.kec, desa = manual.desa;
    if (!(kec && desa)) {
      // kecamatan dipilih manual tapi desa belum: pakai deteksi kalau cocok dengan kecamatan itu
      if (!kec || auto.kec === kec) { kec = auto.kec; desa = auto.desa; } else desa = null;
    }
    const d = kec && desa ? (wilayah[kec] || []).find(x => x[0] === desa) : null;

    const kurang = [];
    if (!jenis) kurang.push('jenis SK');
    if (!d) kurang.push('desa/kelurahan');
    if (kurang.length) {
      el.form.hidden = false;
      el.dataSK.open = true;
      pesanAuto('Belum bisa membaca ' + kurang.join(' dan ') + ' dari SK (mungkin scan buram atau judul/kepala SK keliru). Pilih di bagian "Jenis SK, desa & Posyandu" di bawah, lalu ketuk Cek SK lagi. File tidak perlu dibaca ulang.');
      el.dataSK.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const posyandu = jenis === 'pengurus' ? (manual.posyandu || auto.posyandu || '') : '';
    const opt = { jenis, kec, desa: d[0], kel: d[1] === 'kel', posyandu, wilayah };
    const R = cekSK(baca.teks, opt);
    if (jenis === 'pengurus' && !posyandu) R.push({ lvl: 'warn', judul: 'Nama Posyandu tidak terbaca otomatis', ket: 'Pastikan judul SK memuat "Kepengurusan Pos Pelayanan Terpadu [nama] …". Bisa juga diisi manual lewat tombol "Ubah" di atas.' });
    simpan({ kec: opt.kec, desa: opt.desa });
    const sumberData = {
      jenis: manual.jenis ? 'manual' : 'otomatis',
      wilayah: manual.kec && manual.desa ? 'manual' : 'otomatis',
      posyandu: manual.posyandu ? 'manual' : 'otomatis',
    };
    terakhir = { opt, R, baca, sumberData };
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
  el.ringkasan.innerHTML = '<h2><span aria-hidden="true">' + IKON[s.cls] + '</span><span></span></h2><p class="k"></p>';
  el.ringkasan.querySelector('h2 span:last-child').textContent = s.judul;
  el.ringkasan.querySelector('.k').textContent = s.ket;

  // Data SK yang dipakai (otomatis / manual) + tombol Ubah
  const sd = terakhir.sumberData;
  const semuaOto = sd.jenis === 'otomatis' && sd.wilayah === 'otomatis' && (opt.jenis !== 'pengurus' || sd.posyandu === 'otomatis');
  el.terdeteksi.innerHTML = '<p class="lbl"></p><p class="val"></p><button type="button" class="btn btn-small btn-outline" id="btnUbah">Ubah</button>';
  el.terdeteksi.querySelector('.lbl').textContent = semuaOto ? '🔎 Terbaca otomatis dari SK — benar?' : 'Data SK yang dipakai';
  el.terdeteksi.querySelector('.val').textContent = namaJenis(opt.jenis) + ' · ' + namaWil(opt) + (opt.jenis === 'pengurus' ? ' · Posyandu ' + (opt.posyandu || '(tidak terbaca)') : '');
  el.terdeteksi.querySelector('#btnUbah').addEventListener('click', ubahData);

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

function ubahData() {
  const o = terakhir.opt;
  el.form.querySelector('input[name=jenis][value="' + o.jenis + '"]').checked = true;
  el.kec.value = o.kec; isiDesa(o.kec, o.desa);
  el.posyandu.value = o.posyandu || '';
  el.hasil.hidden = true;
  el.form.hidden = false;
  el.dataSK.open = true;
  pesanAuto('Ubah data yang salah, lalu ketuk Cek SK. File tidak perlu dibaca ulang.');
  el.dataSK.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

el.btnLagi.addEventListener('click', () => {
  files = []; terakhir = null; bacaan = null; tampilFile(); pesanFile(''); pesanAuto('');
  setOtomatis();
  el.dataSK.open = false;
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
