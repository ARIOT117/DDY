#!/usr/bin/env bash
# TRAZA — utilidades de demo. Uso: scripts/demo.sh {check|warm|reset} [url]
# Con una URL desplegada: check revisa solo la API; reset usa TRAZA_RESET_TOKEN (variable de entorno o .env.local).
set -uo pipefail
cd "$(dirname "$0")/.."
URL="${2:-http://localhost:3000}"
MODEL="$(grep -E '^SI_MODEL=' .env.local 2>/dev/null | cut -d= -f2-)"; MODEL="${MODEL:-qwen2.5:7b-instruct-q4_K_M}"
ok() { printf '  ✔ %s\n' "$1"; }
bad() { printf '  ✘ %s\n' "$1"; FAIL=1; }
FAIL=0

case "${1:-}" in
  check)
    case "$URL" in http://localhost*|http://127.0.0.1*) LOCAL=1 ;; *) LOCAL=0 ;; esac
    if [ "$LOCAL" = 1 ]; then
    echo "Entorno"
    tesseract --list-langs 2>/dev/null | grep -qx spa && ok "Tesseract con español (spa)" || bad "Falta Tesseract o el idioma spa (OCR caerá a cached o la escritura fallará)"
    PROVIDER="$(grep -E '^SI_PROVIDER=' .env.local 2>/dev/null | cut -d= -f2-)"
    case "$PROVIDER" in
      cloud)
        grep -qE '^SI_API_KEY=.+' .env.local && grep -qE '^SI_CLOUD_MODEL=.+' .env.local \
          && ok ".env.local: SI_PROVIDER=cloud con clave y modelo ($(grep -E '^SI_CLOUD_MODEL=' .env.local | cut -d= -f2-)); respaldo: Ollama $MODEL" \
          || bad ".env.local: SI_PROVIDER=cloud pero falta SI_API_KEY o SI_CLOUD_MODEL (caerá a Ollama)" ;;
      ollama) ok ".env.local: SI_PROVIDER=ollama, modelo $MODEL" ;;
      *) echo "  · .env.local sin SI_PROVIDER: la app correrá en deterministic_fallback (sin SI)" ;;
    esac
    if curl -sf -m 3 http://localhost:11434/api/tags | grep -q "\"$MODEL\""; then ok "Ollama responde y tiene $MODEL"
    elif [ "$PROVIDER" = cloud ]; then echo "  · Ollama no responde: si la nube falla, se usarán reglas deterministas"
    else bad "Ollama no responde o no tiene $MODEL"; fi
    fi
    echo "API ($URL)"
    curl -sf -m 5 "$URL/api/cases?name=Mar%C3%ADa%20Elena%20Torres&folio=EXP-2026-001" | grep -q '"caseId":"EXP-2026-001"' && ok "búsqueda expediente A" || bad "búsqueda expediente A (¿está corriendo TRAZA en $URL?)"
    curl -sf -m 5 "$URL/api/cases?name=Carlos%20Mendoza%20Ruiz&folio=EXP-2026-002" | grep -q '"caseId":"EXP-2026-002"' && ok "búsqueda expediente B" || bad "búsqueda expediente B"
    curl -sf -m 5 "$URL/api/cases?name=X&folio=EXP-999" | grep -q '"cases":\[\]' && ok "folio inexistente → vacío" || bad "folio inexistente"
    [ "$(curl -s -o /dev/null -w '%{http_code}' -m 5 "$URL/api/cases/EXP-2026-001/scan")" = 200 ] && ok "escaneo PNG disponible" || bad "escaneo PNG"
    [ "$FAIL" = 0 ] && echo "Listo para la demo." || { echo "Hay problemas: revisa arriba."; exit 1; }
    ;;
  warm)
    # Carga el modelo en memoria por 2 h para que la primera preparación no tarde.
    curl -sf -m 120 http://localhost:11434/api/generate -d "{\"model\":\"$MODEL\",\"prompt\":\"ok\",\"stream\":false,\"keep_alive\":\"2h\",\"options\":{\"num_predict\":1}}" >/dev/null \
      && ok "modelo $MODEL cargado (2 h)" || { bad "no se pudo cargar $MODEL en Ollama"; exit 1; }
    ;;
  reset)
    if [ -n "${2:-}" ]; then
      # Despliegue: pide al servidor que borre su estado. El token nunca se imprime.
      TOKEN="${TRAZA_RESET_TOKEN:-$(grep -E '^TRAZA_RESET_TOKEN=' .env.local 2>/dev/null | cut -d= -f2-)}"
      [ -n "$TOKEN" ] || { bad "falta TRAZA_RESET_TOKEN (variable de entorno o .env.local)"; exit 1; }
      CODE="$(curl -s -o /dev/null -w '%{http_code}' -m 15 -X POST -H "x-traza-reset-token: $TOKEN" "$URL/api/admin/reset")"
      [ "$CODE" = 200 ] && ok "expedientes reiniciados en $URL" || { bad "reinicio rechazado ($CODE): revisa el token en la plataforma"; exit 1; }
    else
      # Local: borra solo el estado de los expedientes. No toca fixtures ni Git.
      rm -rf .traza-state/cases && ok "expedientes reiniciados (.traza-state/cases borrado)"
      git diff --quiet -- fixtures/ || echo "  · Ojo: hay cambios sin commit en fixtures/ (p. ej. la prueba 120→122). Para volver: git restore fixtures/"
    fi
    ;;
  *) echo "Uso: scripts/demo.sh {check|warm|reset} [url]"; exit 2 ;;
esac
