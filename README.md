# Lexia · CRM jurídico con IA

Aplicación de gestión para despachos de abogados, construida para la prueba del proceso de selección de **Desarrollador/a experto/a en IA** de Derecho Virtual. La referencia es Despachator; Lexia no lo copia: resuelve el mismo problema —que cuando un cliente llama, nadie encuentra su documentación ni sabe en qué punto está su asunto— con criterio propio.

**Acceso de prueba:** `demo@lexia.es` / `Lexia2026!` (también hay botón de acceso demo con un clic en la pantalla de entrada). Todos los datos son ficticios y las fechas de plazos, tareas y facturas se generan relativas al día en que se siembra la base de datos, así que la demo siempre está viva.

## Qué hace

- **Panel del despacho**: plazos de la semana con semáforo, tareas, facturación de los últimos meses, expedientes por estado y materia, actividad reciente y una caja para preguntarle a la IA directamente.
- **Clientes**: fichas de personas y empresas con búsqueda, estado, notas y **comprobación de conflicto de intereses** antes de aceptar un asunto (busca en clientes, partes contrarias y contactos).
- **Expedientes**: código correlativo, materia, estado, prioridad, órgano, autos/NIG, parte contraria y su letrado, cuantía, probabilidad estimada y **memoria del asunto**. Vista lista y **tablero** con arrastrar y soltar entre estados.
- **Bitácora por expediente**: llamadas, notificaciones, escritos, vistas… cada actuación marcada como **interna** o **visible en el portal del cliente**.
- **Documentos**: subida real vinculada a cliente y/o expediente, descarga autenticada, categorías y visibilidad en portal. Al subirlos, la IA los lee: detecta tipo, fechas e importes y **propone crear el plazo** si encuentra un vencimiento.
- **Agenda, plazos y tareas**: vencimientos agrupados (vencidos / hoy y mañana / esta semana) y tareas con responsable y prioridad.
- **Calculadora de plazos procesales**: calendario procesal español explicado día a día —empieza el día siguiente a la notificación, excluye sábados, domingos, festivos nacionales, **todo agosto y del 24 de diciembre al 6 de enero** (arts. 130.2 y 133 LEC; 182–183 LOPJ), actuaciones urgentes, orden administrativo (Ley 39/2015) y **día de gracia hasta las 15:00** (art. 135.5 LEC)—. El resultado se guarda como plazo en el expediente con un clic. Es orientativo: faltan los festivos autonómicos y locales, y la propia interfaz lo dice.
- **Facturación y cobros**: horas y suplidos por expediente, facturas con IVA e IRPF y numeración automática, estados (borrador/emitida/cobrada/vencida) y pendiente de cobro de un vistazo.
- **Mensajes**: correo, WhatsApp y portal de cada cliente en una sola conversación, con **borrador de respuesta generado por la IA** que nunca se envía sin revisión. En la demo el envío queda registrado en la ficha; en producción saldría desde el correo/WhatsApp del despacho.
- **Portal del cliente**: vista previa exacta de lo que ve el cliente —sus asuntos, novedades que marcas como visibles, próximas fechas, documentos compartidos y facturas—. Lo interno no sale del despacho.
- **Asistente IA**: responde sobre los datos reales del despacho (plazos de la semana, resumen de un expediente por su código, facturación pendiente, tareas, redactar un correo) y devuelve acciones ejecutables (abrir el expediente, crear tarea/plazo). Funciona **sin clave** con un motor local sobre la base de datos, y con **tu clave de Gemini (BYOK)** usa el modelo completo con el contexto del despacho. La clave se guarda solo en el navegador y viaja en cada petición: nunca queda en el servidor ni en el repositorio.
- **Privacidad RGPD**: anonimización activada por defecto —antes de enviar contexto al modelo, nombres y DNI se sustituyen por referencias como `[CLIENTE_000001]`— y **registro de cada consulta a la IA** con hora, modo y si salió anonimizada.
- **Escritos con IA**: resumen del asunto, correo al cliente, hoja de encargo y escrito de trámite rellenados con los datos de la ficha, editables y guardables en el expediente.
- **Búsqueda global (⌘K)**, importación de clientes desde CSV y exportación de clientes/expedientes a CSV. Tus datos, tuyos.
- **Responsive** de verdad: barra lateral en escritorio, navegación inferior en el móvil.

## Arquitectura

