# Workflow database bulanan OmniKnow

Panduan operasional cleaning ASK ada di [ASK-CLEANING-BULANAN.md](ASK-CLEANING-BULANAN.md), dengan [template catatan per periode](templates/ASK-CATATAN-BULANAN-TEMPLATE.md). Koreksi khusus November dan data identitas tetap berada pada lampiran privat, terpisah dari aturan rutin. Bagian historis di bawah menjelaskan keputusan pada saat proses dilakukan; jangan menyalin seluruh pengecualian historis ke bulan baru.

PostgreSQL menyimpan status impor, hasil validasi, dan versi report yang aktif. File sumber disimpan di penyimpanan privat. Setiap angka yang dipublikasikan terikat ke versi report dan periode data yang dipakai. Perubahan setelah bulan ditutup menghasilkan revisi baru.

Migrasi [001_reporting_workflow.sql](../database/001_reporting_workflow.sql) menyiapkan tabel kontrol impor, manifest sumber, hasil KPI per rilis, dan fungsi publikasi atomik. Migrasi [002_ask_detail.sql](../database/002_ask_detail.sql) menambahkan penampungan baris sumber, identitas SIAD, dan detail ASK per batch. Tabel detail Training, Tryout, tapping, dan Bad Ticket masih mengikuti rancangan kontrak di bawah dan belum dibuat.

## Pembagian pekerjaan Python dan PostgreSQL

Python membaca workbook menggunakan pembaca di `scripts/xlsx_rows.py`, mengidentifikasi header, menormalkan label, dan memvalidasi nilai. PostgreSQL menyimpan asal data, identitas, hasil cleaning, dan versi laporan. Pembaca Python yang ada menjadi referensi aturan perhitungan. Loader PostgreSQL dan koneksi API ke database masih perlu diimplementasikan.

### Dry run cleaning ASK sebelum database

Jalankan **satu bulan per proses**, misalnya `python3 -B scripts/clean-ask-raw-final.py private-data/ask-raw-2026 private-data/ask-clean-2026/2026-10 2026-10` dari akar proyek. Di Colab, gunakan `notebooks/ASK_Cleaning_Per_Bulan_Colab.ipynb`: isi periode, pilih file, lihat daftar kolom, tentukan kolom tambahan, lalu jalankan cleaning dan unduh satu Excel bulan itu. Kolom inti ASK selalu dipilih; kolom tambahan mengikuti pilihan operator.

Script hanya membaca workbook sumber dan menulis empat CSV privat yang diabaikan Git: `selected_columns.csv` (nilai sumber dari kolom terpilih), `clean_rows.csv` (nilai yang dinormalkan dan flag KPI), `issues.csv` (temuan menurut nomor baris Excel), serta `reconciliation.csv` (jumlah dan tiga hitungan High untuk satu bulan). Output bulan tersebut diganti setelah file berhasil diproses. Sheet `Data ASK` Juni tidak memiliki kolom nama; NIK tetap dipertahankan dan nama dibiarkan kosong. Excel review berisi sheet Ringkasan, Temuan, Kolom Terpilih, dan Data Clean.

Kolom pengelola pada hasil clean dan Excel memakai `mitra_pengelola` / `Mitra Pengelola`. Untuk Call Center dan E-Care, nilai `Unit Third Party` raw yang terisi menjadi sumber kolom ini; jika `Unit Third Party` kosong, nilai `Mitra Pengelola` raw dipertahankan. Untuk GraPARI, nilai berasal dari `Mitra Pengelola` raw dengan aturan koreksi yang dijelaskan di bawah. Kedua nilai raw tetap tersedia di `selected_columns.csv` dan sheet Kolom Terpilih pada catatan cleaning. Perubahan sumber dicatat sebagai `sourced_call_center_mitra_from_third_party` atau `sourced_ecare_mitra_from_third_party` dan tidak mengubah baris, skor, maupun aturan KPI. CSV clean berformat lama harus diproses ulang sebelum diekspor.

