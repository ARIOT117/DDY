# TRAZA — guía de demostración

Todo corre en local con datos sintéticos. No hay secretos: `.env.local` solo dice qué modelo local usar.

## 1. Una sola vez en la computadora de la demo

```bash
sudo pacman -S tesseract tesseract-data-spa        # OCR en español (Arch/CachyOS)
ollama pull qwen2.5:7b-instruct-q4_K_M             # modelo de SI local
cp .env.example .env.local                         # luego: SI_PROVIDER=cloud, SI_API_KEY y SI_CLOUD_MODEL (o deja ollama)
npm ci && npm run build
```

## 2. Antes de presentar (≈1 min)

```bash
sudo systemctl start ollama          # si no está activo: systemctl is-active ollama
scripts/demo.sh reset                # deja ambos expedientes sin decisiones ni aprobaciones
npm start                            # TRAZA en http://localhost:3000 (otra terminal)
scripts/demo.sh warm                 # carga el modelo 2 h: la primera preparación tarda ~4 s y no ~10 s
scripts/demo.sh check                # Tesseract, proveedor de SI, Ollama y API; debe terminar en «Listo para la demo.»
```

## 3. Datos de la demo

| Nombre | Folio | Qué muestra |
|---|---|---|
| María Elena Torres | EXP-2026-001 | Conflicto bloqueante: catastro 120 m² vs escritura 125.00 m² del mismo predio |
| Carlos Mendoza Ruiz | EXP-2026-002 | Folio registral sin respaldo: la aprobación queda bloqueada |
| Carlos Mendoza Ruiz | EXP-2026-001 | Nombre y folio no coinciden: sin resultados |
| cualquiera | EXP-999 | Expediente inexistente: sin resultados |

Para demostrar que no hay respuestas fijas: cambia `120` por `122` en la fila `CLAVE-DEMO-001` de `fixtures/catastro.csv`, pulsa «Reprocesar» y el conflicto mostrará 122. Para volver: `git restore fixtures/`.

## 4. Abrir el Word descargado

```bash
libreoffice ~/Downloads/TRAZA_EXP-2026-001_*.docx
```

Página 1: carátula con valores, avisos, modo de SI/OCR y firma humana vacía. Página 2: anexo de trazabilidad (fuente, localizador, cita, estado y decisión humana por campo).

## 5. Si falla la SI

La cadena es automática y siempre queda rotulada en la hoja y en el Word:

| Qué pasa | La hoja muestra |
|---|---|
| La nube responde | `live_si · used` con el modelo de la nube |
| Falla la nube (red, clave, límite) | `local_si · used` y la nota «SI en la nube falló (…)» |
| Fallan la nube y Ollama | `local_si · rejected` y «No demuestra el componente de SI en esta preparación» |

- El verificador, el conflicto y el Word funcionan igual en los tres casos.
- Sin internet en el lugar: `SI_PROVIDER=ollama` en `.env.local` y reinicia `npm start`.
- Para presentar sin ninguna SI a propósito: `SI_PROVIDER= npm start` → `deterministic_fallback`. **No decir que la SI corrió** en ese caso.
- Si falta Tesseract: con un OCR real previo de la misma imagen la hoja dice `OCR cached`; sin él, la escritura aparece como fuente fallida y la aprobación queda bloqueada hasta reprocesar.

## 6. Reinicio

El estado vive en `.traza-state/` (fuera de Git). Reiniciar `npm start` conserva decisiones y aprobaciones; los rótulos de SI/OCR describen la preparación en que se generó esa revisión. Para empezar de cero: `scripts/demo.sh reset`.
