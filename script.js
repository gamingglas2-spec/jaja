// ===================================================================
// KONFIGURASI: tempel URL Web App Google Apps Script di sini
// ===================================================================
const API_URL = "https://script.google.com/macros/s/AKfycbx9c4agNvRot1OkbeOpAIiPPXwhLlfxtKEScVN9CgAcDudp_GFkFM-x5e269fulmA-a/exec";

const $ = (id) => document.getElementById(id);
let semuaHistory = [];
let filterAktif = "semua";

/* ---------- Helper ---------- */
function tampilToast(pesan) {
  const t = $("toast");
  t.textContent = pesan;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2500);
}
function loading(on) { $("loading").classList.toggle("hidden", !on); }

// Semua request memakai POST text/plain agar tidak kena preflight CORS Apps Script
async function api(aksi, data = {}) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ aksi, ...data }),
  });
  return res.json();
}

function bacaFoto(file) {
  // kompres foto agar ringan dikirim dari HP
  return new Promise((resolve, reject) => {
    if (!file) return resolve("");
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const maks = 900;
        const skala = Math.min(1, maks / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = img.width * skala;
        c.height = img.height * skala;
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.7));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ---------- FITUR 1: LOGIN / LOGOUT (session) ---------- */
function cekSession() {
  const user = sessionStorage.getItem("user");
  if (user) {
    $("halamanLogin").classList.add("hidden");
    $("app").classList.remove("hidden");
    $("infoUser").textContent = "Petugas: " + user;
    muatDashboard();
  } else {
    $("halamanLogin").classList.remove("hidden");
    $("app").classList.add("hidden");
  }
}

$("formLogin").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = $("username").value.trim();
  const password = $("password").value.trim();
  $("errLogin").textContent = "";
  if (!username || !password) {
    $("errLogin").textContent = "Username dan password wajib diisi!";
    return;
  }
  loading(true);
  try {
    const r = await api("login", { username, password });
    if (r.sukses) {
      sessionStorage.setItem("user", r.nama || username);
      $("formLogin").reset();
      cekSession();
    } else {
      $("errLogin").textContent = r.pesan || "Login gagal";
    }
  } catch (err) {
    $("errLogin").textContent = "Tidak bisa terhubung ke database.";
  }
  loading(false);
});

$("btnLogout").addEventListener("click", () => {
  sessionStorage.removeItem("user");
  cekSession();
});

/* ---------- Navigasi menu ---------- */
document.querySelectorAll(".side-nav button").forEach((btn) => {
  btn.addEventListener("click", () => {
    const m = btn.dataset.menu;
    document.querySelectorAll(".side-nav button").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".menu").forEach((s) => s.classList.remove("active"));
    $("menu-" + m).classList.add("active");
    window.scrollTo(0, 0);
    tutupSidebar();
    if (m === "dashboard") muatDashboard();
    if (m === "history") muatHistory();
    if (m === "output") muatStok();
  });
});

/* ---------- Sidebar (buka/tutup di HP) ---------- */
function tutupSidebar() {
  $("sidebar").classList.remove("buka");
  $("overlay").classList.remove("buka");
}
$("btnMenu").addEventListener("click", () => {
  $("sidebar").classList.add("buka");
  $("overlay").classList.add("buka");
});
$("overlay").addEventListener("click", tutupSidebar);

/* ---------- FITUR 2: DASHBOARD ---------- */
async function muatDashboard() {
  loading(true);
  try {
    const r = await api("dashboard");
    if (r.sukses) {
      $("totMasuk").textContent = r.masuk;
      $("totKeluar").textContent = r.keluar;
      $("totStok").textContent = r.stok;
      $("totTransaksi").textContent = r.masuk + r.keluar;
      if (r.bulanan) gambarChart(r.bulanan);
      $("statusKontainer").textContent = r.stok > 0 ? r.stok + " kontainer masih di depo" : "Depo kosong";
    }
  } catch (err) { tampilToast("Gagal memuat dashboard"); }
  loading(false);
}
$("btnRefresh").addEventListener("click", muatDashboard);