Khusus Call Center dan E-Care November 2026, ketika kedua kolom raw kosong, `Mitra Pengelola` diambil dari `company_or_vendor` pada sheet `clean data` SIAD jika NIK, nama, Unit ID, nama unit, dan CTP cocok tepat setelah normalisasi kapital/spasi/tanda baca, vendor terisi, dan masa kontrak SIAD setidaknya beririsan dengan November. Bila NIK ASK tidak ditemukan, nama harus cocok ke tepat satu baris SIAD dan empat atribut lain tetap harus cocok; NIK raw tidak diganti dan `identity_review = 1`. Kontrak yang hanya mencakup sebagian November ditandai untuk review tanggal penempatan. Nilai raw dan sumber SIAD tetap dicatat. Baris ambigu atau kontrak di luar November dibiarkan kosong.

Koreksi Mitra Pengelola yang disetujui pengguna disimpan secara privat pada `private-data/mapping/mapping final/ask-approved-operator-corrections.json`. Setiap aturan mengunci bulan, NIK raw, nama raw, Unit ID raw, nama unit raw, dan nilai mitra raw sebelum menggantinya dengan nilai yang disetujui. Koreksi dicatat sebagai `corrected_mitra_pengelola_approved`; nilai asli tetap tersedia pada Kolom Terpilih. Simpan file persetujuan ini bersama input privat agar cleaning dapat diulang dengan hasil yang sama.

Pasangan ejaan mitra yang disetujui disimpan pada `ask-approved-operator-aliases.json` di folder mapping final yang sama. Aturan tanpa `period` berlaku pada bulan mana pun saat cleaning bulan tersebut dijalankan; `period` opsional membatasi aturan ke bulan tertentu. Standardisasi hanya berlaku jika nama raw dan nama mitra mapping unit cocok dengan pasangan persetujuan, dengan PT dan CV tetap dibedakan. Hasil memakai tulisan mapping persis dan dicatat sebagai `standardized_mitra_pengelola_mapping_approved`. Perubahan aturan tidak dengan sendirinya memproses ulang file bulan lain, dan pasangan perusahaan lainnya tidak otomatis diganti.

Kapital, spasi dan tanda baca nama perusahaan GraPARI yang sama diseragamkan ke ejaan unik pada mapping final, tanpa mengganti perusahaan atau badan usaha PT/CV. Hal ini juga berlaku pada unit lama jika nama perusahaannya ditemukan secara tepat setelah normalisasi. Perubahan dicatat sebagai `standardized_mitra_pengelola_spelling`. Unit yang ditunda dicantumkan pada `ask-operator-formatting-policy.json` melalui `deferred_units`; nilai Mitra Pengelola unit tersebut dipertahankan, termasuk kasus MDP Palembang yang belum diputuskan. Vendor Arifindo yang berbeda dari pengelola mapping tetap mengikuti ASK, sesuai keputusan pengguna.

Kolom ASK yang selalu dipilih mencakup `Job Name`, `TO 1/2/3` bulan laporan, satu kolom `iFest`, `TO - iFEST`, A/S/K, `Skor Akhir`, ketiga Level A/S/K, `Kuadran ASK`, `Recommendation ASK`, dan `Talent Pool`, selain NIK, job, CTP, model, unit, area, dan regional. `Notes QA` dari raw juga disertakan otomatis bila kolomnya tersedia dan diteruskan tanpa perubahan ke CSV serta Excel clean. Header `TO 1 Sep` dinormalkan ke `to_1` untuk September; aturan yang sama berlaku pada TO 2 dan TO 3 setiap bulan. Header iFest bisa mengacu pada bulan lain, misalnya `iFest jul` di file September, sehingga `ifest_source_column` disimpan bersama nilai `ifest`. `Skor Akhir` dihitung ulang dengan 40% A, 30% S, 30% K dan dibandingkan dengan `Skor Akhir` sumber menggunakan toleransi 0,0001 untuk selisih presisi Excel. Kedua nilai disimpan terpisah di hasil clean. Kolom tambahan lain dapat dipilih jika tersedia.

