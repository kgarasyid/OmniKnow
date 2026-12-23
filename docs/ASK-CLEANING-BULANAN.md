# Panduan rutin cleaning ASK bulanan

Panduan ini dipakai untuk satu periode ASK setiap kali proses. Raw tetap utuh; hasil dibuat ke staging, diperiksa, lalu menggantikan clean bulan tersebut setelah cocok. Panduan tidak mengunggah data ke CMS, Supabase, atau deployment.

## 1. Siapkan sumber bulan berjalan

| Sumber | Yang harus dicatat |
|---|---|
| Raw ASK terbaru | Nama file lengkap, periode, sheet `Data ASK`, jumlah baris, tanggal diterima, checksum SHA-256 |
| SIAD bulan laporan | Nama file, tanggal snapshot, sheet `v_idam`, tanggal mulai dan akhir kontrak |
| SIAD sebelum pembaruan kontrak | Dipakai jika start date terbaru ternyata perpanjangan kontrak; jangan mengunci tanggal snapshot November untuk bulan berikutnya |
| Mapping final GraPARI | Nama/versi file, ID unit, nama unit, mitra, model, area, regional |
| Mapping final non-GraPARI | Nama/versi file, ID unit, nama unit, CTP, model, area, regional |
| Koreksi yang disetujui | Periode, identitas, baris raw, alasan, nilai sebelum dan sesudah, sumber persetujuan |

Pilih satu raw resmi untuk satu bulan. Jika ada dua versi, tentukan versi yang digunakan sebelum cleaning. Jangan memakai workbook clean sebagai pengganti raw. Arsipkan output aktif sebelum menggantinya.

## 2. Aturan umum

### Header dan isi kolom

- Validasi header berdasarkan nama, bukan posisi kolom semata. Tolak header wajib yang hilang atau duplikat sebelum melanjutkan.
- Periksa NIK, nama, JOB, Job Name, Unit ID, Unit Name, CTP, Business Model, Mitra Pengelola, Area, Regional, A/S/K, kuadran, serta komponen nilai.
- Raw memakai nama kolom TO/iFest sesuai sumber bulan itu. Catat pasangan header raw ke `TO 1`, `TO 2`, `TO 3`, dan `iFest`; jangan menganggap bulan pada nama kolom selalu sama dengan bulan laporan. Simpan `ifest_source_column` pada audit CSV.
- `periode_date` harus menunjuk tanggal pertama bulan laporan. `kpi_included` hanya `1` atau `0`.
- NIK disimpan sebagai teks, termasuk nol depan. Nilai kosong berbeda dari angka nol. Jangan mengubah skor nol yang valid menjadi kosong atau menghapus barisnya.
- `employee_status_siad` pada CSV clean dan workbook review menunjukkan `Aktif` untuk status SIAD `1`, `Tidak Aktif` untuk `0`, atau `Belum terverifikasi` bila NIK tidak ditemukan, nama tidak cocok, atau status tidak dikenal. `contract_end_date_siad` menyimpan tanggal akhir kontrak untuk identitas yang cocok. `employee_status_siad_source` mencatat snapshot yang dipakai dan `siad_cutoff_date` mencatat cut off yang dipilih saat proses. Status dan end date adalah informasi berbeda; keduanya tidak otomatis mengubah `kpi_included` dan tidak boleh dianggap sebagai status historis untuk bulan lain.
- Header Excel clean mengikuti `CMS_COLUMNS` dan `HEADERS` pada `scripts/export-ask-clean-excel-final.py`, saat ini 33 kolom. CSV clean memiliki kolom audit tambahan; yang dibandingkan adalah 33 kolom ekspor yang sama.

### Identitas dan NIK