function gambarChart(data) {
  const maks = Math.max(1, ...data.flatMap((d) => [d.masuk, d.keluar]));
  const tinggi = 150;
  $("chartBulanan").innerHTML =
    '<div class="chart">' + data.map((d) => `
      <div class="chart-col">
        <div class="bar masuk" style="height:${Math.round((d.masuk / maks) * tinggi)}px"><span>${d.masuk}</span></div>
        <div class="bar keluar" style="height:${Math.round((d.keluar / maks) * tinggi)}px"><span>${d.keluar}</span></div>
      </div>`).join("") + '</div>' +
    '<div class="chart-labels">' + data.map((d) => `<span>${esc(d.bulan)}</span>`).join("") + '</div>';
}

/* ---------- Validasi form ---------- */
const POLA_KONTAINER = /^[A-Za-z]{4}\d{7}$/;           // 4 huruf + 7 angka
const POLA_TRUK = /^[A-Za-z]{1,2}\s?\d{1,4}\s?[A-Za-z]{0,3}$/;

function validasi(f, errEl) {
  let pesan = "";
  Object.values(f.fields).forEach((el) => el.classList.remove("salah"));
  for (const [nama, el] of Object.entries(f.fields)) {
    if (!el.value.trim()) { pesan = nama + " tidak boleh kosong!"; el.classList.add("salah"); break; }
  }
  if (!pesan) {
    if (!POLA_KONTAINER.test(f.fields["No. Kontainer"].value.trim())) {
      pesan = "No. Kontainer harus 4 huruf + 7 angka (contoh MSKU1234567)";
      f.fields["No. Kontainer"].classList.add("salah");
    } else if (!POLA_TRUK.test(f.fields["No. Polisi Truk"].value.trim())) {
      pesan = "Format No. Polisi tidak valid (contoh DA 1234 AB)";
      f.fields["No. Polisi Truk"].classList.add("salah");
    } else if (Number(f.fields["Jumlah"].value) < 1) {
      pesan = "Jumlah minimal 1";
      f.fields["Jumlah"].classList.add("salah");
    } else if (!f.foto.files[0]) {
      pesan = "Foto bukti wajib diupload / diambil!";
    }
  }
  $(errEl).textContent = pesan;
  return !pesan;
}

/* ---------- Preview foto ---------- */
function pasangPreview(inputId, imgId) {
  $(inputId).addEventListener("change", async () => {
    const file = $(inputId).files[0];
    const img = $(imgId);
    if (!file) return img.classList.add("hidden");
    img.src = await bacaFoto(file);
    img.classList.remove("hidden");
  });
}
pasangPreview("mFoto", "prevMasuk");
pasangPreview("kFoto", "prevKeluar");

/* ---------- FITUR 3: INPUT BARANG (MASUK) ---------- */
$("formMasuk").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = {
    fields: {
      "No. Kontainer": $("mNo"), "No. Polisi Truk": $("mTruk"),
      "Nama Barang": $("mBarang"), "Jumlah": $("mJumlah"), "No. Segel": $("mSegel"),
    },
    foto: $("mFoto"),
  };
  if (!validasi(f, "errMasuk")) return;
  loading(true);
  try {
    const foto = await bacaFoto($("mFoto").files[0]);
    const r = await api("simpanMasuk", {
      noKontainer: $("mNo").value.trim().toUpperCase(),
      truk: $("mTruk").value.trim().toUpperCase(),
      barang: $("mBarang").value.trim(),
      jumlah: Number($("mJumlah").value),
      segel: $("mSegel").value.trim(),
      petugas: sessionStorage.getItem("user"),
      foto,
    });
    if (r.sukses) {
      tampilToast("✅ Data masuk tersimpan");
      $("formMasuk").reset();
      $("prevMasuk").classList.add("hidden");
    } else $("errMasuk").textContent = r.pesan || "Gagal menyimpan";
  } catch (err) { $("errMasuk").textContent = "Gagal terhubung ke database."; }
  loading(false);
});

/* ---------- Pilih kontainer yang ada di depo (untuk Output) ---------- */
let daftarStok = [];
async function muatStok() {
  const sel = $("kNo");
  try {
    const r = await api("stokKontainer");
    daftarStok = r.sukses ? r.data : [];
  } catch (err) {
    daftarStok = [];
    tampilToast("Gagal memuat stok kontainer");
  }
  sel.innerHTML = daftarStok.length
    ? '<option value="">-- Pilih kontainer --</option>' +
      daftarStok.map((d) => `<option value="${esc(d.noKontainer)}">${esc(d.noKontainer)} - ${esc(d.barang)}</option>`).join("")
    : '<option value="">Tidak ada kontainer di depo</option>';
  $("kTruk").value = $("kJumlah").value = $("kSegel").value = "";
}
$("kNo").addEventListener("change", () => {
  const d = daftarStok.find((x) => x.noKontainer === $("kNo").value);
  $("kTruk").value = d ? d.truk : "";
  $("kJumlah").value = d ? d.jumlah : "";
  $("kSegel").value = d ? d.segel : "";
});