Aturan dry run memetakan `Mitra` ke `MOMO`, variasi `E-Care` ke satu CTP, dan skor valid ke desimal 0–100. Non Agent, CS SAR, dan Non Kuadran tidak masuk KPI. Nilai di luar rentang, kuadran yang tidak dikenal atau tidak cocok dengan skor, serta segmen yang tidak dapat dipetakan juga tidak masuk KPI sampai ditinjau. Baris dengan NIK kosong tetap dapat masuk hitungan agregat jika skor dan segmennya valid, tetapi `identity_review = 1` dan belum dapat dimasukkan ke `ask_observation` yang mewajibkan `agent_id`. Ini mempertahankan rekonsiliasi PPT tanpa mengarang identitas. Unit ID yang kosong ditandai untuk review namun tidak mengubah hitungan nasional. File sumber tidak diperbaiki otomatis.

Untuk GraPARI yang cocok dengan mapping final, `Unit Name`, `Area`, dan `Regional` mengikuti kolom `New Name GraPARI 2026`, `Area`, dan `Region` persis seperti tertulis di master. Alias regional pada raw ASK (`East Jakarta`, `Jakarta dan Banten`, `Jabar`) dinormalkan menjadi ejaan master (`Eastern Jabotabek`, `Jakarta Banten`, `Jawa Barat`) juga untuk channel lain. Nama GraPARI yang tidak ditemukan di mapping tidak ditebak dan perlu review.

Model GraPARI kosong hanya diisi dari `Bisnis Model` mapping final jika nama unit, regional, area, dan Unit ID yang tersedia cocok. Jika tidak cocok, model tetap kosong dan dicatat. NIK kosong hanya diisi jika nama yang sama (setelah normalisasi spasi dan kapitalisasi) menunjuk satu NIK unik di SIAD; jika tidak, tetap kosong dan dicatat. Jika satu NIK muncul lebih dari sekali dalam workbook bulanan, semua kemunculannya ditandai dan dikeluarkan dari KPI sampai duplikat diputuskan. Alur yang dituju adalah workbook ASK clean yang sudah direview → Supabase `public.ask_employees` → dashboard ketika flag laporan Supabase aktif. CMS memiliki upload Excel/CSV dan mode ganti bulan. Untuk upload, gunakan ekspor `--cms` dari `scripts/export-ask-clean-excel-final.py`: file ini menyimpan seluruh baris dengan `Notes QA` raw dan kolom `kpi_included` (1/0), tanpa `Unit Third Party` dan tiga kolom rincian audit (`Alasan Excluded Quality`, `Kolom Imputasi`, `Sumber SIAD`). File Data Clean dari `--split` memakai format yang sama. Baris 1 di atas, baris 0 di bawah dan merah. Migrasi `database/006_ask_clean_upload.sql` menyiapkan kolom `kpi_included` dengan nilai default `true` bagi data lama; pembaca dashboard kini memakai flag itu. Terapkan migrasi pada Supabase yang dituju sebelum menggunakan pembaca baru atau mengunggah file clean. Cocokkan jumlah baris serta KPI sebelum mengganti bulan; upload CMS saat ini menghapus bulan lama lalu memasukkan batch baru secara bertahap, sehingga kegagalan dapat meninggalkan data parsial.

Pada 13 Desember 2026, ASK clean Januari–November diunggah ke proyek Supabase Omniknow (`xypuhvuthmtgvlpbnmtv`) melalui tabel sementara privat lalu diganti dalam satu transaksi. Hasil akhir `public.ask_employees`: 58.201 baris, 54.562 `kpi_included=true`, dan 3.639 `false`. Jumlah baris, flag KPI, jumlah `Notes QA`, jumlah `Mitra Pengelola`, dan total `Skor Akhir` cocok dengan CSV clean per bulan. Kolom `unit_third_party` tetap ada tetapi seluruh baris baru bernilai `NULL`. Salinan 54.563 baris sebelum penggantian disimpan di `ask_import_20261213.backup_ask` untuk pemulihan; tabel sementara unggah sudah dihapus. Perubahan pembaca dashboard dan validasi CMS dalam checkout ini belum otomatis terpasang pada deployment produksi.

Pembaca Supabase dalam checkout ini hanya menghitung `kpi_included=true` untuk KPI. Ekspor **Dashboard → Download Excel → ASK CSR** menyertakan baris `true` dan `false` dari rentang bulan terpilih; kolom `Status_KPI` berisi `1` atau `0`, dan baris `0` diberi warna merah. Ekspor itu menampilkan kolom ringkasan ASK, bukan seluruh 33 kolom file clean. Perilaku ini baru berlaku pada deployment setelah perubahan kode dipasang.

