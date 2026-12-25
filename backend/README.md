# Lexia — Backend

CRM jurídico con IA (prueba de selección para Derecho Virtual). API REST según
`../docs/CONTRATO-API.md`.

## Arrancar

```bash
npm install
npm start          # http://localhost:3001
npm run dev        # con recarga automática
npm test           # tests con node:test
```

Usuarios demo (seed automático si la BD está vacía, datos 100 % ficticios con
fechas relativas a hoy):

- `demo@lexia.es` / `Lexia2026!` (admin)
- `equipo@lexia.es` / `Lexia2026!` (abogado)

## Configuración (ver `.env.example`)

| Variable | Uso |
|---|---|
| `PORT` | Puerto HTTP (defecto 3001) |
| `DATA_DIR` | BD SQLite y `uploads/` (defecto `./data`) |
| `JWT_SECRET` | Secreto de firma de tokens (obligatorio en producción) |
| `DATABASE_URL` | Si existe, usa Postgres en lugar de SQLite |
| `CORS_ORIGIN` | Origen CORS permitido (solo desarrollo con frontend aparte) |
| `FRONTEND_DIST` | Ruta al frontend compilado (defecto: `../frontend/dist`) |

## Arquitectura

Node 24 + Express 4 (ESM). Dependencias: `express`, `multer`, `pg`.

- `src/db.js` — adaptador dual: Postgres (`pg`) si hay `DATABASE_URL`, si no
  `node:sqlite` en `DATA_DIR/lexia.db`. SQL portable con placeholders `?`.
- `src/auth.js` — token HMAC-SHA256 propio (7 días) y contraseñas con scrypt.
- `src/app.js` — rutas: auth, dashboard, búsqueda, CRUD genérico
  (clientes, expedientes, plazos, tareas, facturas, mensajes, bitácora, horas),
  documentos (subida/descarga autenticada, análisis), calculadora de plazos,
  IA, exportación CSV e importación. Sirve `../frontend/dist` si existe
  (despliegue en un solo contenedor).
- `src/deadlines.js` — plazos procesales LEC (agosto, Navidad 24 dic–6 ene,
  día de gracia) y administrativos (Ley 39/2015). Festivos nacionales 2026/2027
  del BOE; resultado orientativo.
- `src/analysis.js` — análisis de documentos por reglas: tipo, fechas,
  importes y plazo sugerido.
- `src/ai.js` — asistente local en español sobre datos reales (plazos, resumen
  de expediente, tareas, facturación, huecos, borradores) y Gemini
  (`gemini-2.5-flash`) si el cliente envía su clave en `x-gemini-key`
  (nunca se guarda; anonimización opcional de clientes/NIF; registro en `ai_log`).
- `src/seed.js` — 8 clientes, 12 expedientes, documentos `.txt` reales,
  plazos/tareas/facturas/mensajes con fechas relativas.

## Docker

```bash
docker build -t lexia-backend .
docker run -p 3001:3001 -e JWT_SECRET=... -v lexia-data:/app/data lexia-backend
```

Para un solo contenedor con frontend, copia el `dist` compilado a
`frontend/dist` dentro del contexto de build (o define `FRONTEND_DIST`).