- Cocokkan NIK dan nama dengan SIAD. Perbedaan kapital/spasi tidak membentuk orang baru.
- Perbedaan nol depan harus diperiksa terhadap identitas SIAD; jangan membuang nol depan seluruh NIK secara massal.
- Untuk NIK lama dan baru yang berbeda, periksa nama serta penguat seperti kontak yang sama. Catat tanggal mulai NIK/penempatan baru dan simpan NIK sebelum bulan itu.
- Nama mirip saja tidak cukup untuk mengganti identitas. Nama yang sama dengan NIK berbeda juga belum tentu orang yang sama.
- Dua NIK yang sudah dikonfirmasi valid tetap disimpan. Jangan digabung hanya karena nama dan unit sama.
- Koreksi nama, NIK, job, dan penempatan adalah keputusan terpisah. Penyesuaian unit tidak otomatis mengubah JOB atau Job Name historis.

### Penempatan menurut bulan start date

Aturan yang disetujui: **sebelum bulan start date tetap ASK lama; mulai bulan start date mengikuti unit dan NIK SIAD.** Berlaku per bulan, termasuk jika start date berada di tengah atau akhir bulan.

| Kondisi | Perlakuan |
|---|---|
| Start date Desember tahun sebelumnya | Semua bulan laporan tahun berikutnya mengikuti referensi tersebut, sepanjang tidak ada riwayat penempatan baru yang menggantikannya |
| Start date Januari | Januari dan bulan sesudahnya mengikuti SIAD |
| Start date Juli | Januari–Juni tetap ASK lama; Juli dan sesudahnya mengikuti SIAD |
| Start date setelah bulan laporan | Bulan laporan tetap ASK lama |
| Unit tetap tetapi kontrak diperbarui | Periksa snapshot sebelum pembaruan; gunakan riwayat kontrak lama yang sudah dikonfirmasi, bukan menganggap tanggal perpanjangan sebagai awal penempatan |
| Antar-snapshot unit berbeda tetapi tanggal sama | Ikuti sumber dan aturan start date yang dipilih untuk periode tersebut; jangan menahan semua kasus hanya karena perbedaan snapshot |

Misalnya, pegawai fiktif berada di E-Care pada ASK Jan–Nov, tetapi referensi yang disetujui mencatat CC mulai Januari atau Desember tahun sebelumnya: Jan–Nov menjadi CC. Jika referensi mulai Juli, Jan–Jun tetap ASK lama dan Juli–Nov menjadi CC.

Tanggal snapshot, start date kontrak dan tanggal mutasi harus dibedakan saat memilih referensi. Start date bukan bukti mutasi lengkap; catatan hasil menyebut bahwa penyesuaian mengikuti aturan start date yang disetujui. Jangan mengubah seluruh riwayat hanya karena ada snapshot yang lebih baru.

Status SIAD `0` atau akhir kontrak pada snapshot belakangan tidak otomatis membatalkan ASK historis, mengganti JOB, atau mengeluarkan baris dari KPI. Simpan tanggal akhir sebagai informasi pemeriksaan. Untuk penyesuaian penempatan, keputusan terakhir memakai bulan start date tanpa otomatis menghentikan penyesuaian pada akhir kontrak. Keputusan KPI tetap diperiksa terpisah.

### ID unit, mitra dan klasifikasi

- Setelah unit tujuan ditentukan, ID unit, nama resmi, mitra, model, CTP, area dan regional harus cocok dengan mapping final yang dipilih.
- GraPARI mengikuti mapping GraPARI final. Call Center/E-Care mengikuti mapping non-GraPARI; keputusan pengelola channel yang berlaku saat panduan dibuat adalah **PT. INFOMEDIA NUSANTARA**.
- `Unit Third Party` menunjukkan vendor orang dan tidak otomatis menjadi Mitra Pengelola unit.
- Label `Headquarter` di kolom location bukan nama GraPARI dan tidak cukup untuk menetapkan unit atau mitra.
- Jika unit departemen/CX Agent tidak ada di mapping, jangan mengarang pasangan GraPARI. Pertahankan ASK dan tandai pasangan unit yang belum tersedia.
- Untuk bulan sebelum start date, gunakan baseline ASK lama yang sudah disetujui, bukan hasil penyesuaian snapshot terbaru yang terlanjur diterapkan.

### KPI, skor dan duplikat