Pemeriksaan lanjutan pada 13 Desember 2026 membaca langsung sebelas workbook `ASK_Data_Clean_YYYY-MM.xlsx` sheet `Data ASK` dan mengunggah isinya ke tabel sementara privat. `clean_rows.csv` berisi 45 kolom termasuk audit, sedangkan sheet Excel berisi 33 kolom upload. Pada kolom angka, 25.153 sel berbeda dari representasi desimal CSV paling banyak `7e-15` akibat konversi angka Excel. Sebanyak 16.133 nilai `Recommendation ASK` memiliki apostrof pelindung sebelum awalan `++`; apostrof tersebut dilepas saat pemeriksaan agar teks rekomendasi tidak berubah. Perbandingan multiset seluruh 33 kolom antara hasil pembacaan Excel yang dinormalisasi dan `public.ask_employees` menunjukkan nol baris berbeda pada kedua arah. Karena itu tabel aktif tidak diganti ulang dan `id` baris tetap. Tabel sementara Excel dihapus; salinan privat `ask_import_excel_20261213.backup_ask` masih disimpan.

Mulai dari sumber ASK dengan `source_key = 'ask'`. Setiap file dan versi parser menghasilkan batch yang bisa dilacak. Semua baris data masuk ke `source_row.cells` dengan nama sheet dan nomor baris Excel sebenarnya. Header dan baris kosong struktural tidak dihitung sebagai baris data. Payload JSON menyimpan label kolom dan nilai sumber sebelum normalisasi. File Excel asli tetap diarsipkan secara privat agar formula, format, dan tipe sel dapat diperiksa ulang.

Untuk backfill mulai Januari, gunakan satu workbook per bulan dan tahun yang jelas: `ASK_YYYY-MM.xlsx`, misalnya `ASK_2026-01.xlsx`. Pembaca laporan juga mengenali nama lama `Data Attitude Skill Knowledge - Januari 2026.xlsx` sampai Desember, tetapi nama baku lebih aman. Jika dua file menunjuk bulan yang sama, pembaca menolak keduanya sampai operator memilih file resmi. Periode diambil dari nama file dan harus dicocokkan dengan isi file sebelum batch divalidasi. Jangan menyimpulkan tahun dari bulan saja.

Aturan cleaning tahap pertama mengikuti kebutuhan berikut.

- NIK SIAD disimpan sebagai teks. NIK kosong atau duplikat dicatat sebagai temuan, dan identitas berbeda tidak digabung hanya karena namanya mirip.
- Nilai kosong tetap `NULL`. Nilai nol tetap nol. Nilai nonnumerik, tak hingga, dan di luar 0–100 menjadi temuan validasi sebelum detail disimpan.
- CTP dikenal dipetakan ke GraPARI, Call Center, atau E-Care. Label yang belum dikenal tetap tersimpan pada baris sumber dan hasil mapping diisi `NULL`.
- Model GraPARI yang kosong tetap belum terklasifikasi. Record dipertahankan dengan `eligible = false` dan alasan pengecualian skor ASK.
- Nama, role, unit, area, dan region disimpan pada observasi per batch agar perpindahan agen tidak mengubah riwayat laporan.
- Baris berstatus `accepted` berarti berhasil masuk detail. Flag `eligible` menentukan apakah observasi tersebut masuk perhitungan skor. Keduanya memiliki fungsi berbeda.
- Batch ASK dapat divalidasi setelah seluruh baris diputuskan, jumlah baris cocok, detail tersedia untuk setiap baris accepted, dan seluruh temuan blocking diselesaikan. Batch final beserta baris dan detailnya dikunci oleh trigger.

Loader harus memasukkan batch, baris, identitas, detail, dan hasil validasi dalam transaksi. Untuk retry, gunakan keunikan `(report_month, source_key, sha256, parser_version)` dan ambil batch yang sudah ada. File koreksi menghasilkan batch baru, lalu dipilih pada revisi laporan baru. Jangan menghitung semua batch sekaligus karena koreksi akan terhitung ganda. View `active_ask_observations` memilih detail dari sumber ASK pada rilis aktif.

