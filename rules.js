// Aturan cek SK Posyandu — dipakai di aplikasi (browser) dan di tes Node.
// opt: {jenis:'tp'|'pengurus', kec, desa, kel:boolean, posyandu, wilayah:{kec:[[desa,tipe],...]}}
// Hasil: array {lvl:'err'|'warn'|'info'|'ok', judul, ket}
//
// Cara update aturan: edit file ini, jalankan `node tests/run.mjs`, lalu push ke GitHub.
// Jangan lupa naikkan VERSION di sw.js supaya pengguna mendapat versi baru.

const BULAN = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];

const DIKTUM = 'KESATU|KEDUA|KETIGA|KEEMPAT|KELIMA|KEENAM|KETUJUH|KEDELAPAN|KESEMBILAN|KESEPULUH';

// Kata yang tidak mungkin jadi awal nama Posyandu (hasil tangkapan regex yang keliru)
const KATA_UMUM_POSYANDU = /^(DESA|KELURAHAN|SEBAGAI|DAN|YANG|DI|SESUAI|KABUPATEN|KECAMATAN|TERPADU|PELAYANAN|DAPAT|UNTUK|KEPADA|MELIPUTI|TERKAIT|MASING|PADA|ADALAH|INI|TERSEBUT|BERDASARKAN|MEMPUNYAI|BERTUGAS|MELAKSANAKAN|MENGELOLA|MERUPAKAN|SETIAP|SELURUH|SE)\b/;

const JABATAN_RE = /\b(PENASIHAT|PENASEHAT|KETUA|WAKIL KETUA|SEKRETARIS|BENDAHARA|ANGGOTA|KADER|KOORDINATOR)\b/;

const BIDANG = [
  ['Pendidikan', /PENDIDIKAN/],
  ['Kesehatan', /KESEHATAN/],
  ['Pekerjaan Umum', /PEKERJAAN\s+UMUM|\bPU\b/],
  ['Perumahan Rakyat dan Kawasan Permukiman', /PERUMAHAN|PERMUKIMAN|\bPRKP\b/],
  ['Ketenteraman, Ketertiban Umum, dan Pelindungan Masyarakat', /KETENTERAMAN|KETENTRAMAN|TRANTIB|KETERTIBAN|PELINDUNGAN\s+MASYARAKAT|PERLINDUNGAN\s+MASYARAKAT|LINMAS/],
  ['Sosial', /SOSIAL/],
];

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Normalisasi teks hasil OCR / PDF / Word. */
export function normalisasiTeks(raw) {
  return String(raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A\u0060\u00B4]/g, "'")
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .split('\n').map(l => l.trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

/** Normalisasi nomor SK untuk dibandingkan (toleran salah baca OCR). */
export function normNomor(s) {
  let n = String(s || '').toUpperCase()
    .replace(/TAHUN/g, '')
    .replace(/[\s._\-]/g, '')
    .replace(/[IL|!]/g, '1')
    .replace(/O/g, '0')
    .replace(/[^A-Z0-9/]/g, '');
  // Bagian bulan romawi: "XI1", "X1", "XI" dianggap sama
  n = n.split('/').map(seg => (/^[XV1]+$/.test(seg) && /[XV]/.test(seg)) ? seg.replace(/1+/g, '1') : seg).join('/');
  return n;
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** Cocokkan kata ke nama bulan, toleran 1–2 huruf salah (mis. "NGVEMBER"). */
export function cocokBulan(w) {
  w = String(w || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (w.length < 3) return null;
  let best = null, bd = 99;
  for (const b of BULAN) {
    const d = levenshtein(w, b);
    if (d < bd) { bd = d; best = b; }
  }
  const batas = best && best.length <= 4 ? 1 : 2;
  return bd <= batas ? best : null;
}

/** Cari rentang klausa pencabutan ("... dicabut dan dinyatakan tidak berlaku"). */
function cariCabut(s) {
  const out = [];
  const re = /DICABUT\s+DAN\s+DINYATAKAN\s+TIDAK\s+BERLAKU/g;
  let m;
  while ((m = re.exec(s))) {
    let start = Math.max(0, m.index - 500);
    const win = s.slice(start, m.index);
    const cut = new RegExp('(' + DIKTUM + '|PADA\\s+SAAT|KEPUTUSAN\\s+INI|DENGAN\\s+(?:DITETAPKANNYA|BERLAKUNYA)|;)', 'g');
    let last = -1, k;
    while ((k = cut.exec(win))) last = k.index + k[0].length;
    if (last >= 0) start += last;
    out.push({ start, end: m.index + m[0].length, text: s.slice(start, m.index + m[0].length) });
  }
  return out;
}

/** Normalisasi nama orang: huruf besar, tanpa gelar, tanpa tanda baca. */
export function normNama(s) {
  let n = String(s || '').toUpperCase().split(',')[0];
  n = n.replace(/\b(HJ|H|DRS|DRA|DR|IR|NY|TN|USTADZ|UST|BPK|IBU|SDR|SDRI|PROF)\s*\.\s*/g, ' ');
  n = n.replace(/\b(S|M|A|D)\s*\.\s*[A-Z]{1,5}(\s*\.\s*[A-Z]{1,5})?\s*\.?/g, ' ');
  n = n.replace(/\b(SPD|SSY|SAG|SPDI|SKOM|SKM|SKEP|SST|SSOS|SIP|SHI|SE|SH|ST|MM|MPD|MSI|AMD|AMKEB|AMK|AMDKEB|NS|BDN)\b/g, ' ');
  n = n.replace(/^(HJ|H)\s+/, ' ');
  return n.replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
}

const BUKAN_NAMA = /\b(DAN|YANG|DI|TUGAS|BIDANG|POSYANDU|DESA|KELURAHAN|KEPALA|LURAH|NAMA|JABATAN|TENTANG|NOMOR|TANGGAL|LAMPIRAN|KEPUTUSAN|SUSUNAN|KETERANGAN|PEMBINA|TIM|CATATAN|DENGAN|DALAM|SEBAGAI|UNTUK|ADALAH|MASA|BAKTI|PERIODE|PELAYANAN|TERPADU)\b/;

/** Ambil pasangan {nama, jabatan} dari baris-baris lampiran. */
function ambilBaris(lines) {
  const rows = [];
  const isNo = l => /^\d{1,3}[.)]?$/.test(l);
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i].replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
    if (!l) continue;
    const body = l.replace(/^\d{1,3}\s*[.)]?\s+/, '');
    const m = JABATAN_RE.exec(body);
    if (!m) continue;
    let nama = body.slice(0, m.index).trim();
    let jab = body.slice(m.index).trim();
    if (!nama.replace(/[^A-Z]/g, '')) {
      const ci = jab.indexOf(':');
      if (ci > 0) { nama = jab.slice(ci + 1).trim(); jab = jab.slice(0, ci).trim(); }
      else {
        // nama ada di baris sebelumnya (tabel Word dibaca per sel)
        let j = i - 1;
        while (j >= 0 && !lines[j].trim()) j--;
        const p = j >= 0 ? lines[j].replace(/\|/g, ' ').trim() : '';
        if (p && !isNo(p) && !JABATAN_RE.test(p)) nama = p.replace(/^\d{1,3}\s*[.)]?\s+/, '');
      }
    } else {
      jab = jab.split(':')[0].trim();
    }
    const nn = normNama(nama);
    if (nn.replace(/ /g, '').length < 3 || nn.split(' ').length > 5 || BUKAN_NAMA.test(nn)) continue;
    rows.push({ nama: nama.trim(), nn, jab: jab.replace(/\s+/g, ' ').trim() });
  }
  return rows;
}

