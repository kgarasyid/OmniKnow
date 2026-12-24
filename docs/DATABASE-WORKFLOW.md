# Workflow database bulanan OmniKnow

## Rekonsiliasi ASK dan konfirmasi web (24 Desember 2026)

Sebelas workbook `ASK_Data_Clean_2026-xx_final_copy.xlsx` pada `private-data/ask-clean-2026/` telah direkonsiliasi dengan `public.ask_employees`. Jumlah 58.165 baris dan 52.828 `kpi_included=true` cocok per bulan. Sebanyak 4.796 baris yang berbeda pada kolom ASK terkait telah diperbarui dalam batch `ask_excel_20261224T0213Z`; nilai sebelumnya tersimpan di `omniknow_private.ask_employee_reconciliation_backup`. Skrip DDL ada di [010_ask_excel_reconciliation.sql](../database/010_ask_excel_reconciliation.sql). Baris Arsyad GraPARI Central Park Mei tetap dikeluarkan dari sumber aktif sesuai keputusan pengguna.

[011_ask_monthly_confirmations.sql](../database/011_ask_monthly_confirmations.sql) menambahkan tabel keputusan bulanan dan RPC atomik untuk mengubah `kpi_included`, `kuadran_ask`, `validasi_kpi`, dan `catatan_validasi` di `ask_employees`. Sebanyak 392 keputusan lokal (32 `excluded`, 360 `exclude_review`) telah dipindahkan ke tabel ini. Hanya backend dengan service role yang dapat menjalankan RPC; endpoint web memerlukan sesi admin Supabase dan origin yang sama. Perubahan web langsung disimpan di Supabase, tetapi tidak dapat menulis workbook di komputer lokal. Sinkronkan workbook lokal secara terpisah sebelum menjalankan cleaning berikutnya.

Jalur web ini aktif hanya jika deployment memakai `AUTH_MODE=supabase`, akun admin ada di `AUTH_ADMIN_USER_IDS`, dan sumber report ASK diarahkan ke Supabase melalui `SUPABASE_ASK_REPORTS_ENABLED=true` atau `SUPABASE_REPORTS_ENABLED=true`. Tanpa pengaturan tersebut, kode endpoint menolak perubahan. Konfirmasi perpindahan JOB dan CTP/unit pada halaman masih memakai sumber SIAD dan Excel privat di server lokal; jalur deployment untuk keduanya belum tersedia. Jangan menyamakan penyimpanan keputusan bulanan ini dengan aktivasi seluruh alur konfirmasi.

Audit ulang `Cek JOB` setelah koreksi mapping menemukan 636 label yang tidak lagi sesuai dengan `JOB` dan `JOB SIAD` aktif. Label ini sudah diselaraskan pada 10 workbook `final_copy` Februari–November dan `public.ask_employees`: 633 `Tidak cocok` menjadi `Cocok`, serta 3 `Cocok` menjadi `Tidak cocok`. Pasangan `TL Non Agent`/`TL` dan `SPV Non Agent`/`SPV` tetap dianggap cocok; `TIDAK TERPETAKAN` dan `TIDAK DITEMUKAN` tetap `Perlu review`. Cadangan workbook ada di `private-data/ask-cek-job-reconciliation-backup-20261224/`, daftar perubahan privat di `private-data/ask-cek-job-reconciliation-2026.json`, dan backup baris Supabase memakai batch `ask_cek_job_20261224`. Verifikasi semua 58.165 baris menghasilkan nol label `Cek JOB` yang bertentangan dengan aturan tersebut. JOB, Job Name, unit, skor, dan KPI tidak diubah oleh perbaikan label ini; 152 selisih Job Name ASK terhadap SIAD pada daftar mapping lama tetap memerlukan review tersendiri.

Panduan operasional cleaning ASK ada di [ASK-CLEANING-BULANAN.md](ASK-CLEANING-BULANAN.md), dengan [template catatan per periode](templates/ASK-CATATAN-BULANAN-TEMPLATE.md). Koreksi khusus November dan data identitas tetap berada pada lampiran privat, terpisah dari aturan rutin. Bagian historis di bawah menjelaskan keputusan pada saat proses dilakukan; jangan menyalin seluruh pengecualian historis ke bulan baru.