Database ini menyimpan identitas individu. Berikan akses detail kepada backend yang berwenang. Konfigurasi akun database dan izin pembaca mengikuti kebutuhan deployment. Kedua migrasi belum menyambungkan dashboard atau memindahkan data produksi.

## Siklus penutupan bulan

```text
File Excel / export sumber
         ↓
Arsip privat → daftar batch dan periode yang dicakup
         ↓
Staging → cleaning → cocokkan identitas, unit, dan sesi
         ↓
Validasi per file → rekonsiliasi antar sumber → hitung KPI
         ↓
Review rilis draft → publish satu versi per bulan
         ↓
Koreksi berikutnya → draft revisi baru → review dan publish
```

1. **Tetapkan periode dan daftar sumber.** Data owner menetapkan cut-off dan slot file yang wajib masuk. Slot terpisah dipakai untuk export yang memiliki cakupan berbeda, misalnya Tryout W2 Basic Susulan 1 dan Susulan 2. Catat slot opsional yang parsial atau belum masuk.
2. **Terima file.** Operator memasukkan bulan report, slot, cakupan tanggal, cut-off, nama objek privat, hash SHA-256, dan versi parser. Untuk kombinasi bulan, slot, file, dan versi parser yang sama, ambil kembali ID batch yang sudah ada. File revisi mendapat batch baru. Angka bulan sebelumnya tetap menggunakan batch yang dipilih pada rilis sebelumnya.
3. **Validasi tiap batch.** Baca sheet yang ditetapkan untuk sumber itu. Simpan referensi nama sheet dan nomor baris pada temuan validasi. Cocokkan kode dengan tabel master. Setelah review, batch berstatus `validated` jika hasil validasi diterima atau `rejected` jika file perlu diganti. Untuk batch yang diterima, jumlah baris terbaca harus sama dengan jumlah diterima ditambah jumlah dikeluarkan.
4. **Hitung rilis draft.** Pilih satu batch tervalidasi per slot yang tersedia. Cek bahwa manifest draft memuat seluruh slot yang ditetapkan data owner. Hitung KPI dengan aturan yang berlaku di periode itu. Simpan nilai, satuan, pembilang, pembagi bila relevan, dan cakupan tanggal. Tandai `partial` jika sebagian cakupan tersedia dan `missing` jika nilai belum tersedia.
5. **Review dan publish.** Reviewer mencocokkan hasil dengan angka kontrol, meninjau pengecualian dan cakupan parsial, lalu memanggil `reporting.publish_release`. Fungsi mengecek kelengkapan sumber wajib pada manifest, status batch, dan keberadaan KPI. Penandaan rilis dan perubahan versi aktif terjadi dalam satu transaksi.
6. **Koreksi.** Pelihara nomor revisi yang meningkat per bulan. Susun rilis baru menggunakan batch yang masih berlaku dan batch koreksi. Tulis alasan revisi dan cek selisih KPI sebelum publish. Untuk mengembalikan isi rilis terdahulu, salin batch dan hasilnya ke revisi baru dan catat alasan pemulihan.

Bulan report disimpan sebagai tanggal pertama bulan, misalnya `2026-10-01`. Tanggal kejadian mengikuti sumber. Cakupan file atau KPI bisa berbeda dari bulan report, seperti iFest Juli yang dipakai di ASK September. Nilai nol berarti kejadian atau skor terukur nol. Nilai `NULL` pada KPI dengan status `missing` berarti belum tersedia. Gunakan September sebagai periode pembagi pertumbuhan Oktober dan poin persentase untuk selisih proporsi.

## Kontrak sumber dan struktur detail