- Perubahan penempatan atau NIK tidak otomatis mengubah skor atau flag KPI.
- Dalam aturan cleaning saat ini, `Non Agent`, `SPV Non Agent`, `TL Non Agent`, `CS SAR`, dan `Non Kuadran` dikecualikan dari KPI. TL/FOS/SPV tanpa label `Non Agent` tidak otomatis dikecualikan.
- A/S/K harus berupa angka 0–100. High adalah ≥80. Periksa kuadran/level terhadap skor dan hitungan Skor Akhir `40% A + 30% S + 30% K`; jangan mengganti skor mentah untuk memaksa kecocokan.
- Periksa komponen TO/tapping/iFest 0–100; tNPS dapat berada pada −100 sampai 100. Kolom komponen yang kosong tidak otomatis sama dengan nol.
- NIK atau ID unit kosong dicatat sebagai masalah identitas/pemetaan; jangan otomatis mengeluarkan KPI jika aturan KPI yang ada masih mengizinkannya.
- Script saat ini menahan semua baris NIK duplikat dalam bulan yang sama dari KPI, kecuali ada keputusan pemilihan baris yang sudah disetujui. Tampilkan dampak KPI dan putuskan baris yang dipakai sebelum memasang hasil baru. Jangan menghapus baris untuk menyembunyikan duplikat.
- Tidak ada di raw bulan ini berarti tidak ada observasi bulan ini. Itu bukan bukti resign atau larangan memasukkan orang tersebut pada bulan berikutnya.

**Keputusan khusus ASK Januari 2026:** cut off laporan `2026-01-31`; status dan `contract_end_date` diambil dari SIAD 26 Januari 2026 hanya jika NIK dan nama cocok. Untuk periode ini `kpi_included=1` bila `Skor Akhir` sumber berisi angka valid 0–100, termasuk nol; jika kosong/tidak valid nilainya `0`. Aturan ini mencakup baris `Non Agent`/`Non Kuadran` yang tetap memiliki nilai. Status SIAD dan end date tidak menentukan KPI. Periode lain tetap memakai aturan umum di atas. Workbook CMS standar tetap 33 kolom; workbook review terpisah memuat status, end date, cut off, dan sumber snapshot.

### Batas review

Tandai hanya masalah yang menghalangi penerapan aturan: identitas belum pasti, start date tidak tersedia, pasangan mapping tidak ada/tidak lengkap, skor/klasifikasi tidak valid, atau duplikat yang belum diputuskan. Catat **bulan yang terkena, alasan konkret dan keputusan sementara**.

Jika pengguna menyetujui tetap ASK, catat sebagai pengecualian yang disetujui untuk periode itu. Jangan menyebutnya sebagai perbedaan tanggal yang belum terselesaikan. Periksa ulang pengecualian ini bulan depan.

## 3. Urutan proses bulanan

Untuk laporan pemeriksaan sebelum data masuk dashboard, jalankan audit baca-saja berikut setelah hasil clean bulanan tersedia:

```sh
python3 -u -B scripts/report-ask-pre-dashboard.py
```

Audit ini membandingkan `selected_columns.csv` (kolom raw yang disimpan saat cleaning), `clean_rows.csv`, keputusan cleaning yang tervalidasi, dan snapshot SIAD pada bulan yang tersedia. Hasilnya berada di `private-data/ask-pre-dashboard-2026/`: `report.html` untuk screenshot ringkasan, `cases.html` untuk kasus before–after yang bisa difilter, `summary.csv` untuk angka per bulan, serta `review_cases.csv` untuk penelusuran per baris. Server lokal menyajikan ringkasan di `/ask-preparation-report` dan detail di `/ask-preparation-cases`. Kartu “NIK diubah” membuka daftar kasus bulan itu; setiap kasus memiliki kotak alasan dan bukti raw, clean, metode keputusan, start date, serta baris rujukan SIAD jika tersedia. Tautan pada ringkasan juga membuka kasus JOB yang berubah atau masih berbeda dari mapping SIAD. Kolom “after” adalah hasil clean yang sudah ada; perbedaan dengan SIAD tetap berstatus review, bukan koreksi otomatis. Februari dan Oktober belum memiliki snapshot SIAD dalam folder yang dipakai, sehingga kolom SIAD bulan tersebut ditandai belum tersedia. Laporan ini tidak mengubah data clean atau dashboard.