PostgreSQL menyimpan status impor, hasil validasi, dan versi report yang aktif. File sumber disimpan di penyimpanan privat. Setiap angka yang dipublikasikan terikat ke versi report dan periode data yang dipakai. Perubahan setelah bulan ditutup menghasilkan revisi baru.

Migrasi [001_reporting_workflow.sql](../database/001_reporting_workflow.sql) menyiapkan tabel kontrol impor, manifest sumber, hasil KPI per rilis, dan fungsi publikasi atomik. Migrasi [002_ask_detail.sql](../database/002_ask_detail.sql) menambahkan penampungan baris sumber, identitas SIAD, dan detail ASK per batch. Tabel detail Training, Tryout, tapping, dan Bad Ticket masih mengikuti rancangan kontrak di bawah dan belum dibuat.

## Pembagian pekerjaan Python dan PostgreSQL

Python membaca workbook menggunakan pembaca di `scripts/xlsx_rows.py`, mengidentifikasi header, menormalkan label, dan memvalidasi nilai. PostgreSQL menyimpan asal data, identitas, hasil cleaning, dan versi laporan. Pembaca Python yang ada menjadi referensi aturan perhitungan. Loader PostgreSQL dan koneksi API ke database masih perlu diimplementasikan.

### Dry run cleaning ASK sebelum database

Jalankan **satu bulan per proses**, misalnya `python3 -B scripts/clean-ask-raw-final.py private-data/ask-raw-2026 private-data/ask-clean-2026/2026-10 2026-10` dari akar proyek. Di Colab, gunakan `notebooks/ASK_Cleaning_Per_Bulan_Colab.ipynb`: isi periode, pilih file, lihat daftar kolom, tentukan kolom tambahan, lalu jalankan cleaning dan unduh satu Excel bulan itu. Kolom inti ASK selalu dipilih; kolom tambahan mengikuti pilihan operator.

Script hanya membaca workbook sumber dan menulis empat CSV privat yang diabaikan Git: `selected_columns.csv` (nilai sumber dari kolom terpilih), `clean_rows.csv` (nilai yang dinormalkan dan flag KPI), `issues.csv` (temuan menurut nomor baris Excel), serta `reconciliation.csv` (jumlah dan tiga hitungan High untuk satu bulan). Output bulan tersebut diganti setelah file berhasil diproses. Sheet `Data ASK` Juni tidak memiliki kolom nama; NIK tetap dipertahankan dan nama dibiarkan kosong. Excel review berisi sheet Ringkasan, Temuan, Kolom Terpilih, dan Data Clean.

Kolom pengelola pada hasil clean dan Excel memakai `mitra_pengelola` / `Mitra Pengelola`. Keputusan pengguna menetapkan **PT. INFOMEDIA NUSANTARA** sebagai Mitra Pengelola seluruh baris Call Center dan E-Care, termasuk ketika nilai raw kosong atau `Unit Third Party` berisi perusahaan lain. Aturan ini telah diterapkan pada ASK clean Januari–November 2026. `Unit Third Party` adalah informasi vendor orang dan tidak dipakai sebagai Mitra Pengelola unit. Nilai raw kedua kolom tetap tersedia di `selected_columns.csv` dan sheet Kolom Terpilih pada catatan cleaning. Baris yang sebelumnya menghasilkan nilai berbeda atau kosong dicatat sebagai `aligned_mitra_pengelola_contact_center_approved`. Untuk GraPARI Januari–November yang ditemukan di mapping aktif, Mitra Pengelola clean mengikuti mapping final yang berlaku; nilai raw tetap tersedia untuk audit. Perubahan ini tidak mengubah baris, skor, maupun aturan KPI. CSV clean berformat lama harus diproses ulang sebelum diekspor.