| Sumber | Satu baris mewakili | Kolom dan hubungan minimum | Aturan validasi |
|---|---|---|---|
| **SIAD dan daftar unit** | Satu penempatan CSR pada satu periode berlaku | `agent_id`, NIK SIAD, status, kode unit, CTP, region, role, tanggal mulai kontrak dan masa berlaku penempatan | Pertahankan NIK sebagai teks. Simpan perpindahan unit sebagai riwayat. Gunakan snapshot penutupan bulan untuk periode terkait dan simpan mapping NIK CSDM, Login ID, serta email per sistem sumber. |
| **ASK** | Satu skor final per CSR per bulan | `agent_id`, periode, CTP, unit, model, role, A, S, K, kuadran, sumber skor, dan versi aturan | Impor tab `Data ASK`. Validasi A/S/K 0–100 dan NIK unik dalam file. Gunakan High ≥80 per dimensi. Catat skor turunan tim/leader dan identitas atau model yang belum cocok. |
| **Tapping dan tNPS** | Satu komponen tapping atau satu respons tNPS | ID penilaian atau transaksi, identitas yang tersedia, tanggal penilaian/survei, parameter, hasil, kategori, wilayah, dan sumber | Samakan nama parameter melalui mapping. Hitung tNPS People dari respons valid bulan survei. Klasifikasikan Promoter/Passive/Detractor, catat pembagi, dan tandai dimensi wilayah yang rusak. |
| **Tryout dan iFest** | Satu peserta eligible per sesi, satu attempt, atau satu jawaban | `session_id`, minggu, tanggal, utama/susulan, level, `agent_id` atau identitas sumber, `attempt_id`, timestamp, ID dan versi soal | Simpan attempt asli. Tentukan attempt yang dihitung sesuai kebijakan sesi dan koreksi resmi. Participation rate membutuhkan roster eligible. Simpan bulan dan kuartal iFest sesuai tanggal event. |
| **Training dan feedback** | Satu sesi, satu kehadiran per peserta dan sesi, satu attempt pre/post, atau satu respons survei | Program, `session_id`, tanggal, batch, metode, `agent_id`, kehadiran, jenis tes, skor, ID respons, timestamp | Pasangkan pre/post menggunakan peserta dan sesi. Kehadiran di dua sesi menghasilkan dua catatan. Gunakan timestamp untuk analisis respons jika belum bisa dihubungkan ke sesi. |
| **Bad Ticket** | Satu temuan tiket atau satu baris agregat resmi per periode dan cakupan | `ticket_id` bila tersedia, sumber, periode input, tanggal pembuatan, CTP, produk Fixed/Mobile, unit, kategori, symptom, serta pembagi bila ada | Bedakan jumlah temuan dari tiket unik. Verifikasi pengulangan ID sebelum menghapus baris. Simpan sumber agregat Mobile pada grain bulan dan area sampai raw tersedia. Untuk rate, gunakan total tiket yang sesuai cakupan. |
| **Program dan profil CCKCM** | Satu aktivitas program atau satu snapshot headcount per cakupan | ID program, tanggal, PIC, status, satuan, jumlah, CTP/unit bila tersedia, dan sumber bukti | Pisahkan rencana dan realisasi. Gunakan definisi populasi report saat membandingkan headcount dan nilai program lintas bulan. |

Di lapisan detail, gunakan ID internal `agent_id`, `unit_id`, dan `session_id` untuk join. Setiap record hasil cleaning menyimpan `batch_id` dan referensi baris sumber. Simpan fakta berdasarkan batch agar perhitungan rilis lama masih bisa diulang. Data identitas dan file sumber berada pada penyimpanan terbatas. Akses pembaca report cukup melalui view `reporting.active_metrics`.

## Rekonsiliasi saat backfill

| Pemeriksaan | Angka kontrol | Keputusan ketika ada selisih |
|---|---|---|
| ASK September | 5.068 CSR dengan A/S/K lengkap. High A/S/K 3.957 / 4.461 / 4.162. | Cek tab, cakupan CSR, filter Non Agent/CS SAR, skor tidak lengkap, dan mapping model. Cocokkan ke Monthly Update ASK September slide 3. |
| ASK Oktober | PPT: 5.166 CSR; High A/S/K 3.775 / 4.438 / 4.319. Pembaca dashboard lama menghasilkan 5.165 / 3.774 / 4.438 / 4.319 karena melewati satu NIK kosong. | Dry run mempertahankan baris `Data ASK!5521` sebagai skor provisional dengan `identity_review = 1`, tanpa mengisi NIK. Baris `5518` dengan model GraPARI kosong tetap di luar KPI. Cocokkan identitas terhadap sumber resmi sebelum impor detail. |
| Training | Agustus–Oktober 785 kehadiran dari 43 sesi. September 360/19 dan Oktober 280/18. Pasangan pre/post valid Oktober 225. | Cek duplikasi lintas tab, batch yang kosong, dan pemisahan kehadiran per sesi. Cocokkan dengan CCKCM hlm. 21. |
| Bad Ticket | GraPARI Fixed 371 → 734 dan Mobile 320 → 262. Call Center Fixed + Mobile 1.649 → 1.126. | Gunakan cakupan yang setara. Rincian per site Call Center berasal dari CCKCM hlm. 23. Cakupan E-Care Oktober hanya minggu 1–3 dan diberi status parsial. |
| tNPS People dan Tryout | tNPS nasional memakai bulan survei. Tryout November memiliki lima export susulan Week 2 dan 2.147 baris attempt. | Wilayah tNPS Oktober perlu mapping yang terverifikasi. Participation rate November menunggu roster eligible dan cakupan sesi yang diperlukan. |

