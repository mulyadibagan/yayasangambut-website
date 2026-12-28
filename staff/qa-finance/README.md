# Pengujian lokal YG Finance

Jalankan dari direktori staff pada checkout pengujian terpisah, tanpa kredensial, arsip privat, basis data produksi, berkas .env, atau sesi staf. Gunakan Linux, Python 3, libseccomp2, Node.js 24 dan dependensi pengembangan dari npm ci. Instal dependensi sebelum menjalankan pengujian.

```sh
python3 qa-finance/run.py
```

Perintah ini memeriksa kecocokan 21 rute dengan menu aktual, lalu menjalankan satu kali setiap berkas uji yang dipetakan. Bila rute berubah, perbarui CASES. Kegagalan isolasi, rute yang belum tercakup atau tes gagal menghasilkan kode keluar bukan nol. Setiap proses mendapat direktori sementara baru untuk HOME dan TMPDIR. Proses pengujian mewarisi pembatasan seccomp yang menolak pembuatan socket dan koneksi keluar. Data simulasi memakai SQLite sementara, objek lokal dan layanan tiruan sesuai masing-masing tes. Tidak diperlukan deployment atau akses akun.

Pengujian mencakup komponen, logika dan rute aplikasi. Ini bukan salinan situs untuk login atau pengujian semua tombol dengan layanan eksternal. Untuk verifikasi UI setelah rilis, gunakan halaman Mutasi Rekening secara baca saja.

- Pastikan satu kolom Cari mutasi. Cari referensi tunggal dan periksa jumlah baris ekspor.
- Ubah ukuran halaman. Ekspor harus tetap mencakup semua hasil filter.
- Periksa hasil kosong, filter rekening, periode dan jurnal. Ekspor kosong atau konflik ID harus dinonaktifkan.
- Pasangan transfer ditampilkan sekali pada tampilan gabungan dan diekspor sebagai dua baris rekening. Hindari menjumlahkannya sebagai penerimaan eksternal.
- Jangan menjalankan tombol yang menulis data di produksi untuk pengujian.