Aturan lama yang mengisi Mitra Pengelola Call Center/E-Care November dari `company_or_vendor` SIAD tidak lagi dipakai. Snapshot SIAD dan V-IDAM dapat menunjukkan vendor orang atau penempatan saat snapshot, sedangkan kolom Mitra Pengelola hasil ASK sekarang mengikuti keputusan pengelola channel di atas. Penanda `identity_review` untuk kecocokan nama unik di SIAD ketika NIK berbeda tetap dipertahankan; vendor dan sumber SIAD tidak lagi dicatat sebagai imputasi Mitra Pengelola. Perbedaan unit/CTP antar-sumber tetap perlu review tersendiri dan tidak dikoreksi otomatis oleh aturan mitra ini.

Koreksi Mitra Pengelola yang disetujui pengguna disimpan secara privat pada `private-data/mapping/mapping final/ask-approved-operator-corrections.json`. Setiap aturan mengunci bulan, NIK raw, nama raw, Unit ID raw, nama unit raw, dan nilai mitra raw sebelum menggantinya dengan nilai yang disetujui. Koreksi dicatat sebagai `corrected_mitra_pengelola_approved`; nilai asli tetap tersedia pada Kolom Terpilih. Simpan file persetujuan ini bersama input privat agar cleaning dapat diulang dengan hasil yang sama.

Koreksi Unit ID yang disetujui untuk dua baris Januari 2026 disimpan pada `private-data/mapping/mapping final/ask-approved-unit-id-corrections.json`. Aturan mengunci bulan, NIK, nama, Unit ID raw, dan nama unit raw; Unit ID tujuan harus sama dengan mapping final GraPARI. Hasil clean mencatat `corrected_unit_id_mapping_approved`, sedangkan Unit ID raw tetap tersedia pada Kolom Terpilih. Snapshot V-IDAM 7 Desember 2026 menunjukkan satu identitas berstatus 0 dan satu berstatus 1; status Desember tidak dipakai untuk menyimpulkan status Januari atau mengubah KPI.

Pada Februari 2026, dua identitas yang sama juga mendapat koreksi Unit ID khusus Februari melalui file persetujuan tersebut. Satu baris GraPARI Surabaya Tandes dikeluarkan dari KPI Februari sesuai keputusan pengguna setelah review status SIAD 0; aturan privatnya ada di `ask-approved-kpi-exclusions.json` dan dicatat sebagai `excluded_kpi_approved_inactive_siad`. Raw, skor, dan bulan lain tidak diubah. Status snapshot Desember bukan aturan otomatis untuk mengeluarkan baris ASK bulan lain.

Pada Maret 2026, kedua identitas tersebut kembali memiliki Unit ID raw yang berbeda dari mapping final. Koreksi Unit ID diterapkan khusus Maret melalui aturan privat yang sama; jumlah baris, skor, dan flag KPI Maret tetap. Baris GraPARI Cisarua masih perlu review tanggal tutup dan tidak diubah, sedangkan baris Non Agent dengan unit `REG SM SULAWESI` tetap dikecualikan sesuai aturan KPI yang sudah ada.

Pada April 2026, lima baris GraPARI dengan Unit ID raw berbeda dari mapping final dikoreksi khusus April setelah persetujuan pengguna. Tiga di antaranya memiliki Unit ID raw yang juga tercatat pada snapshot V-IDAM Desember; keputusan pengguna tetap memilih Unit ID mapping final untuk hasil clean April. Unit ID raw tersimpan di Kolom Terpilih. Jumlah baris, skor, dan flag KPI April tidak berubah. GraPARI Cisarua tetap perlu review tanggal tutup; baris Non Agent `REG SM SULAWESI` tetap di luar KPI.

Pada Mei 2026, lima identitas yang sama kembali memiliki selisih Unit ID raw terhadap mapping final. Koreksi yang sama diterapkan khusus Mei berdasarkan pasangan identitas dan penempatan raw; jumlah baris, skor, dan flag KPI tetap. Cisarua tetap perlu review tanggal tutup, sedangkan `REG SM SULAWESI` tetap dikecualikan sebagai Non Agent.

