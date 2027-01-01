# Performance Training Bad Ticket di dashboard lokal

Jalankan dari akar proyek:

```sh
node scripts/serve.mjs --training-dir 'private-data/data training dan bad ticket cleaning' --port 5174
```

Buka `http://127.0.0.1:5174`, pilih tab **Performance Bad Ticket & Training**, lalu pilih periode dan CTP yang ingin dianalisis. Alur panel: kondisi Bad Ticket, pelaksanaan training, nilai pre/post, dan pemantauan tiket peserta.

Pemilih **Periode Bulan** menyediakan mode **Satu bulan** dan **Rentang bulan**. Untuk rentang, pilih bulan awal lalu bulan akhir dan tekan **Terapkan**. Rentang berlaku untuk seluruh dashboard, termasuk rekap Bad Ticket dan Training; perbandingan MoM hanya ditampilkan saat satu bulan dipilih.

Pada rentang bulan, tabel Bad Ticket Fixed dan Mobile menampilkan satu kolom untuk setiap bulan terpilih lalu kolom **Total Bad Ticket**. Bulan tanpa sumber layanan ditandai “—”; bulan yang tercakup tetapi tanpa temuan ditampilkan **0**. Total menjumlahkan temuan dari bulan yang tercakup, dan Top 5 kategori memakai total rentang yang sama.

Pemantauan menggunakan kehadiran pertama pada materi Bad Ticket untuk setiap pasangan NIK SIAD dan CTP. Temuan Fixed dan Mobile dihitung terpisah berdasarkan tanggal pembuatan tiket: 30 hari sebelum training (`D-30` sampai `D-1`) dan 30 hari sesudah (`D+1` sampai `D+30`). Hari training tidak masuk. Setiap baris temuan dihitung, termasuk bila ID tiket berulang; ID tidak dideduplikasi. Peserta hanya masuk perbandingan layanan bila rentang tanggal sumber tiket mencakup kedua jendela. Filter periode memilih tanggal kehadiran pertama; filter lokasi memilih lokasi pada catatan training.

Pada tabel nasional Bad Ticket Fixed dan Mobile, total per CTP tetap ringkas. Temuan tanpa Area tetap masuk total CTP, tetapi tidak dimasukkan ke grafik Area 1–4. Rincian kategori tetap tersedia melalui Top 5 dan ekspor laporan dashboard.

Fixed dan Mobile masing-masing ditampilkan sebagai satu kartu: tabel jumlah temuan per CTP di atas, Top 5 kategori di bawah. Setiap peringkat menjumlahkan temuan dari tiga CTP hanya untuk layanan tersebut, lalu menampilkan kontribusi masing-masing CTP.

Saat satu bulan dipilih, kartu jumlah Bad Ticket per CTP berada di kiri, sedangkan sebaran GraPARI per Area 1–4, Call Center per Site, dan E-Care per Site berada di kanan pada layar lebar. GraPARI menempati baris atas panel sebaran, diikuti Call Center dan E-Care berdampingan. Ketiga sebaran berupa diagram donat dengan garis penunjuk ke label Area/Site, jumlah temuan, dan persentasenya. Saat rentang bulan dipilih, panel sebaran Area/Site tidak ditampilkan; tabel Bad Ticket nasional per CTP tetap tampil dan rincian per Area/Site tersedia di bawahnya. Top 5 kategori berada tepat di bawah tabel CTP dalam kartu Bad Ticket Fixed atau Mobile yang sama. Irisan GraPARI memakai empat warna hangat yang kontras dan pemisah putih; Call Center memakai dua corak hijau dan E-Care dua corak biru. Temuan tanpa Area atau Site tetap berada dalam total tabel CTP, tetapi catatannya tidak ditampilkan pada diagram sebaran.

Di bawah ringkasan nasional, tab **GraPARI**, **Call Center**, dan **E-Care** menampilkan rincian performa pada halaman yang sama tanpa mengganti filter CTP utama. GraPARI tampil pertama; rincian CTP lain dimuat saat tab dipilih. Jika pemuatan gagal, tombol **Coba lagi** mengulang permintaan. Setiap CTP memiliki pilihan **Fixed** dan **Mobile**. Tabel kategori dan agen pada Call Center dan E-Care berasal dari tiket Fixed, sehingga hanya ditampilkan saat Fixed dipilih. Periode dan lokasi mengikuti filter dashboard yang aktif.

