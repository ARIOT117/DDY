import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "TRAZA · Hoja Viva" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, interactiveWidget: "resizes-content", viewportFit: "cover" };

// Textura de papel activada por defecto; ?fondo=liso la quita antes de pintar.
const fondo = `if(/[?&]fondo=liso(&|$)/.test(location.search))document.documentElement.classList.remove("textura")`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-MX" className="textura" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: fondo }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