Pasangan ejaan mitra yang disetujui disimpan pada `ask-approved-operator-aliases.json` di folder mapping final yang sama. Aturan tanpa `period` berlaku pada bulan mana pun saat cleaning bulan tersebut dijalankan; `period` opsional membatasi aturan ke bulan tertentu. Standardisasi hanya berlaku jika nama raw dan nama mitra mapping unit cocok dengan pasangan persetujuan, dengan PT dan CV tetap dibedakan. Hasil memakai tulisan mapping persis dan dicatat sebagai `standardized_mitra_pengelola_mapping_approved`. Untuk Januari–November 2026, keputusan alignment mapping final di bawah dapat mengganti nilai perusahaan setelah standardisasi awal tersebut.

Kapital, spasi dan tanda baca nama perusahaan GraPARI yang sama diseragamkan ke ejaan unik pada mapping final sebelum alignment, tanpa mengganti perusahaan atau badan usaha PT/CV. Hal ini juga berlaku pada unit lama jika nama perusahaannya ditemukan secara tepat setelah normalisasi. Perubahan dicatat sebagai `standardized_mitra_pengelola_spelling`. Daftar `deferred_units` pada `ask-operator-formatting-policy.json` tetap membatasi langkah standardisasi awal; keputusan alignment Januari–November di bawah berlaku juga pada unit terpetakan yang sebelumnya ditunda atau memiliki vendor raw berbeda.

Keputusan terbaru untuk ASK **Januari–November 2026**: Mitra Pengelola semua baris GraPARI yang nama unitnya ditemukan pada mapping final yang berlaku mengikuti nilai `Mitra Pengelola` mapping tersebut persis. Baris yang berubah di luar September–Oktober dicatat sebagai `aligned_mitra_pengelola_grapari_mapping_approved`; kode `aligned_mitra_pengelola_grapari_mapping_sep_oct` tetap dipakai untuk dua bulan yang sudah lebih dulu disetujui. Baris tanpa pasangan mapping, termasuk unit yang tercatat pada sheet `GraPARI TUTUP`, mempertahankan nilai raw dan ditandai `unmapped_grapari_unit`. Keputusan ini berlaku pada sebelas bulan tersebut saja; nilai raw tersedia pada Kolom Terpilih.

Mapping GraPARI lokal memakai satu file bernama tetap: `private-data/mapping/mapping final/grapari-mapping-final.xlsx`. File ini memiliki dua sheet, `List GraPARI Update` dan `GraPARI TUTUP`, diambil dari workbook yang diberikan pengguna. Kolom Mitra Pengelola lama dihapus dari sheet aktif; nilai update sumber sekarang menjadi kolom I (`Mitra Pengelola`). Kolom J teknis menyimpan `UNIT ID SIAD` dari kolom Q sumber agar cleaning tetap dapat mencocokkan 466 unit; seluruh ID unik. Sheet tutup memuat 70 entri untuk review riwayat, bukan pengecualian KPI otomatis. Pemilihan mapping menunjuk langsung ke nama file tetap tersebut, dan file mapping bertanggal lama dihapus sesuai instruksi pengguna. Dibanding snapshot 9 Desember, ada 22 perubahan perusahaan/badan usaha dan satu perubahan kapitalisasi. Alignment baru mengubah 751 nilai Mitra Pengelola pada baris bulanan Januari–Agustus dan November; September–Oktober sudah cocok. Jumlah baris, skor, dan KPI tidak berubah.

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


### Penempatan dan NIK per bulan mengikuti SIAD 7 Desember

Keputusan pengguna 16 Desember 2026: ASK clean Januari–November mengikuti unit dan NIK aktif SIAD 07DES2026 mulai bulan `contract_start_date`, termasuk bila tanggalnya di tengah bulan. Sebelum bulan tersebut, hasil clean sebelumnya dipertahankan. Tanggal kontrak digunakan sebagai acuan bulan penempatan berdasarkan keputusan pengguna ini; data request mutasi tidak dipakai pada penerapan ini. NIK yang sama harus cocok namanya. NIK lama ke baru memerlukan nama serta telepon/email yang sama pada snapshot SIAD. Identitas ambigu, tidak ada catatan aktif yang terhubung, tujuan di luar master, atau NIK tujuan yang akan duplikat ditandai `placement_siad_needs_review`; penempatan dan skor baris tersebut tetap.