### Review keputusan per baris

Mulai dari Januari 2026, jalankan `python3 -B scripts/ask-cleaning-review.py 2026-01`, lalu buka `http://127.0.0.1:5173/ask-cleaning-review?month=2026-01` pada server lokal. Ganti `YYYY-MM` untuk bulan berikutnya setelah file clean bulan itu tersedia. Halaman menampilkan semua data, temuan, nilai/KPI, status SIAD, end date dan cut off bila kolomnya tersedia. Temuan mencakup status belum terverifikasi, status tidak aktif dengan KPI 1, end date sebelum cut off, ketidaksesuaian nilai/KPI, perubahan NIK/unit/JOB, dan catatan cleaning. Satu keputusan per baris dapat berupa terima data clean, perlu koreksi, tahan dari KPI, atau perlu cek SIAD; setiap keputusan memerlukan alasan. Tab Report merangkum temuan dan keputusan serta mengekspor CSV. Ekspor JSON keputusan untuk cadangan atau pindah browser. Keputusan tersimpan di browser lokal dan dikunci ke checksum input; halaman tidak mengubah clean ASK, CMS, atau Supabase. Untuk menerapkan koreksi, review keputusan dan jalankan proses cleaning terpisah ke staging.

1. Isi lembar catatan periode pada bagian 5. Pastikan raw, SIAD dan mapping versi yang dipilih tersedia.
2. Simpan backup clean aktif dan aturan koreksi yang sedang berlaku.
3. Validasi header, jumlah raw, identitas, skor, duplikat dan klasifikasi awal.
4. Pilih riwayat SIAD untuk kasus pembaruan kontrak; susun keputusan per identitas dan bulan. Koreksi harus mengunci nilai raw/baseline agar tidak mengenai orang atau baris lain.
5. Jalankan cleaning ke folder staging. Jangan langsung menimpa folder aktif.
6. Ekspor Excel clean dan catatan. Cocokkan hasil dengan CSV dan sumber.
7. Tampilkan hanya temuan yang perlu keputusan, dengan bulan dan dampaknya. Terapkan persetujuan pada kasus serta periode yang ditentukan.
8. Setelah verifikasi lulus, pasang hasil ke folder aktif bulan tersebut dan simpan laporan pemeriksaan. Orang/bulan di luar cakupan tidak ikut diubah.
9. Upload CMS/Supabase adalah pekerjaan terpisah setelah ada instruksi. Menghasilkan Excel tidak berarti database sudah diperbarui.

### Perintah staging

Contoh untuk **Desember 2026**; ganti path SIAD dengan snapshot bulan berjalan yang benar-benar dipilih:

```sh
python3 -B scripts/clean-ask-raw-final.py private-data/ask-raw-2026 private-data/ask-clean-2026/staging-2026-12 2026-12 "/path/ke/SIAD-bulan-berjalan.xlsx"
python3 -B scripts/export-ask-clean-excel-final.py private-data/ask-clean-2026/staging-2026-12 --split
```

**Batas otomatisasi saat ini:** perintah tersebut menghasilkan draft cleaning dasar dan membaca aturan persetujuan yang tersedia. Keputusan penempatan Jan–Nov tersimpan pada manifest privat yang mengunci bulan/baris, snapshot dan checksum; keputusan bulan baru harus disiapkan dari sumber bulan baru. Sebagian alignment GraPARI pada script masih dibatasi Jan–Nov 2026. Karena itu, untuk Desember jangan langsung menyatakan hasil sudah mengikuti semua aturan mapping sebelum pengecekan dan keputusan periode baru selesai. Panduan ini tidak mengubah batas periode pada script.

