# TRAZA

Reto **SI FOR PAPERWORK** (Equity Link) — equipo DualDynamics.

Con nombre + folio, TRAZA prepara un expediente desde fuentes sintéticas (JSON, CSV, XML y una escritura escaneada con OCR), muestra la fuente de cada dato y sus conflictos, exige decisión humana y exporta un DOCX con anexo de trazabilidad y firma humana vacía. Todos los datos son ficticios.

```bash
npm ci
npm run dev        # http://localhost:3000
npm run typecheck
npm test
npm run build
```

Contrato compartido: `src/types/contracts.ts` (Zod). Mock de UI: `src/mocks/mockCasePacket.ts`.
