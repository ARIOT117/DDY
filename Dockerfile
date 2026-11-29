# TRAZA: Next.js + OCR real con Tesseract en español.
FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-spa \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Red hacia el proveedor de SI: IPv4 primero (hay redes que anuncian IPv6 sin ruta de salida) y sin la
# alternancia IPv4/IPv6 de Node, que corta a los 250 ms conexiones lentas pero válidas.
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 \
    NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"
# next.config.ts no se copia: está vacío y, sin TypeScript en la imagen, Next intentaría instalarlo al arrancar.
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/fixtures ./fixtures
COPY --from=build /app/public ./public
# Estado de revisiones: montar aquí un volumen persistente (Railway monta volúmenes como root,
# por eso la imagen corre como root).
RUN mkdir -p /app/.traza-state
EXPOSE 3000
CMD ["node_modules/.bin/next", "start"]
