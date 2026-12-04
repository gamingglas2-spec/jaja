// ===== Google Apps Script (backend database Google Spreadsheet) =====
// Cara pakai: buka Spreadsheet > Extensions > Apps Script > tempel kode ini
// > Deploy > New deployment > Web app (Execute as: Me, Access: Anyone) > salin URL ke API_URL di script.js

const FOLDER_FOTO = "Foto_Kontainer"; // folder Drive otomatis dibuat

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const buat = (nama, header) => {
    let sh = ss.getSheetByName(nama);
    if (!sh) sh = ss.insertSheet(nama);
    if (sh.getLastRow() === 0) sh.appendRow(header);
    return sh;
  };
  const users = buat("Users", ["Username", "Password", "Nama"]);
  if (users.getLastRow() === 1) users.appendRow(["admin", "admin123", "Admin Petugas"]);
  buat("Data_Masuk", ["Tanggal", "No Kontainer", "Truk", "Barang", "Jumlah", "Segel", "Petugas", "Foto"]);
  buat("Data_Keluar", ["Tanggal", "No Kontainer", "Truk", "Tujuan", "Jumlah", "Segel", "Petugas", "Foto"]);
  let sm = ss.getSheetByName("Summary");
  if (!sm) sm = ss.insertSheet("Summary");
  sm.getRange("A1:B4").setValues([
    ["Total Masuk", "=COUNTA(Data_Masuk!B2:B)"],
    ["Total Keluar", "=COUNTA(Data_Keluar!B2:B)"],
    ["Stok di Depo", "=B1-B2"],
    ["Total Transaksi", "=B1+B2"],
  ]);
}

function doPost(e) {
  let hasil;
  try {
    const p = JSON.parse(e.postData.contents);
    const aksi = { login, dashboard, simpanMasuk, simpanKeluar, history, stokKontainer, hapus }[p.aksi];
    hasil = aksi ? aksi(p) : { sukses: false, pesan: "Aksi tidak dikenal" };
  } catch (err) {
    hasil = { sukses: false, pesan: String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(hasil)).setMimeType(ContentService.MimeType.JSON);
}

const sheet = (n) => SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n);

function login(p) {
  const rows = sheet("Users").getDataRange().getValues().slice(1);
  const u = rows.find((r) => String(r[0]) === p.username && String(r[1]) === p.password);
  return u ? { sukses: true, nama: u[2] || u[0] } : { sukses: false, pesan: "Username / password salah" };
}

function dashboard() {
  const m = Math.max(sheet("Data_Masuk").getLastRow() - 1, 0);
  const k = Math.max(sheet("Data_Keluar").getLastRow() - 1, 0);
  return { sukses: true, masuk: m, keluar: k, stok: m - k, bulanan: bulanan() };
}

// data 6 bulan terakhir untuk grafik dashboard
function bulanan() {
  const tz = Session.getScriptTimeZone();
  const nama = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const now = new Date();
  const hasil = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    hasil.push({ kunci: Utilities.formatDate(d, tz, "yyyy-MM"), bulan: nama[d.getMonth()] + " " + String(d.getFullYear()).slice(2), masuk: 0, keluar: 0 });
  }
  const isi = (nm, f) => sheet(nm).getDataRange().getValues().slice(1).forEach((r) => {
    if (!r[0]) return;
    const b = hasil.find((x) => x.kunci === Utilities.formatDate(new Date(r[0]), tz, "yyyy-MM"));
    if (b) b[f]++;
  });
  isi("Data_Masuk", "masuk");
  isi("Data_Keluar", "keluar");
  return hasil;
}

// kontainer yang masih ada di depo (sudah masuk, belum keluar)
function daftarStok() {
  const keluar = sheet("Data_Keluar").getDataRange().getValues().slice(1).map((r) => String(r[1]).toUpperCase());
  const stok = [];
  sheet("Data_Masuk").getDataRange().getValues().slice(1).forEach((r) => {
    const no = String(r[1]).toUpperCase();
    if (no && keluar.indexOf(no) === -1) stok.push({ noKontainer: no, truk: r[2], barang: r[3], jumlah: r[4], segel: r[5] });
  });
  return stok;
}
function stokKontainer() { return { sukses: true, data: daftarStok() }; }

function hapus(p) {
  const sh = sheet(p.jenis === "Masuk" ? "Data_Masuk" : "Data_Keluar");
  const row = Number(p.row);
  if (row < 2 || row > sh.getLastRow()) return { sukses: false, pesan: "Data tidak ditemukan" };
  if (String(sh.getRange(row, 2).getValue()) !== String(p.noKontainer)) return { sukses: false, pesan: "Data sudah berubah, buka ulang History" };
  sh.deleteRow(row);
  return { sukses: true };
}

function simpanFoto(base64, nama) {
  if (!base64) return "";
  const it = DriveApp.getFoldersByName(FOLDER_FOTO);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_FOTO);
  const blob = Utilities.newBlob(Utilities.base64Decode(base64.split(",")[1]), "image/jpeg", nama + ".jpg");
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

function simpanMasuk(p) {
  const foto = simpanFoto(p.foto, "masuk_" + p.noKontainer + "_" + Date.now());
  sheet("Data_Masuk").appendRow([new Date(), p.noKontainer, p.truk, p.barang, p.jumlah, p.segel, p.petugas, foto]);
  return { sukses: true };
}

function simpanKeluar(p) {
  if (!daftarStok().some((s) => s.noKontainer === String(p.noKontainer).toUpperCase())) return { sukses: false, pesan: "Kontainer tidak ada di depo" };
  const foto = simpanFoto(p.foto, "keluar_" + p.noKontainer + "_" + Date.now());
  sheet("Data_Keluar").appendRow([new Date(), p.noKontainer, p.truk, p.tujuan, p.jumlah, p.segel, p.petugas, foto]);
  return { sukses: true };
}

function history() {
  const tz = Session.getScriptTimeZone();
  const baca = (nama, jenis) => sheet(nama).getDataRange().getValues().slice(1).map((r, i) => ({
    row: i + 2, tgl: r[0], tanggal: Utilities.formatDate(new Date(r[0]), tz, "dd/MM/yyyy HH:mm"),
    jenis, noKontainer: r[1], truk: r[2], keterangan: r[3], jumlah: r[4], segel: r[5], foto: r[7],
  }));
  const data = baca("Data_Masuk", "Masuk").concat(baca("Data_Keluar", "Keluar"))
    .sort((a, b) => new Date(b.tgl) - new Date(a.tgl));
  data.forEach((d) => delete d.tgl);
  return { sukses: true, data };
}
