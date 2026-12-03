/**
 * Deteksi kecerahan foto di sisi klien (HTML5 <canvas>, tanpa library tambahan).
 * Dipakai form Banner admin untuk mengatur Overlay Gelap otomatis saat upload.
 */

/** Rata-rata luminance di atas nilai ini (skala 0–255) dianggap "terlalu terang". */
export const BRIGHT_LUMINANCE_THRESHOLD = 150;
/** Overlay otomatis untuk foto terang: 35% (sedikit di atas ambang) s/d 40% (sangat terang). */
export const AUTO_OVERLAY_MIN = 35;
export const AUTO_OVERLAY_MAX = 40;
/** Overlay otomatis untuk foto yang sudah cukup gelap. */
export const AUTO_OVERLAY_DARK = 0;

export interface ImageBrightness {
  /** Rata-rata luminance seluruh gambar, 0–255. */
  average: number;
  /** Rata-rata luminance separuh kiri gambar (area teks banner), 0–255. */
  left: number;
  isBright: boolean;
  /** Nilai overlay yang disarankan, 0–100. */
  suggestedOverlay: number;
}

const SAMPLE_WIDTH = 96; // gambar diperkecil dulu: cepat & cukup akurat untuk rata-rata

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Gambar tidak dapat dibaca"));
    };
    img.src = url;
  });
}

/** Hitung rata-rata luminance (rumus Rec. 709) dari data piksel RGBA pada kolom [x0, x1). */
export function averageLuminance(data: Uint8ClampedArray, width: number, height: number, x0 = 0, x1 = width): number {
  let sum = 0;
  let count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * 4;
      const alpha = data[i + 3] / 255;
      if (alpha === 0) continue;
      // Piksel transparan dianggap menyatu dengan latar putih.
      const r = data[i] * alpha + 255 * (1 - alpha);
      const g = data[i + 1] * alpha + 255 * (1 - alpha);
      const b = data[i + 2] * alpha + 255 * (1 - alpha);
      sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      count++;
    }
  }
  return count === 0 ? 0 : sum / count;
}

export function suggestOverlayFromLuminance(luminance: number): number {
  if (luminance <= BRIGHT_LUMINANCE_THRESHOLD) return AUTO_OVERLAY_DARK;
  const t = Math.min(1, (luminance - BRIGHT_LUMINANCE_THRESHOLD) / (255 - BRIGHT_LUMINANCE_THRESHOLD));
  return Math.round(AUTO_OVERLAY_MIN + t * (AUTO_OVERLAY_MAX - AUTO_OVERLAY_MIN));
}

/**
 * Analisis kecerahan file gambar. Foto dianggap terang bila rata-rata luminance
 * seluruh gambar ATAU sisi kirinya (tempat teks berada) > 150.
 * Melempar error bila gambar tak bisa didekode / canvas tidak tersedia — pemanggil
 * sebaiknya menangkapnya dan membiarkan overlay apa adanya.
 */
export async function detectImageBrightness(file: File): Promise<ImageBrightness> {
  const img = await loadImage(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) throw new Error("Ukuran gambar tidak valid");

  const width = Math.min(SAMPLE_WIDTH, srcW);
  const height = Math.max(1, Math.round((srcH / srcW) * width));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas tidak tersedia");
  ctx.drawImage(img, 0, 0, width, height);

  const { data } = ctx.getImageData(0, 0, width, height);
  const average = averageLuminance(data, width, height);
  const left = averageLuminance(data, width, height, 0, Math.max(1, Math.floor(width / 2)));
  const decisive = Math.max(average, left);

  return {
    average,
    left,
    isBright: decisive > BRIGHT_LUMINANCE_THRESHOLD,
    suggestedOverlay: suggestOverlayFromLuminance(decisive),
  };
}