const rapiNama = s => String(s).toUpperCase().replace(/\s+/g, ' ').trim();

/** Semua nama Posyandu yang tertulis di teks (urut kemunculan, boleh dobel). */
function namaPosyanduDiTeks(flatC) {
  const STOP = 'DI|DESA|KELURAHAN|DENGAN|TAHUN|SEBAGAI|UNTUK|SESUAI|BERDASARKAN|MENIMBANG|MENGINGAT|MEMPERHATIKAN|MEMUTUSKAN|MENETAPKAN|KEPALA|LURAH|KECAMATAN|KABUPATEN|YANG|PADA|ADALAH|NOMOR|PERIODE|MASA|BIDANG|KADER|KETUA|SEKRETARIS|BENDAHARA|ANGGOTA|RT|RW|DAN|NO|NAMA|SUSUNAN|JABATAN';
  const re = new RegExp("(?:POS PELAYANAN TERPADU|POSYANDU)\\s+(?:\\(POSYANDU\\)\\s+)?(?:6\\s?SPM\\s+)?([A-Z0-9' -]{2,40}?)(?=\\s*[,.;:()\"]|\\s+(?:" + STOP + ")\\b|$)", 'g');
  const out = [];
  for (const m of flatC.matchAll(re)) {
    const n = m[1].trim().split(/\s+(?:MENIMBANG|MENGINGAT|TAHUN|DI)\b/)[0].trim().replace(/[-' ]+$/, '');
    // nama Posyandu pendek (mis. "MAWAR 1"); tangkapan > 4 kata biasanya potongan kalimat
    if (!n || n.length < 2 || KATA_UMUM_POSYANDU.test(n) || /^\d+$/.test(n) || n.split(' ').length > 4) continue;
    out.push(rapiNama(n));
  }
  return out;
}

const judulCase = s => s.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());

/**
 * Deteksi otomatis dari isi SK: jenis SK, kecamatan, desa/kelurahan, nama Posyandu.
 * hint (opsional): {kec, desa} pilihan terakhir pengguna, dipakai hanya sebagai penentu kalau seri.
 * Hasil: {jenis:'tp'|'pengurus'|null, kec, desa, kel, posyandu} (null kalau tidak terbaca)
 */
export function deteksi(raw, wilayah, hint) {
  const flatAll = normalisasiTeks(raw).toUpperCase().replace(/\s+/g, ' ');
  // abaikan klausa pencabutan (bisa menyebut SK jenis lain)
  let flat = flatAll;
  for (const c of cariCabut(flatAll).reverse()) flat = flat.slice(0, c.start) + ' ' + flat.slice(c.end);
  const hasil = { jenis: null, kec: null, desa: null, kel: false, posyandu: null };

  // Jenis: dari judul (setelah TENTANG pertama), kalau tidak jelas dari jumlah kemunculan
  const ti = flat.search(/\bTENTANG\b/);
  const judul = ti >= 0 ? flat.slice(ti, ti + 200) : '';
  const reTP = /TIM PEMBINA|\bTP\s+POSYANDU/, reP = /KEPENGURUSAN|PENGURUS POS/;
  if (reTP.test(judul) && !reP.test(judul)) hasil.jenis = 'tp';
  else if (reP.test(judul) && !reTP.test(judul)) hasil.jenis = 'pengurus';
  else {
    const nTP = (flat.match(/TIM PEMBINA POS(YANDU| PELAYANAN TERPADU)/g) || []).length;
    const nP = (flat.match(/KEPENGURUSAN POS(YANDU| PELAYANAN TERPADU)/g) || []).length;
    if (nTP > nP) hasil.jenis = 'tp'; else if (nP > nTP) hasil.jenis = 'pengurus';
  }

  // Desa/kelurahan: skor tiap nama di wilayah.json
  const semua = [];
  for (const [kec, list] of Object.entries(wilayah || {})) for (const [nama, tipe] of list) semua.push({ kec, nama, kel: tipe === 'kel', N: nama.toUpperCase() });
  const pola = N => N.split(' ').map(esc).join('\\s*');
  const lanjutan = N => [...new Set(semua.filter(o => o.N.startsWith(N + ' ')).map(o => o.N.slice(N.length + 1).split(' ')[0]))];
  const kepalaDesa = /KEPUTUSAN KEPALA DESA/.test(flat), kepalaLurah = /KEPUTUSAN LURAH/.test(flat);
  let best = null;
  for (const o of semua) {
    const lj = lanjutan(o.N);
    const tail = (lj.length ? '(?!\\s+(?:' + lj.map(esc).join('|') + ')\\b)' : '') + '\\b';
    const nKep = (flat.match(new RegExp('KEPUTUSAN\\s+(?:KEPALA\\s+DESA|LURAH)\\s+' + pola(o.N) + tail, 'g')) || []).length;
    const nSebut = (flat.match(new RegExp('\\b(?:DESA|KELURAHAN|LURAH)\\s+' + pola(o.N) + tail, 'g')) || []).length;
    if (!nKep && !nSebut) continue;
    let skor = nKep * 5 + nSebut;
    if (new RegExp('KECAMATAN\\s+' + pola(o.kec.toUpperCase()) + '\\b').test(flat)) skor += 4;
    if ((o.kel && kepalaLurah) || (!o.kel && kepalaDesa)) skor += 3;
    if (hint && hint.kec === o.kec && hint.desa === o.nama) skor += 0.5;
    if (!best || skor > best.skor) best = { ...o, skor };
  }
  if (best) { hasil.kec = best.kec; hasil.desa = best.nama; hasil.kel = best.kel; }

  // Nama Posyandu (SK Kepengurusan): utamakan yang di judul, kalau tidak ada pakai yang paling sering
  if (hasil.jenis !== 'tp') {
    const all = namaPosyanduDiTeks(flat);
    const dariJudul = namaPosyanduDiTeks(judul)[0];
    const hit = {};
    all.forEach(n => { hit[n] = (hit[n] || 0) + 1; });
    const terbanyak = Object.entries(hit).sort((a, b) => b[1] - a[1])[0];
    const n = dariJudul || (terbanyak && terbanyak[0]);
    if (n) hasil.posyandu = judulCase(n);
  }
  return hasil;
}

export function cekSK(raw, opt) {
  opt = opt || {};
  const R = [];
  const add = (lvl, judul, ket) => R.push({ lvl, judul, ket: ket || '' });
  const T = normalisasiTeks(raw);
  const U = T.toUpperCase();
  const flat = U.replace(/\s+/g, ' ');
  const desaU = String(opt.desa || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const kel = !!opt.kel;
  const tp = opt.jenis === 'tp';
  const has = re => re.test(flat);
  const sebutan = kel ? 'Kelurahan ' : 'Desa ';

  if (flat.replace(/[^A-Z]/g, '').length < 400) {
    add('err', 'Teks SK tidak terbaca', 'Hasil scan terlalu buram, miring, atau bukan SK. Scan ulang dengan cahaya terang dan posisi lurus, lalu unggah lagi.');
    return R;
  }

  // Klausa pencabutan (nomor & tanggal SK lama) dikecualikan dari cek nomor/tanggal
  const cabutU = cariCabut(U);
  let Uc = U;
  for (const c of cabutU.slice().reverse()) Uc = Uc.slice(0, c.start) + ' '.repeat(c.end - c.start) + Uc.slice(c.end);
  const flatC = Uc.replace(/\s+/g, ' ');

  // Bagian lampiran: "LAMPIRAN" yang diikuti "KEPUTUSAN"
  let lampIdxU = -1;
  {
    const re = /\bLAMPIRAN\b\s*[:.]?\s*(?:I\s+)?(?:\w+\s+){0,3}?KEPUTUSAN\s+(?:KEPALA\s+DESA|LURAH)\b/g;
    let m; while ((m = re.exec(U))) { lampIdxU = m.index; break; }
  }
  const lampU = lampIdxU >= 0 ? U.slice(lampIdxU) : '';
  const lampFlat = lampU.replace(/\s+/g, ' ');

  // 1. Kepala SK & kop
  const kepala = kel ? 'KEPUTUSAN LURAH ' + desaU : 'KEPUTUSAN KEPALA DESA ' + desaU;
  if (!has(/KABUPATEN TANGERANG/)) add('warn', 'Tulisan "KABUPATEN TANGERANG" di kepala SK tidak ditemukan');
  const idxKep = flat.indexOf(kepala);
  if (idxKep >= 0) add('ok', 'Kepala SK sesuai: ' + (kel ? 'Keputusan Lurah ' : 'Keputusan Kepala Desa ') + opt.desa);
  else add('err', 'Kepala SK tidak sesuai', 'Harus tertulis "' + kepala + '". Cek ejaan nama ' + (kel ? 'kelurahan' : 'desa') + ' dan jenis jabatan (Kepala Desa / Lurah).');
  const atas = flat.slice(0, Math.max(0, (idxKep >= 0 ? idxKep : flat.search(/KEPUTUSAN/))));
  if (kel) {
    if (/PEMERINTAH KABUPATEN TANGERANG/.test(atas) && /KECAMATAN/.test(atas) && /KELURAHAN/.test(atas)) add('ok', 'Kop kelurahan ada');
    else add('warn', 'Kelurahan disarankan memakai kop kelurahan', 'Keputusan Lurah menyesuaikan tata naskah dinas kabupaten: pakai kop "PEMERINTAH KABUPATEN TANGERANG / KECAMATAN … / KELURAHAN …".');
  } else if (/PEMERINTAH (KABUPATEN|DESA)/.test(atas)) {
    add('info', 'Terdeteksi kop di atas kepala SK', 'Keputusan Kepala Desa memakai lambang Garuda di tengah atas, tanpa kop desa.');
  }

  // 2. Jenis SK sesuai pilihan
  const isTP = /TENTANG\s+(TIM PEMBINA|TP\s+POSYANDU)/.test(flatC) || /TIM PEMBINA POS(YANDU| PELAYANAN TERPADU)/.test(flatC);
  const isP = /TENTANG\s+(PEMBENTUKAN\s+)?KEPENGURUSAN/.test(flatC);
  if (tp && !isTP && isP) add('err', 'Jenis SK tertukar', 'Yang diunggah tampaknya SK Kepengurusan Posyandu, bukan SK Tim Pembina.');
  if (!tp && isTP && !isP) add('err', 'Jenis SK tertukar', 'Yang diunggah tampaknya SK Tim Pembina, bukan SK Kepengurusan Posyandu.');

  // 3. Judul SK (setelah TENTANG pertama)
  const tIdx = flat.search(/\bTENTANG\b/);
  let judul = tIdx >= 0 ? flat.slice(tIdx + 7, tIdx + 260) : '';
  judul = judul.split(/\b(DENGAN RAHMAT|KEPALA DESA|LURAH|MENIMBANG|BUPATI)\b/)[0].trim();
  if (tp) {
    const okTP = /TIM PEMBINA (POS PELAYANAN TERPADU|POSYANDU)/.test(judul);
    const okWil = judul.includes((kel ? 'KELURAHAN ' : 'DESA ') + desaU);
    if (!okTP) add('err', 'Judul SK Tim Pembina tidak sesuai', 'Judul tertulis "' + (judul.slice(0, 120) || '-') + '". Harus "TENTANG TIM PEMBINA POS PELAYANAN TERPADU ' + (kel ? 'KELURAHAN ' : 'DESA ') + desaU + '" (atau "TIM PEMBINA POSYANDU …"). SIP pernah menolak SK TP karena judulnya tidak sesuai.');
    else if (!okWil) add('err', 'Judul SK Tim Pembina belum menyebut ' + sebutan + opt.desa, 'Setelah "Tim Pembina Posyandu" tulis "' + (kel ? 'KELURAHAN ' : 'DESA ') + desaU + '".');
    else add('ok', 'Judul SK Tim Pembina sesuai');
  }

  // 4. Nama desa lain (sisa salin dari desa lain)
  const lain = new Set();
  Object.values(opt.wilayah || {}).forEach(list => list.forEach(([d]) => {
    const D = d.toUpperCase();
    if (D === desaU || D.length < 4 || desaU.includes(D) || D.includes(desaU)) return;
    if (new RegExp('\\b(DESA|KELURAHAN|APBDESA|APBDES)\\s+' + esc(D) + '\\b').test(flat)) lain.add(d);
  }));
  if (lain.size) add('err', 'Ada nama desa/kelurahan lain di SK: ' + [...lain].join(', '), 'Kemungkinan sisa salinan dari SK desa lain. Ganti dengan ' + opt.desa + '.');
  else add('ok', 'Tidak ada nama desa/kelurahan lain');

  // 5. Nomor SK (klausa pencabutan diabaikan)
  const noms = [];
  for (const m of Uc.matchAll(/NOMOR\s*:?\s*(\d{3}(?:\.\d+)*\s*\/[^\n]{2,60}?)(?=\s*(?:TENTANG|TANGGAL|TGL\b)|\n|$)/g)) {
    const s = m[1].trim();
    if (/TAHUN\s*20\d\d$/.test(s) && /^\s*TENTANG/.test(Uc.slice(m.index + m[0].length))) continue; // rujukan peraturan lain
    noms.push(s);
  }
  const uniq = [...new Set(noms.map(normNomor))].filter(Boolean);
  if (!noms.length) add('err', 'Nomor SK tidak ditemukan', 'Pastikan ada "NOMOR : ..." di kepala SK dan di lampiran.');
  else if (uniq.length > 1) add('err', 'Penulisan nomor SK tidak sama', 'Ditemukan: ' + [...new Set(noms)].join('  |  ') + '. Nomor di kepala SK dan lampiran harus persis sama.');
  else add('ok', 'Nomor SK konsisten', noms.length < 2 ? 'Nomor hanya terbaca sekali. Pastikan lampiran juga mencantumkan nomor yang sama.' : '');

  // 6. Diktum pencabutan
  const cabut = cabutU.map(c => c.text.replace(/\s+/g, ' ')).join(' ');
  if (cabutU.length) {
    if (!tp && /TIM PEMBINA|\bTP\s+POSYANDU/.test(cabut)) add('err', 'SK yang dicabut salah jenis', 'Diktum pencabutan di SK Kepengurusan malah mencabut SK Tim Pembina. Isi dengan SK Kepengurusan Posyandu yang lama (atau hapus diktum jika belum pernah punya).');
    else if (tp && /KEPENGURUSAN/.test(cabut)) add('err', 'SK yang dicabut salah jenis', 'Diktum pencabutan di SK Tim Pembina malah mencabut SK Kepengurusan. Isi dengan SK Tim Pembina yang lama.');
    else add('ok', 'Ada diktum pencabutan SK lama', 'Pastikan nomor dan tanggal SK lama sesuai buku register.');
  } else add('info', 'Tidak ada diktum pencabutan SK lama', 'Benar jika belum pernah punya SK sejenis. Jika sudah punya, wajib ada diktum yang mencabut SK lama.');

  // 7. Tanggal penetapan sama (klausa pencabutan diabaikan; nama bulan toleran salah OCR)
  const tgls = [];
  for (const m of flatC.matchAll(/(?:TANGGAL|TGL\.?)\s*:?\s*(\d{1,2})\s+([A-Z]{3,10})\s+(20\d\d)\b/g)) {
    const b = cocokBulan(m[2]);
    if (b) tgls.push(parseInt(m[1], 10) + ' ' + b + ' ' + m[3]);
  }
  const tu = [...new Set(tgls)];
  if (!tu.length) add('warn', 'Tanggal penetapan tidak terbaca', 'Pastikan tanggal "pada tanggal ..." ditulis lengkap (tanggal, bulan, tahun).');
  else if (tu.length > 1) add('err', 'Tanggal di SK tidak sama: ' + tu.join(', '), 'Tanggal ditetapkan dan tanggal di lampiran harus sama (tanggal saat SK ditandatangani). Tanggal berbeda bisa dianggap SK bertanggal mundur.');
  else add('ok', 'Tanggal konsisten: ' + tu[0]);

  // 8. Dasar hukum
  if (has(/NOMOR 13 TAHUN 2024/)) add('ok', 'Mengacu Permendagri 13/2024 tentang Posyandu');
  else add('err', 'Permendagri Nomor 13 Tahun 2024 tidak ditemukan', 'SK wajib mengacu Permendagri 13/2024 tentang Pos Pelayanan Terpadu.');
  if (has(/NOMOR 43 TAHUN 2014/) && !has(/NOMOR 16 TAHUN 2026/)) add('warn', 'Masih memakai PP 43/2014', 'PP 43/2014 sudah dicabut. Ganti dengan PP Nomor 16 Tahun 2026 tentang Peraturan Pelaksanaan UU Desa.');
  const ada400 = has(/400\s*\.\s*5\s*-?\s*1935/);
  if (has(/100\s*\.\s*3\s*-?\s*2834/)) add('warn', 'Masih memakai Kepmendagri 100.3-2834 Tahun 2025 (aturan lama)', 'Ganti dengan Kepmendagri Nomor 400.5-1935 Tahun 2026 tentang Tata Cara Pemberian Nomor Registrasi Posyandu.');
  else if (!ada400) add('warn', 'Kepmendagri 400.5-1935 Tahun 2026 belum dicantumkan', 'Disarankan dicantumkan pada bagian "Memperhatikan" (Tata Cara Pemberian Nomor Registrasi Posyandu).');
  else add('ok', 'Mengacu Kepmendagri 400.5-1935 Tahun 2026');

  // 9. Menetapkan terisi (pakai "MENETAPKAN" terakhir sebelum "KESATU")
  const reJudulKey = tp ? /TIM PEMBINA POS(YANDU| PELAYANAN TERPADU)/g : /KEPENGURUSAN POS(YANDU| PELAYANAN TERPADU)/g;
  const nJudul = (flat.match(reJudulKey) || []).length;
  const memIdx = flat.search(/MEMUTUSKAN/);
  const kIdx = flat.indexOf('KESATU', Math.max(0, memIdx));
  if (kIdx > 0) {
    const mIdx = flat.lastIndexOf('MENETAPKAN', kIdx);
    if (mIdx >= 0) {
      const met = flat.slice(mIdx + 10, kIdx);
      if (met.replace(/[^A-Z]/g, '').length < 15 && nJudul < 2)
        add('err', 'Bagian "Menetapkan" kosong', 'Isi: Keputusan ' + (kel ? 'Lurah ' : 'Kepala Desa ') + opt.desa + ' tentang ' + (tp ? 'Tim Pembina Posyandu ' + sebutan + opt.desa : 'Kepengurusan Pos Pelayanan Terpadu ... di ' + sebutan + opt.desa) + '.');
    }
  }

  // 10. Format lampiran
  {
    const kurang = [];
    if (lampIdxU < 0) kurang.push('"LAMPIRAN"');
    const kepalaLamp = lampFlat.slice(0, 600);
    if (lampIdxU >= 0) {
      if (!kepalaLamp.includes(kepala)) kurang.push('"' + kepala + '"');
      if (!/\bNOMOR\b/.test(kepalaLamp)) kurang.push('"Nomor"');
      if (!/\bTANGGAL\b|\bTGL\b/.test(kepalaLamp)) kurang.push('"Tanggal"');
      if (!/\bTENTANG\b/.test(kepalaLamp)) kurang.push('"Tentang"');
    }
    if (!/\bNO\b\.?.{0,40}\bNAMA\b.{0,60}\bJABATAN\b/.test(lampFlat || flat)) kurang.push('tabel kolom NO / NAMA / JABATAN');
    if (kurang.length) add('err', 'Format lampiran belum sesuai', 'Belum ditemukan: ' + kurang.join(', ') + '. Lampiran harus diawali blok "LAMPIRAN / ' + kepala + ' / Nomor / Tanggal / Tentang", lalu tabel susunan dengan kolom NO, NAMA, JABATAN. SIP pernah menolak SK karena format lampiran keliru.');
    else add('ok', 'Format lampiran sesuai');
  }

  // 11. Masa bakti sama antara judul SK dan judul lampiran
  {
    const per = s => { const m = /(20\d\d)\s*(?:-|S\s*\/?\s*D\.?|SAMPAI(?:\s+DENGAN)?)\s*(20\d\d)/.exec(s || ''); return m ? m[1] + '-' + m[2] : null; };
    let jl = '';
    const ti = lampFlat.search(/\bTENTANG\b/);
    if (ti >= 0) jl = lampFlat.slice(ti, ti + 300).split(/\b(NO|NAMA|JABATAN|SUSUNAN)\b/)[0];
    const p1 = per(judul), p2 = per(jl);
    if (p1 && p2 && p1 !== p2) add('warn', 'Masa bakti berbeda: ' + p1 + ' (judul SK) dan ' + p2 + ' (judul lampiran)', 'Samakan masa bakti di judul SK dan judul lampiran.');
  }

  // 12. Susunan, rangkap jabatan & 6 bidang SPM
  const linesLamp = (lampU || U).split('\n');
  const rows = ambilBaris(linesLamp);
  {
    const byName = new Map();
    for (const r of rows) {
      if (tp && /^PENAS(I|E)HAT/.test(r.jab)) continue;
      if (!byName.has(r.nn)) byName.set(r.nn, []);
      byName.get(r.nn).push(r);
    }
    const rangkap = [];
    for (const [, list] of byName) {
      const jabs = [...new Set(list.map(r => r.jab))];
      if (jabs.length > 1) rangkap.push(list[0].nama.replace(/\s+/g, ' ') + ' (' + jabs.map(j => j.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())).join('; ') + ')');
    }
    if (rangkap.length) add('err', 'Rangkap jabatan: ' + rangkap.join(', '), 'Satu orang hanya boleh memegang satu jabatan. SIP menolak entri karena rangkap jabatan (contoh: Posyandu Gurame, Cisoka).' + (tp ? ' Penasihat (Kepala Desa/Lurah) dikecualikan.' : ''));
    else if (rows.length >= 3) add('ok', 'Tidak ada rangkap jabatan');
  }
  {
    // Baris jabatan "Ketua Bidang …" (boleh menggabungkan beberapa bidang)
    const all = U.split('\n');
    const barisBid = [];
    for (let i = 0; i < all.length; i++) {
      const k = all[i].search(/KETUA\s+BIDANG/);
      if (k < 0) continue;
      let s = all[i].slice(k);
      // sambungan baris (OCR memotong nama bidang yang panjang)
      for (let j = i + 1; j < all.length && j <= i + 2; j++) {
        const nx = all[j].trim();
        if (!nx || /^\d/.test(nx) || JABATAN_RE.test(nx) || nx.length > 80) break;
        if (!/^(DAN|,|&|UMUM|MASYARAKAT|PELINDUNGAN|KETERTIBAN|PERMUKIMAN|KAWASAN|RAKYAT|SOSIAL)/.test(nx)) break;
        s += ' ' + nx;
      }
      // satu baris bisa memuat lebih dari satu "Ketua Bidang" (OCR menggabung baris)
      barisBid.push(...s.split(/\bKETUA\s+BIDANG\b/).slice(1));
    }
    const ada = new Set();
    const gabung = [];
    for (const b of barisBid) {
      const kena = BIDANG.filter(([, re]) => re.test(b)).map(x => x[0]);
      kena.forEach(n => ada.add(n));
      if (kena.length > 1) {
        const g = kena.join(' dan ');
        if (!gabung.includes(g)) gabung.push(g);
      }
    }
    const tanpa = BIDANG.map(b => b[0]).filter(n => !ada.has(n));
    if (tanpa.length) add('err', 'Ketua bidang belum lengkap (' + (6 - tanpa.length) + ' dari 6)', 'Belum ada ketua bidang: ' + tanpa.join('; ') + '. Setiap bidang SPM wajib punya ketua bidang. Bidang yang tugasnya mirip boleh digabung, mis. "Ketua Bidang Pekerjaan Umum dan Perumahan Rakyat".');
    else add('ok', 'Ketua bidang 6 SPM lengkap');
    for (const g of gabung) add('info', 'Bidang ' + g + ' digabung (diperbolehkan)', 'Penggabungan bidang yang tugasnya mirip dibolehkan (paparan Kemendagri).');
  }
  {
    const jabs = rows.map(r => r.jab);
    const src = jabs.length ? jabs.join(' \n ') : flat;
    const punya = re => re.test(src) || re.test(lampFlat || flat);
    const ketua = punya(/(^|\s)KETUA\b(?!\s*:?\s*BIDANG)/m);
    const sekr = punya(/SEKRETARIS(?! DESA)(?! KELURAHAN)/);
    const bend = punya(/BENDAHARA/);
    if (!ketua) add('err', 'Ketua tidak ditemukan', 'Susunan wajib memuat Ketua.');
    if (!sekr) add('err', 'Sekretaris tidak ditemukan', 'Susunan wajib memuat Sekretaris.');
    if (tp) {
      if (!bend) add('err', 'Bendahara belum ada', 'Di SK Tim Pembina, bendahara wajib.');
      if (!punya(/PENASIHAT|PENASEHAT/)) add('err', 'Penasihat tidak ditemukan', 'Di SK Tim Pembina, Penasihat (Kepala Desa/Lurah) wajib.');
      if (ketua && sekr && bend && punya(/PENASIHAT|PENASEHAT/)) add('ok', 'Susunan inti lengkap (Penasihat, Ketua, Sekretaris, Bendahara)');
    } else {
      if (!bend) add('warn', 'Bendahara belum ada', 'Dianjurkan ada Bendahara. Struktur ideal Kemendagri: ketua, sekretaris, bendahara, 6 ketua bidang, dan kader.');
      if (ketua && sekr && bend) add('ok', 'Susunan inti lengkap (Ketua, Sekretaris, Bendahara)');
      const lampTanpaCatatan = (lampFlat || flat).replace(/CATATAN\s*:.*$/, '');
      if (!/\bKADER\b/.test(lampTanpaCatatan)) add('warn', 'Kader belum tercantum', 'Lampiran baru berisi pengurus. Jika ada kader lain (termasuk penerima insentif), cantumkan per bidang. Posyandu dengan SDM terbatas boleh cukup menata ulang SDM yang ada. Kader programatik (TBC, kesehatan jiwa, jumantik, dll.) masuk ke Bidang Kesehatan.');
      else add('ok', 'Kader tercantum di lampiran');
    }
  }

  // 13. Nama Posyandu konsisten
  if (!tp && opt.posyandu) {
    const P = rapiNama(opt.posyandu);
    const seen = new Set(namaPosyanduDiTeks(flatC));
    // toleran salah baca OCR pada angka: "MAWAR I" / "MAWAR l" = "MAWAR 1", "MELATI 1O" = "MELATI 10"
    const kunci = n => n.split(' ').map(t => /^[IL|!]$/.test(t) ? '1' : (/\d/.test(t) && /^[0-9OIL|!]+$/.test(t)) ? t.replace(/[IL|!]/g, '1').replace(/O/g, '0') : t).join(' ');
    const K = kunci(P);
    const sama = n => { const k = kunci(n); return k === K || k.replace(/ /g, '') === K.replace(/ /g, '') || k.startsWith(K + ' '); };
    const beda = [...seen].filter(n => !sama(n));
    if (![...seen].some(sama)) add('err', 'Nama Posyandu "' + opt.posyandu + '" tidak ditemukan di SK', seen.size ? 'Yang tertulis di SK: ' + [...seen].join(', ') : 'Cek penulisan nama Posyandu.');
    else if (beda.length) add('err', 'Nama Posyandu tidak konsisten', 'Ditemukan juga: ' + beda.join(', ') + '. Semua harus tertulis "' + opt.posyandu + '" sesuai nama di SIP.');
    else add('ok', 'Nama Posyandu konsisten: ' + opt.posyandu);
  }

  // 14. Sisa template & salah ketik
  if (has(/\(UNTUK DESA\)|\(UNTUK KELURAHAN\)/) || (has(/APBDES/) && has(/APBD KABUPATEN/)))
    add('err', 'Diktum biaya masih berisi 2 pilihan template', 'Pakai satu kalimat saja: ' + (kel ? 'APBD Kabupaten Tangerang (untuk kelurahan)' : 'APBDesa (untuk desa)') + ', dan hapus tulisan "(Untuk Desa)/(untuk kelurahan)".');
  if (has(/CATATAN\s*:.{0,200}(PENASIHAT YAKNI|DALAM HAL KEPALA DESA|BIDANG-BIDANG DISES|KADER HANYA MELAKSANAKAN)/))
    add('warn', 'Catatan template masih terbawa di lampiran', 'Hapus bagian "Catatan:" berisi petunjuk template.');
  const dup = new Set();
  for (const m of U.matchAll(/\b([A-Z]{3,})[ \t]+\1\b/g)) if (!/^(KALI|DITETAPKAN|TANGGAL|NOMOR)$/.test(m[1])) dup.add(m[1].toLowerCase() + ' ' + m[1].toLowerCase());
  if (dup.size) add('warn', 'Kata dobel: ' + [...dup].slice(0, 6).map(d => '"' + d + '"').join(', '), 'Hapus salah satu kata yang tertulis dua kali.');
  if (/(^|\n)\s*([a-z])\2\.\s/m.test(T) || /(^|\n)\s*(1\d|[2-9]\d)\.\s+(UNDANG|PERATURAN)/m.test(U))
    add('warn', 'Penomoran berantakan', 'Ada penomoran seperti "ee.", "ff." atau "32., 33." pada Menimbang/Mengingat/Diktum. Rapikan jadi a, b, c / 1, 2, 3.');

  add('info', 'Tanda tangan, cap, dan kejelasan scan tidak bisa dicek otomatis', 'Pastikan SK sudah ditandatangani Kepala Desa/Lurah dan dicap.');
  return R;
}

export default { cekSK, deteksi, normNomor, normNama, normalisasiTeks, cocokBulan };