Jangan mengganti bulan pada aturan lama agar aturan itu mengenai raw baru. Loader memvalidasi checksum snapshot historis yang dirujuk manifest; simpan snapshot arsip tersebut saat menjalankan ulang.

## 4. Pemeriksaan sebelum hasil dipakai

- [ ] Periode dan versi raw benar; baris kosong struktural tidak ikut dihitung sebagai peserta.
- [ ] Jumlah raw = jumlah clean; baris excluded tetap ada.
- [ ] Total clean = KPI + excluded kebijakan + excluded kualitas, tanpa menghitung pengecualian dua kali.
- [ ] Header Excel clean konsisten; setiap nilai berada pada kolom yang benar.
- [ ] Semua baris dan 33 kolom Excel cocok dengan CSV clean, dengan toleransi representasi desimal Excel yang kecil.
- [ ] NIK tetap teks; nama/ID tidak bergeser; `periode_date` dan flag KPI valid.
- [ ] TO/iFest mengacu kolom raw yang tepat; nilai nol dan kosong tidak tertukar.
- [ ] Bulan sebelum start date cocok dengan baseline ASK lama; bulan sesudahnya cocok dengan referensi dan mapping yang disetujui.
- [ ] Perpanjangan kontrak sudah dibandingkan dengan snapshot sebelumnya; tanggal lama yang relevan tidak terlewat.
- [ ] Unit, ID, mitra, channel, model dan wilayah yang diterapkan cocok dengan master.
- [ ] Tidak ada duplikat baru akibat koreksi NIK. Dua NIK valid tidak digabung tanpa keputusan.
- [ ] Skor/JOB/KPI yang tidak termasuk cakupan perubahan tetap sama; perubahan KPI yang memang disetujui direkonsiliasi tersendiri.
- [ ] Semua pengecualian memiliki bulan, alasan, keputusan sementara dan sumber persetujuan.
- [ ] Excel yang tersimpan sudah dibaca ulang, jumlah baris/KPI cocok, dan file sumber tidak berubah.
- [ ] Bukti pemeriksaan dan backup tersedia; belum ada upload database tanpa instruksi.

Jika kode cleaning/ekspor diubah, jalankan regresi yang relevan serta `npm run build` dan `npm run check` sebelum hasil dipakai.

## 5. Template catatan periode

Gunakan [template siap salin](templates/ASK-CATATAN-BULANAN-TEMPLATE.md) untuk memulai periode baru.

Salin bagian ini ke folder privat review bulan berjalan. Jangan memasukkan data pegawai ke dokumen panduan umum atau Git.

```text
Periode:
Tanggal proses / pemeriksa:
Raw ASK resmi / checksum / sheet:
SIAD utama / checksum / sheet:
SIAD pembanding riwayat / checksum:
Mapping GraPARI / non-GraPARI / versi:
Folder backup:
Folder staging:

Jumlah raw:
Jumlah clean:
KPI / excluded kebijakan / excluded kualitas:
High Attitude / Skill / Knowledge:
Jumlah duplikat dan keputusan:
Jumlah header/kolom dan hasil pencocokan Excel–CSV:

Koreksi periode ini:
NIK | nama | bulan | bidang | nilai lama | nilai baru | start date | sumber | persetujuan

Pengecualian periode ini:
NIK | nama | bulan | alasan | perlakuan sementara | perlu cek ulang bulan depan

Hasil verifikasi sebelum/sesudah:
File output aktif:
Tanggal pemasangan:
Status Supabase: belum diubah / diubah berdasarkan instruksi terpisah
```

## 6. Pemisahan koreksi historis

Lampiran khusus November 2026 berada pada folder privat `private-data/ask-review-siad-jan-nov/siad77-start-date-final/PANDUAN-KOREKSI-NOVEMBER-2026.md`. Isinya merupakan riwayat keputusan untuk November dan rujukan kasus Jan–Nov, bukan aturan permanen atau daftar larangan orang untuk bulan berikutnya.

Dokumen ini memandu proses. Rincian implementasi, histori keputusan dan loader tersedia di [DATABASE-WORKFLOW.md](DATABASE-WORKFLOW.md).
