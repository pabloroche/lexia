# Desplegar Lexia en EasyPanel (un solo servicio)

La forma más simple y la recomendada para la prueba: **una app, un dominio, un volumen**.
El `Dockerfile` de la raíz compila el frontend y el backend lo sirve junto a la API.
Sin `DATABASE_URL` usa SQLite en el volumen, así que no hay que crear Postgres.

## Pasos

1. En EasyPanel, crea una **App** nueva en tu proyecto (por ejemplo `lexia`).
2. Fuente: **GitHub** → repositorio `pabloroche/crm-juridico-ia`, rama `main`.
   - Build: **Dockerfile** (el de la raíz, ruta `Dockerfile`).
3. **Dominio**: añade el que quieras (por ejemplo `lexia.tudominio.es`) y actívale HTTPS.
   - Puerto interno: **3001**.
4. **Variables de entorno**:
   ```
   JWT_SECRET=<una cadena larga y aleatoria>
   ```
   (Opcional, solo si quieres Postgres en vez de SQLite:)
   ```
   DATABASE_URL=postgres://usuario:contraseña@host:puerto/basedatos
   ```
5. **Volumen** (imprescindible para que datos y documentos sobrevivan a redespliegues):
   - Nombre: `lexia-data` · Ruta de montaje: `/app/data`
6. **Deploy**. La primera vez siembra sola la demo: 8 clientes, 12 expedientes,
   documentos, plazos, facturas y mensajes, todo ficticio.
7. Entra con `demo@lexia.es` / `Lexia2026!` y comprueba en el móvil y en el ordenador.

## Comprobaciones rápidas

- `https://tu-dominio/api/health` debe responder `{"ok":true,...}`.
- Si cambias el código: push a `main` y **Redeploy** en EasyPanel. El volumen conserva los datos.
- Para empezar de cero con datos frescos (fechas relativas a hoy), borra el volumen y redespliega.

## Alternativa: servicios separados

`docker-compose.yml` levanta frontend (nginx, puerto 8080) + backend + Postgres.
En EasyPanel también puedes crear los tres servicios por separado usando
`frontend/Dockerfile` y `backend/Dockerfile`, pero para esta prueba el contenedor
único es menos frágil: un dominio, sin CORS y sin segundo certificado.
