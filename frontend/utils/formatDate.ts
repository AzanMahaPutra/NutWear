/**
 * Format tanggal ISO menjadi format Indonesia, contoh: "2026-07-02" -> "02/07/2026"
 */
export function formatDate(dateString: string): string {
  const date = new Date(dateString);
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

/**
 * Format tanggal murni (tanpa jam) berformat "YYYY-MM-DD" — contoh kolom `date`
 * dari database seperti promo_mulai/promo_selesai — menjadi "DD/MM/YYYY" (format
 * yang sama dengan `formatDate`), contoh: "2026-10-25" -> "25/10/2026".
 *
 * SENGAJA tidak memakai `new Date(...)`: "2026-10-25" di-parse JavaScript sebagai
 * 00:00 UTC, sehingga memformatnya dengan zona waktu lokal browser bisa bergeser
 * satu hari (mis. di zona waktu negatif/Amerika menjadi 24/10). Tanggal murni
 * tidak punya zona waktu, jadi cukup disusun ulang dari teksnya — hasilnya juga
 * identik di server maupun browser (tidak ada risiko hydration mismatch).
 * Mengembalikan "" kalau format tidak dikenali.
 */
export function formatDateOnly(dateOnly: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateOnly);
  if (!match) return "";
  const [, year, month, day] = match;
  return `${day}/${month}/${year}`;
}

/**
 * Format tanggal + jam ISO menjadi format Indonesia, contoh:
 * "2026-07-22T10:05:00Z" -> "22/07/2026 10:05". Dipakai Riwayat Perubahan
 * Stok (Halaman Inventory Stock Admin) supaya "Tanggal Perubahan" tetap
 * jelas walau ada beberapa perubahan pada tanggal yang sama.
 */
export function formatDateTime(dateString: string): string {
  const date = new Date(dateString);
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(date)
    .replace(/\./g, ":");
}

/**
 * Format waktu notifikasi jadi relatif ("Baru saja", "5 menit lalu", dst) untuk
 * notifikasi yang masih baru, lalu jatuh ke format tanggal biasa untuk yang lebih lama.
 * Dipakai NotificationBell (Update 1 — Sistem Notifikasi User).
 */
export function formatNotificationTime(dateString: string): string {
  const date = new Date(dateString);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return "Baru saja";
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return formatDate(dateString);
}
