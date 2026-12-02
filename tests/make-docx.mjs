// Membuat tests/fixtures/11-pengurus-benar.docx (SK Kepengurusan lengkap dengan tabel lampiran)
// Jalankan: node tests/make-docx.mjs
import fs from 'node:fs';
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, PageBreak } from 'docx';

const P = (t, o = {}) => new Paragraph({ alignment: o.center ? AlignmentType.CENTER : undefined, children: [new TextRun({ text: t, bold: !!o.bold })] });
const cell = t => new TableCell({ children: [P(t)] });
const row = cells => new TableRow({ children: cells.map(cell) });

const susunan = [
  ['NO', 'NAMA', 'JABATAN'],
  ['1', 'HJ. SITI AMINAH, S.Pd', 'Ketua'],
  ['2', 'NURHAYATI', 'Sekretaris'],
  ['3', 'ROSIDAH', 'Bendahara'],
  ['4', 'AHMAD FAUZI, S.Pd.I', 'Ketua Bidang Pendidikan'],
  ['5', 'YULIANI, Amd.Keb', 'Ketua Bidang Kesehatan'],
  ['6', 'SAEPUDIN', 'Ketua Bidang Pekerjaan Umum dan Perumahan Rakyat'],
  ['7', 'SUHENDRA', 'Ketua Bidang Ketenteraman, Ketertiban Umum, dan Pelindungan Masyarakat'],
  ['8', 'MASITOH', 'Ketua Bidang Sosial'],
  ['9', 'ENENG KURNIASIH', 'Kader Bidang Kesehatan'],
  ['10', 'LILIS SURYANI', 'Kader Bidang Kesehatan (TBC)'],
  ['11', 'TATI HARYATI', 'Kader Bidang Pendidikan'],
];

const lampHead = [
  ['LAMPIRAN', ':', 'KEPUTUSAN KEPALA DESA CARENANG'],
  ['NOMOR', ':', '188/12/Ds.Crp/XI/2026'],
  ['TANGGAL', ':', '20 November 2026'],
  ['TENTANG', ':', 'KEPENGURUSAN POS PELAYANAN TERPADU MAWAR 1 DESA CARENANG MASA BAKTI 2026-2031'],
];

const doc = new Document({
  sections: [{
    children: [
      P('KEPALA DESA CARENANG', { center: true, bold: true }),
      P('KABUPATEN TANGERANG', { center: true, bold: true }),
      P(''),
      P('KEPUTUSAN KEPALA DESA CARENANG', { center: true, bold: true }),
      P('NOMOR : 188/12/Ds.Crp/XI/2026', { center: true }),
      P('TENTANG', { center: true }),
      P('KEPENGURUSAN POS PELAYANAN TERPADU MAWAR 1 DESA CARENANG KECAMATAN CISOKA MASA BAKTI 2026-2031', { center: true, bold: true }),
      P('DENGAN RAHMAT TUHAN YANG MAHA ESA', { center: true }),
      P('KEPALA DESA CARENANG,', { center: true }),
      P('Menimbang : a. bahwa dalam rangka meningkatkan pelayanan dasar kepada masyarakat sesuai standar pelayanan minimal di desa, perlu dibentuk kepengurusan Pos Pelayanan Terpadu;'),
      P('b. bahwa berdasarkan pertimbangan sebagaimana dimaksud dalam huruf a, perlu menetapkan Keputusan Kepala Desa tentang Kepengurusan Pos Pelayanan Terpadu Mawar 1 Desa Carenang;'),
      P('Mengingat : 1. Undang-Undang Nomor 6 Tahun 2014 tentang Desa sebagaimana telah diubah terakhir dengan Undang-Undang Nomor 3 Tahun 2024;'),
      P('2. Peraturan Pemerintah Nomor 16 Tahun 2026 tentang Peraturan Pelaksanaan Undang-Undang tentang Desa;'),
      P('3. Peraturan Menteri Dalam Negeri Nomor 13 Tahun 2024 tentang Pos Pelayanan Terpadu;'),
      P('Memperhatikan : Keputusan Menteri Dalam Negeri Nomor 400.5-1935 Tahun 2026 tentang Tata Cara Pemberian Nomor Registrasi Pos Pelayanan Terpadu;'),
      P('MEMUTUSKAN:', { center: true, bold: true }),
      P('Menetapkan : KEPUTUSAN KEPALA DESA CARENANG TENTANG KEPENGURUSAN POS PELAYANAN TERPADU MAWAR 1 DESA CARENANG.'),
      P('KESATU : Membentuk Kepengurusan Pos Pelayanan Terpadu Mawar 1 Desa Carenang dengan susunan sebagaimana tercantum dalam Lampiran yang merupakan bagian tidak terpisahkan dari Keputusan ini.'),
      P('KEDUA : Pengurus Posyandu mempunyai tugas mengelola pelayanan 6 bidang standar pelayanan minimal di Desa Carenang.'),
      P('KETIGA : Segala biaya yang timbul akibat ditetapkannya Keputusan ini dibebankan pada APBDesa Carenang.'),
      P('KEEMPAT : Keputusan ini mulai berlaku pada tanggal ditetapkan.'),
      P('Ditetapkan di Carenang'),
      P('pada tanggal 20 November 2026'),
      P('KEPALA DESA CARENANG,'),
      P(''), P('H. MUHAMAD SOLEH'),
      new Paragraph({ children: [new PageBreak()] }),
      new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: lampHead.map(row) }),
      P(''),
      P('SUSUNAN KEPENGURUSAN POSYANDU MAWAR 1', { center: true, bold: true }),
      new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: susunan.map(row) }),
      P(''),
      P('KEPALA DESA CARENANG,'),
      P(''), P('H. MUHAMAD SOLEH'),
    ],
  }],
});

const out = new URL('./fixtures/11-pengurus-benar.docx', import.meta.url);
fs.writeFileSync(out, await Packer.toBuffer(doc));
console.log('Dibuat:', out.pathname);
