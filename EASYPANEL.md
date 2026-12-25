# Desplegar Lexia en EasyPanel

Hay dos formas. La **A** (tres servicios: frontend + backend + Postgres) es la
arquitectura separada completa. La **B** (un solo contenedor) es la más simple
para la prueba. Ambas usan el mismo código.

Nombres usados en esta guía (si los cambias, cambia también los hosts internos,
que en EasyPanel son `<proyecto>_<servicio>`):

- Proyecto: `lexia`
- Servicios: `db` (Postgres), `backend` (App), `frontend` (App)
- Hosts internos resultantes: `lexia_db`, `lexia_backend`, `lexia_frontend`

## A · Tres servicios

### 1. Base de datos (`db`)

1. Proyecto `lexia` → **New Service** → **Postgres** → nombre `db` → Create.
   Deja usuario, contraseña y nombre de base de datos por defecto
   (usuario `postgres`, base de datos `lexia`, contraseña generada).
2. Espera a que arranque y entra en su pestaña **Credentials**.
3. Copia la **Internal Connection URL**. Tendrá esta forma:
   ```
   postgres://postgres:<contraseña-generada>@lexia_db:5432/lexia?sslmode=disable
   ```
   Esa es la `DATABASE_URL` del backend, tal cual, sin tocar nada.
4. No le pongas dominio ni lo expongas: la base de datos solo se usa por la red interna.

Al arrancar, el backend crea todas las tablas automáticamente
(`CREATE TABLE IF NOT EXISTS`) y, si la base de datos está vacía, siembra la
demo (usuarios, 8 clientes, 12 expedientes, documentos, plazos, facturas y
mensajes ficticios). No hay que ejecutar ningún SQL a mano.

### 2. Backend (`backend`)

1. **New Service** → **App** → nombre `backend`.
2. **Source**: GitHub → `pabloroche/crm-juridico-ia`, rama `main`.
   - **Build Path**: `/backend`
   - Builder: **Dockerfile** (el `Dockerfile` dentro de `backend/`).
3. **Environment** (pega esto y sustituye los dos valores marcados):
   ```
   NODE_ENV=production
   PORT=3001
   DATA_DIR=/app/data
   JWT_SECRET=<una cadena larga y aleatoria, inventada por ti>
   DATABASE_URL=<la Internal Connection URL copiada del servicio db>
   CORS_ORIGIN=https://<tu-dominio-del-frontend>
   ```
4. **Storage / Mounts**: añade un **Volume** llamado `data` con
   **Mount Path** `/app/data`. Ahí viven los documentos subidos; sin volumen
   se pierden en cada redespliegue.
5. **Domains** (opcional, solo para comprobar la API directamente):
   dominio tipo `api-lexia.tudominio.es` → **Port 3001**, HTTPS activado.
   El frontend no lo necesita: habla con el backend por la red interna.
6. **Deploy** y mira los logs: debe arrancar sin errores. Comprobación:
   `https://api-lexia.tudominio.es/api/health` → `{"ok":true,"db":"postgres",...}`.

### 3. Frontend (`frontend`)

1. **New Service** → **App** → nombre `frontend`.
2. **Source**: GitHub → `pabloroche/crm-juridico-ia`, rama `main`.
   - **Build Path**: `/frontend`
   - Builder: **Dockerfile** (el `Dockerfile` dentro de `frontend/`).
3. **Environment**:
   ```
   BACKEND_HOST=lexia_backend
   BACKEND_PORT=3001
   ```
   Con eso, nginx reenvía `/api/...` al backend por la red interna.
   (En docker-compose local el host es simplemente `backend`, que es el valor por defecto.)
4. **Domains**: tu dominio principal, por ejemplo `lexia.tudominio.es` →
   **Port 80**, HTTPS activado. Este es el enlace que se entrega en la prueba.
5. **Deploy**, abre el dominio y entra con `demo@lexia.es` / `Lexia2026!`.

### Resumen de dominios y puertos

| Servicio | Dominio | Puerto destino | Para qué |
| --- | --- | --- | --- |
| `frontend` | `lexia.tudominio.es` | 80 | La aplicación. Enlace de entrega. |
| `backend` | `api-lexia.tudominio.es` (opcional) | 3001 | Solo comprobar `/api/health`. |
| `db` | ninguno | 5432 (interno) | Postgres, solo red interna. |

## B · Un solo contenedor (alternativa simple)

El `Dockerfile` de la raíz compila el frontend y el backend lo sirve junto a
la API. Sin `DATABASE_URL` usa SQLite en el volumen.

1. **App** nueva → GitHub `pabloroche/crm-juridico-ia`, rama `main`,
   Build Path `/`, builder Dockerfile.
2. Dominio → **Port 3001**, HTTPS activado.
3. Environment: `JWT_SECRET=<cadena larga aleatoria>`
   (y `DATABASE_URL=...` solo si quieres Postgres en vez de SQLite).
4. Volume `data` → Mount Path `/app/data`.
5. Deploy. La primera vez siembra la demo sola.

## Notas

- Si cambias el código: push a `main` y **Redeploy** en EasyPanel.
  Los volúmenes conservan datos y documentos.
- Para empezar de cero con datos frescos (fechas relativas a hoy), borra el
  volumen del backend (y la base de datos si usas Postgres) y redespliega.
- `JWT_SECRET` no va nunca en el repositorio, solo en Environment.