`prepare-ask-siad-placement.py` menyusun keputusan per baris dari baseline CSV clean dan SIAD 7 Desember, disimpan privat pada `private-data/mapping/mapping final/ask-approved-siad-placement-corrections.json`. Jangan menyusun ulang manifest dari output yang sudah disesuaikan; pakai baseline atau arsip pemulihan. Modul `ask_siad_placement.py` memvalidasi checksum snapshot, identitas/baris raw, identitas clean awal, bulan berlaku, dan master mapping saat cleaning. Unit ID, nama, CTP, Area, Regional, Business Model, Mitra Pengelola, dan segmen mengikuti master unit tujuan. NIK SIAD aktif disimpan sebagai teks termasuk nol depan. Nilai raw tetap pada Kolom Terpilih, perubahan dijelaskan pada Temuan. Skor serta flag KPI tidak diubah; rekap segmen/unit dapat bergeser. Laporan perubahan dan kasus review tersimpan di `private-data/ask-review-siad-jan-nov/siad07-approved-placement/`. Supabase tidak diperbarui.


Konfirmasi lanjutan 16 Desember: enam NIK yang sama tetapi ejaan namanya berbeda disamakan ke `full_name` SIAD 7 Desember pada 24 baris bulanan. Keputusan `action=name` mengubah nama saja dan tetap menjaga NIK, unit, skor, serta flag KPI. Catatan review penulisan nama diselesaikan; jika SIAD hanya berstatus 0, catatan tidak adanya penempatan aktif tetap tersedia. Kasus Arsyad tetap berupa kandidat pencarian nama dan tidak dikoreksi.


Konfirmasi NIK Arsyad: baris sumber Mei 5326 dikoreksi dari `24249111` menjadi `23249111` sesuai keputusan pengguna. Nama dan unit tidak diganti. NIK yang sama sudah ada di baris Mei 3218 pada unit berbeda; kedua baris tetap disimpan dan aturan duplikat yang sudah ada mengecualikan keduanya sementara dari KPI. Jumlah baris Mei tetap 5.362; jumlah masuk KPI menjadi 5.016. Nilai A/S/K serta skor akhir tidak berubah. Koreksi `action=nik` dan keterangan audit disimpan privat untuk regenerasi.

Pengguna kemudian memilih baris Emporium Pluit sebagai satu-satunya baris KPI Arsyad pada Mei, mengacu start date SIAD 2025-12-09. Persetujuan `duplicate_kpi_selection` pada keputusan yang sudah dikunci ke raw dan identitas clean hanya membebaskan baris terpilih dari eksklusi duplikat; eksklusi kebijakan/kualitas lain tetap berlaku. Central Park disimpan di luar KPI. KPI Mei kini 5.017; skor, nama, unit dan semua baris lain tidak berubah. Supabase belum disinkronkan.

Pada 16 Desember 2026, pengguna menyetujui penerapan ulang khusus daftar awal 757 NIK memakai `v_idam_202611301604` dari SIAD 30 November. Planner `scripts/prepare-ask-siad30nov-757.py` membaca baseline arsip sebelum penyesuaian SIAD 7 Desember, mengganti keputusan untuk 7.733 baris daftar tersebut, dan mempertahankan keputusan di luar daftar serta persetujuan NIK/KPI Arsyad. Snapshot 30 November disimpan privat dan dikunci dengan SHA-256 sebagai sumber tambahan; keputusan per baris menyebut sumbernya. Proses cleaning dasar tetap memakai konfigurasi sebelumnya agar identitas/imputasi orang di luar cakupan tidak ikut berubah.

