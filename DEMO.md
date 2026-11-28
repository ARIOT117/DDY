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

## 7. Despliegue en Railway (sin localhost)

La imagen (`Dockerfile`) trae Node y Tesseract en español; `railway.json` le dice a Railway que la use y que revise la salud en `/api/cases`. Cada push a `main` redespliega solo.

**Una sola vez, en railway.com** (lo hace quien tenga acceso al repo `ARIOT117/DDY` en GitHub):

1. *New Project → Deploy from GitHub repo →* `ARIOT117/DDY`, rama `main`.
2. *Variables* del servicio (las secretas se pegan ahí, nunca en el repo):
   - `SI_PROVIDER=cloud`
   - `SI_CLOUD_MODEL=` el mismo valor que en tu `.env.local`
   - `SI_API_KEY=` la clave del proveedor (secreta)
   - `TRAZA_RESET_TOKEN=` el mismo valor que en tu `.env.local` (secreto, para reiniciar)
   - Opcionales: `TRAZA_PREPARE_LIMIT` (por IP cada 10 min, 20 por defecto) y `TRAZA_PREPARE_GLOBAL_LIMIT` (por hora, 200 por defecto).
3. *Settings → Volumes → New Volume* con *Mount Path* `/app/.traza-state`. Sin volumen, cada redespliegue borra revisiones y aprobaciones.
4. *Settings → Networking → Generate Domain* para obtener la URL pública.
5. Deja una sola réplica: el límite por IP y el candado de revisiones viven en memoria de una instancia.

En el despliegue no hay Ollama: si la nube falla, la cadena es nube → reglas, y la hoja lo rotula igual.

**Antes de presentar**, desde tu computadora:

```bash
scripts/demo.sh reset https://TU-URL.up.railway.app    # usa TRAZA_RESET_TOKEN de .env.local
scripts/demo.sh check https://TU-URL.up.railway.app
```

**Probar la imagen en local** (opcional): `docker build -t traza . && docker run -p 3000:3000 --env-file .env.local -v traza-state:/app/.traza-state traza`.