```
crm-juridico-ia/
├── frontend/   React 18 + Vite, CSS propio (sin framework de utilidades), lucide-react
│   ├── src/App.jsx        shell, login, búsqueda global ⌘K
│   ├── src/views1.jsx     panel, clientes y ficha de cliente
│   ├── src/views2.jsx     expedientes (lista/tablero), ficha de expediente, documentos
│   ├── src/views3.jsx     agenda, calculadora, facturación, mensajes, IA, portal, ajustes
│   ├── src/forms.jsx      formularios (cliente, expediente, plazo, tarea, factura, subida)
│   ├── src/api.js         cliente API; token y clave BYOK solo en el navegador
│   └── Dockerfile + nginx.conf (proxy /api → backend)
├── backend/    Node 24 + Express 4 (ESM), dependencias mínimas: express, multer, pg
│   ├── src/app.js         rutas REST (contrato en docs/CONTRATO-API.md)
│   ├── src/db.js          adaptador dual Postgres / SQLite con SQL portable
│   ├── src/auth.js        token HMAC-SHA256 propio + scrypt con salt
│   ├── src/deadlines.js   motor de plazos procesales (LEC/LRJS/LJCA/Ley 39/2015)
│   ├── src/ai.js          motor IA local + Gemini BYOK con anonimización y registro
│   ├── src/analysis.js    lectura de documentos: tipo, fechas, importes, plazo sugerido
│   ├── src/seed.js        datos ficticios con fechas relativas
│   └── test/              tests con node:test (11)
├── docs/CONTRATO-API.md   contrato frontend ⇄ backend
├── Dockerfile             despliegue en un solo contenedor (frontend + API)
└── docker-compose.yml     despliegue separado: frontend + backend + Postgres
```

Decisiones que merece la pena contar:

- **Base de datos dual**: con `DATABASE_URL` usa Postgres; sin ella, SQLite (`node:sqlite`, sin dependencias nativas) en el volumen de datos. La demo arranca sin configurar nada y producción usa Postgres, con el mismo SQL portable y un adaptador fino de placeholders.
- **IA que funciona sin clave**: quien evalúa no tiene por qué tener una API key. El motor local responde sobre datos reales; Gemini es una mejora opcional con la clave del usuario, nunca una dependencia para que la aplicación se entienda.
- **Seguridad básica pero real**: contraseñas con scrypt y salt, token firmado con caducidad, subidas con nombre saneado (uuid + extensión) servidas solo por descarga autenticada —nunca como estáticos—, límite de tamaño, cabeceras de seguridad, CORS solo si se configura y errores en español.
- **Sin claves en el repositorio**: todo secreto va por variables de entorno (ver `.env.example` en `backend/`).

## Cómo ejecutarlo

### Opción A · Docker Compose (frontend + backend + Postgres)

```bash
docker compose up --build
# http://localhost:8080  ·  demo@lexia.es / Lexia2026!
```

### Opción B · Un solo contenedor (ideal para EasyPanel)

```bash
docker build -t lexia .
docker run -p 3001:3001 -e JWT_SECRET=un-secreto-largo -v lexia-data:/app/data lexia
# http://localhost:3001
```

Sin `DATABASE_URL` usa SQLite en el volumen; con `DATABASE_URL` de Postgres, lo usa a él.

### Opción C · Desarrollo

```bash
cd backend && npm install && npm start        # API en :3001 (siembra la demo si la BD está vacía)
cd frontend && npm install && npm run dev     # Vite en :5173 con proxy /api → :3001
cd backend && npm test                        # 11 tests
```

Variables de entorno del backend: `PORT`, `DATA_DIR`, `JWT_SECRET` (obligatorio en producción), `DATABASE_URL` (opcional), `CORS_ORIGIN` (opcional), `FRONTEND_DIST` (opcional).

## Herramientas de IA utilizadas

- **Claude (Muse)** como copiloto de desarrollo: diseño de la arquitectura y del contrato API, construcción del frontend y del backend en paralelo, seed de datos ficticios, tests y verificación end-to-end con capturas en escritorio y móvil.
- **Gemini** como modelo opcional dentro del producto (BYOK), con anonimización previa y registro de consultas.
- La calculadora de plazos y el motor IA local son código propio determinista: en un despacho, un vencimiento no puede depender de que un modelo «lo razone bien».

## Qué haría con más tiempo

1. **Integraciones reales**: correo (Gmail/Outlook) y WhatsApp entrando en la ficha del cliente, LexNET (importar el ZIP de notificaciones y archivar con sus plazos) y calendario (Google/Outlook) con avisos 3 días y 1 día antes.
2. **Festivos autonómicos y locales** por partido judicial en la calculadora, y plazos por meses/años de fecha a fecha.
3. **Firma**: hoja de encargo y presupuestos firmables desde el portal con código de un solo uso; firma de PDF con certificado.
4. **Facturación completa**: provisiones de fondos e igualas, recordatorios de cobro automáticos y modelos 303/130/111/115 calculados desde las facturas.
5. **Roles y permisos por abogado**, conector MCP personal para Claude/ChatGPT con permisos por asunto (la misma anonimización y el mismo registro que ya tiene el asistente interno).
6. **OCR de escaneos** y lectura de PDF con extracción de texto para el análisis documental (hoy lee texto plano/Markdown/CSV/JSON y resume el resto por metadatos).
7. Tests de frontend y CI en GitHub Actions; copias de seguridad programadas del volumen.

---

*Prueba exclusiva para el proceso de selección de Derecho Virtual. Datos 100% ficticios.*