/* ---------- FITUR 4: OUTPUT BARANG (KELUAR) ---------- */
$("formKeluar").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = {
    fields: {
      "No. Kontainer": $("kNo"), "No. Polisi Truk": $("kTruk"),
      "Tujuan": $("kTujuan"), "Jumlah": $("kJumlah"), "No. Segel": $("kSegel"),
    },
    foto: $("kFoto"),
  };
  if (!validasi(f, "errKeluar")) return;
  loading(true);
  try {
    const foto = await bacaFoto($("kFoto").files[0]);
    const r = await api("simpanKeluar", {
      noKontainer: $("kNo").value.trim().toUpperCase(),
      truk: $("kTruk").value.trim().toUpperCase(),
      tujuan: $("kTujuan").value.trim(),
      jumlah: Number($("kJumlah").value),
      segel: $("kSegel").value.trim(),
      petugas: sessionStorage.getItem("user"),
      foto,
    });
    if (r.sukses) {
      tampilToast("✅ Data keluar tersimpan");
      $("formKeluar").reset();
      $("prevKeluar").classList.add("hidden");
      muatStok();
    } else $("errKeluar").textContent = r.pesan || "Gagal menyimpan";
  } catch (err) { $("errKeluar").textContent = "Gagal terhubung ke database."; }
  loading(false);
});

/* ---------- FITUR 5: HISTORY ---------- */
async function muatHistory() {
  $("isiHistory").innerHTML = '<tr><td colspan="8" class="center">Memuat...</td></tr>';
  try {
    const r = await api("history");
    semuaHistory = r.sukses ? r.data : [];
    tampilHistory();
  } catch (err) {
    $("isiHistory").innerHTML = '<tr><td colspan="8" class="center">Gagal memuat data</td></tr>';
  }
}

function tampilHistory() {
  const data = semuaHistory.filter((d) => filterAktif === "semua" || d.jenis === filterAktif);
  if (!data.length) {
    $("isiHistory").innerHTML = '<tr><td colspan="8" class="center">Belum ada data</td></tr>';
    return;
  }
  $("isiHistory").innerHTML = data.map((d) => `
    <tr>
      <td>${esc(d.tanggal)}</td>
      <td><span class="badge ${esc(d.jenis)}">${esc(d.jenis)}</span></td>
      <td>${esc(d.noKontainer)}</td>
      <td>${esc(d.truk)}</td>
      <td>${esc(d.keterangan)}</td>
      <td>${esc(d.jumlah)}</td>
      <td>${esc(d.segel)}</td>
      <td>${d.foto ? `<a href="${esc(d.foto)}" target="_blank" rel="noopener">Lihat</a>` : "-"}</td>
      <td><button class="btn-hapus" data-jenis="${esc(d.jenis)}" data-row="${esc(d.row)}" data-no="${esc(d.noKontainer)}">🗑 Hapus</button></td>
    </tr>`).join("");
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

document.querySelectorAll(".chip").forEach((c) => {
  c.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach((x) => x.classList.remove("active"));
    c.classList.add("active");
    filterAktif = c.dataset.filter;
    tampilHistory();
  });
});

/* ---------- Hapus data ---------- */
$("isiHistory").addEventListener("click", async (e) => {
  const b = e.target.closest(".btn-hapus");
  if (!b) return;
  if (!confirm("Hapus data " + b.dataset.no + " (" + b.dataset.jenis + ")?\nData di spreadsheet juga ikut terhapus.")) return;
  loading(true);
  try {
    const r = await api("hapus", { jenis: b.dataset.jenis, row: Number(b.dataset.row), noKontainer: b.dataset.no });
    if (r.sukses) {
      tampilToast("🗑 Data berhasil dihapus");
      await muatHistory();
    } else tampilToast(r.pesan || "Gagal menghapus");
  } catch (err) { tampilToast("Gagal terhubung ke database"); }
  loading(false);
});

/* ---------- Mulai ---------- */
cekSession();
