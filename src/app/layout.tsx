import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from "next/font/google";
import "./globals.css";

// Fuentes servidas por la propia app (next/font las descarga al compilar): sin depender de lo instalado en el equipo.
const serif = Newsreader({ subsets: ["latin"], weight: ["400", "500"], style: ["normal", "italic"], variable: "--f-serif", display: "swap" });
const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--f-sans", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--f-mono", display: "swap" });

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