Pada rincian GraPARI, kartu Top 10 unit ditampilkan berurutan dari **Area 1 sampai Area 4**; total Bad Ticket Area tetap tertera pada tiap kartu. Tabel Agent Suspected Bad-Ticket memakai jumlah creator unik pada **bulan terakhir yang dipilih** sebagai angka “dari …”; baris Top 10 juga berasal dari bulan yang sama. Nama Agent CSR diambil dari kolom nama creator pada workbook cleaning dan NIK dari kolom SIAD CREATOR (Fixed) atau creator (Mobile). Nama yang tidak tersedia ditandai “Nama belum tercatat”.

Angka sebelum/sesudah adalah **jumlah Bad Ticket**, bukan tingkat kesalahan. Data total tiket yang ditangani tiap agen belum tersedia sebagai penyebut. Rentang tanggal sumber juga belum membuktikan semua hari dan semua tiket lengkap. Karena itu hasil ini adalah perubahan teramati, bukan bukti bahwa training menjadi penyebabnya. Cocokkan angka peserta dan kategori dengan pemilik sumber sebelum menggunakan laporan ini sebagai KPI resmi.

Tes khusus: `python3 -B scripts/test_training_impact.py` dan `node scripts/test-training-impact.mjs`, memakai catatan fiktif.


## Analisis per CTP

Localhost otomatis memprioritaskan `private-data/data training dan bad ticket cleaning/DATA TRAINING CLEAN FINAL.xlsx` jika tersedia. Opsi `--training-dir` tetap mengungguli default. Restart server setelah mengganti sumber atau reader Python.

Panel Hasil Belajar menampilkan peserta unik, kehadiran, pasangan nilai, cakupan pasangan, rata-rata pre/post, dan selisih poin untuk GraPARI, Call Center, serta E-Care. Hanya materi Bad Ticket dan pasangan nilai valid yang dihitung; filter periode, lokasi, metode, dan materi tetap berlaku. Nilai kosong ditampilkan sebagai “—”.

Panel Pemantauan menampilkan Fixed dan Mobile per CTP: peserta yang memenuhi rentang tanggal/kohort, jumlah temuan sebelum/sesudah, dan perubahan persen. Persentase tidak dihitung jika jumlah awal nol. Rentang sumber diperiksa per layanan **dan CTP**. NIK dicocokkan sebagai teks persis, termasuk NIK pendek dan nol di depan. Sumber tanpa data kohort menampilkan status belum tersedia; sumber dengan kohort di luar rentang menampilkan belum tercakup. Filter periode memilih kehadiran pertama yang tercatat, sedangkan panel pre/post menghitung seluruh sesi terpilih; kedua populasi bisa berbeda.

Dua sheet tambahan pada Export Excel: **Pre Post per CTP** dan **Dampak per CTP**. Nilai berasal dari report aktif, bukan angka tetap pada analisis awal. Belum ada perubahan deployment produksi.


Grafik batang horizontal berpasangan tampil di atas kedua tabel per CTP. Pre/post memakai skala tetap 0–100. Grafik Fixed dan Mobile memakai maksimum bersama pada filter aktif supaya panjang batang dapat dibandingkan antarlayanan dan CTP. Label angka, jumlah pasangan/peserta tercakup, serta perubahan tetap terlihat. Nilai nol memiliki batang nol; data yang belum tercakup memakai pesan kosong. Pada layar sempit grafik Fixed dan Mobile tersusun vertikal.


Topik Bootcamp kini merupakan catatan manual yang bisa diedit melalui **Edit topik → Simpan**, termasuk dikosongkan. Teks lama tetap menjadi isi awal, bukan silabus terverifikasi. Perubahan berlaku pada kartu Bootcamp Bad Ticket di semua filter dan disimpan di localStorage browser dengan key `luna-bootcamp-topic-v1`; tidak mengubah workbook atau menyinkronkan ke pengguna lain. **Batal** membuang draf. Jika browser menolak penyimpanan, pesan menyebutkan perubahan hanya bertahan selama sesi.


Bagian 2 memakai judul **Pelaksanaan Training**, karena isinya mencakup Bad Ticket dan ACS. Kartu **Bootcamp Hard Skill** serta **Refreshment Training** memakai badge Offline/Online. Ringkasan CTP mengelompokkan angka dan satuannya agar tidak terpecah, menggunakan kelas tersendiri dari metrik kartu lain. Kedua panel sejajar di layar lebar dan tersusun vertikal pada layar sempit; topik manual tetap dapat diedit.

Panel Performance kini memiliki dua tab: **Performance Bad Ticket** untuk volume dan rincian tiket, serta **Performance Training** untuk pelaksanaan, pre/post, dan pemantauan peserta sebelum–sesudah. Filter periode, CTP, dan lokasi tetap bersama. Pilihan tab bertahan selama halaman aktif; tombol pintas Bad Ticket mengaktifkan tab tiket.
