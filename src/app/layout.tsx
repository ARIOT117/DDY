import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Fuentes dentro del repo (subconjunto latino de Google Fonts, licencia OFL): la compilación no depende de la red.
const serif = localFont({ src: [{ path: "./fonts/newsreader.woff2", weight: "400 500", style: "normal" }, { path: "./fonts/newsreader-italic.woff2", weight: "400 500", style: "italic" }], variable: "--f-serif", display: "swap" });
const sans = localFont({ src: [{ path: "./fonts/plex-sans-variable.woff2", weight: "400 600", style: "normal" }], variable: "--f-sans", display: "swap" });
const mono = localFont({ src: [{ path: "./fonts/plex-mono-400.woff2", weight: "400" }, { path: "./fonts/plex-mono-500.woff2", weight: "500" }], variable: "--f-mono", display: "swap" });

export const metadata: Metadata = { title: "TRAZA · Hoja Viva" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, interactiveWidget: "resizes-content", viewportFit: "cover" };

// Textura de papel activada por defecto; ?fondo=liso la quita antes de pintar.
const fondo = `if(/[?&]fondo=liso(&|$)/.test(location.search))document.documentElement.classList.remove("textura")`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-MX" className={`textura ${serif.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: fondo }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