Sumber kontrol mencakup workbook Data ASK Agustus–Oktober, Monthly Update ASK September, Recap Report Training, Performance Bad Ticket GraPARI Agustus–Oktober, Monthly Report Dept CCKCM Oktober, dan lima export Tryout November.

## Penggunaan migrasi

Jalankan migrasi di database PostgreSQL yang dipilih untuk lingkungan pengembangan. `DATABASE_URL` berasal dari konfigurasi lingkungan.

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/001_reporting_workflow.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/002_ask_detail.sql
```

Jalankan migrasi sesuai urutan, masing-masing satu kali pada database pengembangan. Jika migrasi pertama sudah diterapkan, lanjutkan dengan migrasi kedua.

Setelah loader mengisi batch, temuan validasi, manifest, dan KPI draft, akun reviewer menjalankan fungsi publikasi dengan identitas reviewer dari sesi autentikasi. Contoh `42` mewakili ID rilis yang sudah direkonsiliasi.

```sql
SELECT reporting.publish_release(42, 'reviewer-verified-id');

SELECT report_month, revision, metric_key, scope_key, value, coverage
FROM reporting.active_metrics
WHERE report_month = DATE '2026-10-01'
ORDER BY metric_key, scope_key;
```

Berikan hak akses sesuai peran pada konfigurasi deployment. Loader mengisi draft dan melakukan validasi, sementara reviewer mendapat izin menjalankan fungsi publikasi. Batasi perubahan langsung pada penunjuk rilis aktif dan kolom publikasi ke pemilik migrasi. Loader memvalidasi bahwa manifest draft mencakup semua slot dari daftar sumber periode sebelum menyerahkannya ke reviewer.

Untuk impor ASK mulai Januari, proses bulan secara berurutan. Setiap bulan mendapat batch sendiri; jika file bulan yang sama direvisi, buat batch baru dan rilis revisi alih-alih menimpa data lama. Cocokkan jumlah baris, CSR eligible, dan tiga hitungan High per bulan sebelum publikasi. Kontrol September dan Oktober di atas dapat dipakai saat kedua bulan itu tercapai. Setelah ASK direkonsiliasi, tambahkan Training dan Bad Ticket pada cakupan yang sudah dapat direkonsiliasi. Gunakan slot opsional dengan catatan cakupan selama sumber historis yang tersisa dilengkapi.


Mapping final non-GraPARI (`non-grapari-aktif-*.xlsx`) dibaca terpisah berdasarkan Unit ID. CTP, Business Model, Unit Name, Regional, dan Area mengikuti master ini; koreksi channel/model dicatat. Untuk pengisian data penempatan dari SIAD, unit raw dan unit SIAD harus cocok agar snapshot terbaru tidak mengubah penempatan historis. Unit ID yang kosong pada raw tetap kosong sesuai keputusan pengguna; dicatat sebagai temuan dan tidak otomatis menggugurkan KPI.

### Snapshot mapping unit untuk Peta Sebaran

Migrasi `database/007_unit_mapping_snapshots.sql` membuat `public.unit_mapping_snapshots`, lalu `database/008_grapari_only_mapping_snapshots.sql` membatasi isinya ke GraPARI. Satu `snapshot_date` berisi seluruh unit GraPARI aktif dari master mapping final, dengan satu baris per `unit_id_siad`. `source_date` dan `source_file` mencatat asal tiap baris. Snapshot awal tanggal 2026-12-13 memuat 466 GraPARI dari `grapari-aktif-2026-12-09.xlsx`; seluruh Unit ID unik. File non-GraPARI tidak dimasukkan ke tabel ini karena jumlah E-Care/Call Center untuk peta tidak ditetapkan oleh mapping tersebut. RLS aktif dan akses tabel dibatasi ke `service_role`.

Saat master GraPARI diperbarui, validasi Unit ID unik, nama unit, wilayah, dan jumlah GraPARI sebelum menambahkan **snapshot lengkap dengan tanggal baru dalam satu transaksi**. Jangan menimpa snapshot lama atau menerapkan mapping terkini secara otomatis ke fakta ASK historis. API Peta Sebaran membaca snapshot terbaru dari tabel ini jika `SUPABASE_GRAPARI_MAP_ENABLED=true` dan kredensial server Supabase tersedia; tanpa flag tersebut development lokal membaca workbook mapping final privat jika ada, sedangkan deployment tetap memakai JSON paket. Jumlah CSR per bulan tetap berasal dari sumber ASK dan tidak diubah oleh mapping. Perubahan ini belum dideploy ke produksi.


### Cleaning Report Training

`scripts/final-data-training.py` mempertahankan seluruh peserta selain dua baris template terverifikasi pada Online/Offline. NIK terisi tidak diganti. Lookup ASK memakai bulan tanggal training, lalu SIAD dipakai sebagai referensi tambahan dengan pemeriksaan unit/wilayah. Area Contact Center 1/2 dan Unit Type menentukan Bandung/Semarang melalui master non-GraPARI; dua identitas OBC yang sudah diverifikasi dikoreksi menjadi Call Center. Raw Area Contact Center tetap dipertahankan. Nama unit GraPARI yang cocok mengikuti New Name GraPARI 2026; nama pendek hanya ditambah prefiks GraPARI untuk lookup persis, bukan fuzzy matching. Konflik unit/wilayah tidak ditebak, dan unit lama dicatat sebagai informasi.

Tanggal disajikan ISO; tahun selain 2026 dipertahankan dan ditandai untuk review. Nilai kosong dan X tidak diubah menjadi nol. Submit V dengan nilai kosong/X dan submit X dengan nilai positif menjadi temuan. Pre/post dan NIK asli terisi tetap dipertahankan. Data Clean memuat Status Imputasi dan Catatan Imputasi; Catatan Cleaning memuat ringkasan serta setiap perubahan dan temuan. File sumber tidak diubah.

Lima koreksi Online yang telah diverifikasi ASK/SIAD dan disetujui pengguna disimpan pada referensi privat `training-approved-record-corrections.json` di script Training. Koreksi dibatasi ke sheet, NIK raw, nama raw dan tanggal training: dua NIK diperbaiki, satu nama typo dan tiga Area diperbaiki. Semua perubahan dicatat; NIK lain yang sudah terisi tetap dipertahankan.

Offline: pengguna menyetujui standardisasi 30 unit melalui kecocokan NIK dan nama pada ASK bulan training dengan wilayah yang kompatibel. Singkatan Pahlawan dicocokkan secara unik berdasarkan regional/area agar Pahlawan Semarang tidak tertukar dengan Madiun. Tanggal dua sesi batch 12/13 dikoreksi secara terbatas dari 2016-11-26 dan 2016-12-02 menjadi tahun 2026 sesuai persetujuan. Nilai pre-test kosong pada 241 baris tetap kosong dan menjadi temuan; status submit raw V tidak ditebak ulang.


Script final Training: `python3 -B scripts/final-data-training.py`. Output default adalah `private-data/DATA TRAINING CLEAN FINAL/DATA TRAINING CLEAN FINAL.xlsx` dan `CATATAN CLEANING TRAINING FINAL.xlsx`. Simpan sumber raw, ASK clean, SIAD, dua master mapping, `training-approved-record-corrections.json`, dan `training-approved-name-corrections.csv` secara privat. Dua file persetujuan ini wajib tersedia agar koreksi peserta yang sudah direview dapat diulang; keduanya tidak masuk Git. Nama raw dan nama setelah standardisasi dicatat. Nilai pre-test Offline yang kosong dengan submit V telah diterima pengguna: tetap kosong, tidak dijadikan nol dan tidak ditandai merah.
