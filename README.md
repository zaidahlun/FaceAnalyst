# Face Analyst

Website analisis kecantikan/ketampanan wajah berbasis **pengukuran geometris otomatis**.
Semua pemrosesan berjalan **di browser** (client-side) — foto pengguna tidak dikirim ke server manapun.

## Fitur

- Pilih gender (Laki-laki / Perempuan)
- Upload foto (drag & drop / klik) — JPG/PNG, maks 10MB
- Deteksi wajah + 68 landmark + usia + ekspresi (face-api.js)
- Skoring 8 dimensi: simetri, proporsi, struktur tulang, kulit, mata, hidung, bibir, alis
- Laporan lengkap: skor, kategori, kekuatan, area peningkatan, grooming, gaya berpakaian, kesimpulan
- Sketsa kontur wajah dari landmark
- Export laporan ke **PDF** (html2canvas + jsPDF)

## Teknologi

- HTML + TailwindCSS (CDN) + vanilla JS
- [`face-api.js`](https://github.com/justadudewhohacks/face-api.js) (TinyFaceDetector, Landmark68Net, AgeGenderNet, FaceExpressionNet)
- `html2canvas` + `jsPDF`

## Cara Menjalankan

Karena `face-api.js` memuat model via `fetch`, buka lewat web server lokal (jangan `file://`).

```powershell
# Pilih salah satu
npx serve .
# atau
python -m http.server 8080
```

Kemudian buka `http://localhost:8080` (atau port yang ditampilkan).

## Catatan

Analisis ini bersifat **hiburan**. Skor dihitung deterministik dari posisi landmark wajah
(rasio proporsi, simetri, aspect ratio fitur) ditambah sedikit sinyal ekspresi/tekstur kulit.
Ini bukan penilaian nilai diri — kecantikan sejati bersifat subjektif.
