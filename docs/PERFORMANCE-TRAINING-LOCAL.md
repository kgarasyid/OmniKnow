# Performance Training Bad Ticket di dashboard lokal

Jalankan dari akar proyek:

```sh
node scripts/serve.mjs --training-dir 'private-data/data training dan bad ticket cleaning' --port 5174
```

Buka `http://127.0.0.1:5174`, pilih tab **Performance Bad Ticket & Training**, lalu pilih periode dan CTP yang ingin dianalisis. Alur panel: kondisi Bad Ticket, pelaksanaan training, nilai pre/post, dan pemantauan tiket peserta.

Pemilih **Periode Bulan** menyediakan mode **Satu bulan** dan **Rentang bulan**. Untuk rentang, pilih bulan awal lalu bulan akhir dan tekan **Terapkan**. Rentang berlaku untuk seluruh dashboard, termasuk rekap Bad Ticket dan Training; perbandingan MoM hanya ditampilkan saat satu bulan dipilih.

Pada rentang bulan, tabel Bad Ticket Fixed dan Mobile menampilkan satu kolom untuk setiap bulan terpilih lalu kolom **Total Bad Ticket**. Bulan tanpa sumber layanan ditandai “—”; bulan yang tercakup tetapi tanpa temuan ditampilkan **0**. Total menjumlahkan temuan dari bulan yang tercakup, dan Top 5 kategori memakai total rentang yang sama.

Pemantauan menggunakan kehadiran pertama pada materi Bad Ticket untuk setiap pasangan NIK SIAD dan CTP. Temuan Fixed dan Mobile dihitung terpisah berdasarkan tanggal pembuatan tiket: 30 hari sebelum training (`D-30` sampai `D-1`) dan 30 hari sesudah (`D+1` sampai `D+30`). Hari training tidak masuk. Setiap baris temuan dihitung, termasuk bila ID tiket berulang; ID tidak dideduplikasi. Peserta hanya masuk perbandingan layanan bila rentang tanggal sumber tiket mencakup kedua jendela. Filter periode memilih tanggal kehadiran pertama; filter lokasi memilih lokasi pada catatan training.

Pada tabel nasional Bad Ticket Fixed dan Mobile, total per CTP tetap ringkas. Panel “Lihat rincian Area, Site & kategori” di bawahnya memiliki tab **Fixed** dan **Mobile**; pilih salah satu untuk melihat tabel lokasi dan rincian kategori. Temuan tanpa Area tetap ditampilkan dalam tabel dan total, tetapi tidak dimasukkan ke batang Area 1–4. Rincian mengikuti filter aktif dan tetap tertutup saat pertama kali ditampilkan.

Fixed dan Mobile masing-masing ditampilkan sebagai satu kartu: tabel jumlah temuan per CTP di atas, Top 5 kategori di bawah. Setiap peringkat menjumlahkan temuan dari tiga CTP hanya untuk layanan tersebut, lalu menampilkan kontribusi masing-masing CTP.

Di samping setiap kartu, tab grafik menampilkan GraPARI per Area 1–4 serta Call Center dan E-Care per Site. Angka dan persentase tepat di atas setiap batang adalah jumlah dan bagian lokasi tersebut dari total lokasi tercatat pada CTP dan layanan terpilih. Satu bulan menghasilkan satu segmen per batang; rentang beberapa bulan menumpuk segmen per bulan dengan warna navy senada. Jumlah dan persentase setiap bulan ditampilkan dalam tabel ringkas di bawah batang; persentase tabel memakai total tiap lokasi sebagai penyebut. Temuan tanpa Area atau Site tetap berada dalam total tabel CTP dan diberi catatan terpisah pada grafik.

Angka sebelum/sesudah adalah **jumlah Bad Ticket**, bukan tingkat kesalahan. Data total tiket yang ditangani tiap agen belum tersedia sebagai penyebut. Rentang tanggal sumber juga belum membuktikan semua hari dan semua tiket lengkap. Karena itu hasil ini adalah perubahan teramati, bukan bukti bahwa training menjadi penyebabnya. Cocokkan angka peserta dan kategori dengan pemilik sumber sebelum menggunakan laporan ini sebagai KPI resmi.

Tes khusus: `python3 -B scripts/test_training_impact.py` dan `node scripts/test-training-impact.mjs`, memakai catatan fiktif.
