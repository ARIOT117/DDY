"""Genera las escrituras FICTICIAS en PNG. Uso: python3 -I fixtures/tools/render_scans.py"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "scans"
FONT = "/usr/share/fonts/TTF/DejaVuSerif.ttf"
HEAD = ["ESCRITURA FICTICIA — DOCUMENTO SINTÉTICO", "NOTARÍA PÚBLICA NO. 99 (FICTICIA)"]
TAIL = ["Gravámenes: según constancia del registro.", "DATOS FICTICIOS. NO TIENE VALIDEZ LEGAL."]

CASES = {
    "EXP-2026-001": [
        "Escritura pública número 4,512, volumen 87.",
        "Comparece la señora MARÍA ELENA TORRES,",
        "quien adquiere el inmueble que se describe.",
        "Clave del predio: CLAVE-DEMO-001",
        "Domicilio: Calle Encino 125, Col. Las Granjas",
        "Superficie construida del predio CLAVE-DEMO-001: 98.00 m2",
        "Superficie del terreno del predio CLAVE-DEMO-001: 125.00 m2",
        "Folio registral del predio CLAVE-DEMO-001: FR-DEMO-007731",
    ],
    "EXP-2026-002": [
        "Escritura pública número 4,610, volumen 88.",
        "Comparece el señor CARLOS MENDOZA RUIZ,",
        "quien adquiere el inmueble que se describe.",
        "Clave del predio: CLAVE-DEMO-002",
        "Domicilio: Av. Nogal 48, Col. Centro",
        "Superficie del terreno del predio CLAVE-DEMO-002: 200.00 m2",
        "Folio registral: en trámite.",
    ],
}

def render(name, body):
    font = ImageFont.truetype(FONT, 30)
    bold = ImageFont.truetype(FONT.replace("Serif.ttf", "Serif-Bold.ttf"), 32)
    lines = [(t, bold) for t in HEAD] + [("", font)] + [(t, font) for t in body] + [("", font)] + [(t, bold) for t in TAIL]
    img = Image.new("L", (1500, 120 + 52 * len(lines)), 255)
    d = ImageDraw.Draw(img)
    y = 60
    for text, f in lines:
        d.text((70, y), text, fill=0, font=f)
        y += 52
    img.save(OUT / f"{name}.png", optimize=True)

if __name__ == "__main__":
    for k, v in CASES.items():
        render(k, v)
    print("ok", file=sys.stderr)
