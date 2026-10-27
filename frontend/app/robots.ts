import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://nutwear.example.com";

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // "/admin" sengaja TIDAK dicantumkan: robots.txt bersifat publik dan akan
        // membocorkan keberadaan panel. Halaman admin dilindungi `noindex` (lihat
        // app/admin/layout.tsx) dan tampil sebagai 404 bagi pengunjung.
        disallow: ["/checkout", "/profile"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