Sebanyak 5.187 baris sebelum bulan start date dipertahankan. Penyesuaian 705 baris hanya dimulai pada bulan start date; NIK lama-baru memerlukan nama dan kontak yang sama. Status snapshot 0 tidak menghalangi penyesuaian historis dalam rentang kontrak. Unit, ID, mitra, channel, model dan wilayah target harus sesuai mapping final. Unit yang berbeda antara snapshot 30 November dan 7 Desember tetapi mempunyai start date sama ditandai karena tanggal kontrak belum membuktikan tanggal mutasi. Bulan setelah akhir kontrak, identitas ambigu, mapping tidak lengkap dan tabrakan NIK juga ditahan untuk review, tanpa otomatis mengubah KPI.

Hasil per orang: 225 sudah disesuaikan tanpa sisa review, 495 tetap data lama/sudah sesuai, dan 37 perlu review sebagian/seluruh bulan. Satu dari 37 orang mempunyai penyesuaian pada bulan lain yang sudah pasti, sehingga total orang dengan setidaknya satu baris disesuaikan adalah 226. Alasan review: 31 konflik unit dengan tanggal sama, 4 mapping belum lengkap, dan 2 bulan ASK melewati akhir kontrak. Laporan, backup sebelum penggantian dan bukti verifikasi ada di folder privat `ask-review-siad-jan-nov/siad30nov-reapplied-757/`.

Seluruh 66 output aktif Jan–Nov, termasuk 22 workbook, sudah diganti dari staging setelah verifikasi. Total tetap 58.166 baris dan 54.525 baris KPI; seluruh skor, flag KPI, raw terpilih, dan data orang di luar daftar 757 tetap sama. Tidak ada kelompok NIK duplikat baru. Supabase belum disentuh.

### Revisi riwayat kontrak SIAD 23 dan 30 November

Pengguna menyetujui riwayat kontrak SIAD 23 November untuk 47 orang yang unitnya sama tetapi tanggal kontraknya berubah pada 30 November. `scripts/prepare-ask-siad-contract-history.py` membandingkan snapshot langsung, termasuk pasangan NIK yang berbeda nol depan, dan mengganti keputusan khusus 92 orang dari baseline sebelum penyesuaian SIAD. Dari 47 orang, 45 dapat disesuaikan; Melinda Hidayati dan Diyah Angela Chiquitita ditahan karena unit belum lengkap di mapping final. Sebelum bulan start date historis, penempatan dan NIK tetap mengikuti ASK lama. Nizar NIK 24264347 kini CC Bandung (50003) pada seluruh Jan–Nov, berdasarkan start date 29 Desember 2025.

Empat perubahan unit dengan start date baru dalam interval snapshot 23–30 November diterapkan mulai November: Achmad Rifai, Amanda Aliffia Safira, Rizky Oktaviani, dan Fredy Cahyadi. Sebanyak 41 perubahan E-Care Bandung ke CC Bandung tanpa perubahan tanggal kontrak ditandai review, dan penempatannya dikembalikan ke baseline ASK lama; start date kontrak tidak dipakai untuk menarik unit baru mundur. Identitas, mapping, kualitas dan tabrakan NIK tetap divalidasi.

Backup, rincian 989 baris dalam cakupan, ringkasan 757 orang terkini dan bukti verifikasi tersimpan privat di `ask-review-siad-jan-nov/siad23-30-contract-history/`. Ringkasan terkini: 196 orang disesuaikan tanpa sisa review, 484 tetap/sudah sesuai, 77 masih memiliki review pada sebagian/seluruh bulan. Angka 77 mencakup kasus ambigu tambahan yang ditemukan dari perbandingan snapshot 23 dan 30 November; laporan 37 orang sebelumnya adalah hasil sebelum revisi ini.

Seluruh 66 output aktif Jan–Nov (termasuk 22 workbook) diperbarui setelah validasi. Sebanyak 169 baris sebelum start date dalam cakupan cocok dengan baseline historis. Total tetap 58.166 baris dan 54.525 baris KPI. Seluruh nilai, flag KPI, raw terpilih dan baris di luar 92 orang tetap sama; tidak ada kelompok duplikat baru. Regresi cleaning, build dan check lulus. Supabase belum disentuh.

### Keputusan terbaru: 77 orang mengikuti bulan start date

Pengguna kemudian secara eksplisit menyetujui penyesuaian 77 orang yang tersisa: sebelum bulan start date tetap baseline ASK lama, mulai bulan tersebut mengikuti SIAD; perbedaan unit antar-snapshot dan tanggal akhir kontrak tidak lagi menjadi penghalang penyesuaian penempatan. Flag KPI tidak diubah oleh keputusan ini. `scripts/prepare-ask-siad77-start-date.py` memakai SIAD 30 November untuk 75 orang, serta riwayat 23 November untuk Diyah Angela dan Melinda yang termasuk kelompok pembaruan kontrak sebelumnya. ID unit, mitra, model, channel dan wilayah tetap harus sesuai mapping final. Nama/NIK unik, tanggal mulai tersedia dan duplikat tetap diperiksa.

Dari 77 orang, 72 selesai mengikuti aturan dan 5 masih ditahan karena unit referensi belum tersedia lengkap di mapping final: Anugrah SE (CX Agent, Okt–Nov), Diyah Angela Chiquitita (Customer Care Interaction Support Department, Sep–Nov), Melinda Hidayati (Corporate Escalation Solution Department, Jan–Jul dan Sep–Nov), Tiandra Rafliandy Ilyas (Postpaid Business Strategy / Agent OBC, Okt), serta Anawaya April Rachma (CX Agent, Okt–Nov). Total 18 baris mapping belum lengkap tetap ASK lama dan ditandai review. Tidak ada review tambahan hanya karena perubahan antar-snapshot atau akhir kontrak.

Backup, audit 759 baris, ringkasan 757 orang terkini dan verifikasi ada di folder privat `ask-review-siad-jan-nov/siad77-start-date-final/`. Ringkasan 757 kini: 242 disesuaikan tanpa sisa review, 510 tetap ASK lama sebelum start date/sudah sesuai, 5 menunggu mapping unit. File laporan terdahulu adalah riwayat sebelum keputusan terbaru ini. Sebanyak 392 baris sebelum start date terbukti sama dengan baseline; 292 baris penempatan diterapkan, 57 sudah cocok.

Seluruh 66 output aktif termasuk 22 workbook diperbarui setelah pemeriksaan: total tetap 58.166 baris, 54.525 KPI, seluruh skor dan flag KPI tetap, tidak ada duplikat baru, raw dan data di luar 77 orang tidak berubah. Regresi cleaning, build dan check lulus. Supabase tidak diubah.

### Kondisi workbook `final_copy` lokal setelah review KPI Desember

Catatan 58.166 baris di atas adalah hasil pada saat proses SIAD sebelumnya. Pada kondisi aktif sekarang, sebelas workbook `ASK_Data_Clean_2026-xx_final_copy.xlsx` Januari–November memuat 58.165 baris dan 52.828 baris `kpi_included=1`. Pada Mei, baris Arsyad di GraPARI Central Park (NIK 23249111, `kpi_included=0`) telah dikeluarkan dari `final_copy`; baris Emporium Pluit tetap ada dan masuk KPI. Arsip sebelum pengeluaran tersimpan di `2026-05/archive-before-arsyad-central-park-takeout.xlsx`. Pengguna menegaskan baris Central Park tetap dikeluarkan. `clean_rows.csv` Mei masih memuat 5.362 baris sebagai riwayat tahap cleaning, sedangkan `final_copy` aktif memuat 5.361 baris.

Review terbaru menyelaraskan 2.771 label `Validasi KPI` yang sebelumnya `Masuk KPI` pada baris `kpi_included=0` ber-JOB Non Agent atau CS SAR menjadi `Tidak Masuk KPI`. Keputusan mapping November untuk NIK 23254953 mengubah `JOB` dari TL Non Agent menjadi Non Agent, tetap di luar KPI. Keputusan mapping disimpan bersama workbook lokal. Nilai ASK, flag KPI, dan jumlah baris tidak berubah oleh dua penyesuaian ini; Supabase tidak diperbarui. Unit ID Oktober untuk NIK 26291090 tetap kosong sambil menunggu keputusan mapping unit.
