# Lexia — Contrato API (frontend ⇄ backend)

Base: `/api`. JSON. Auth: `Authorization: Bearer <token>` en todo salvo login y health.
Errores: `{ "error": "mensaje en español" }` con status adecuado.

## Auth
- `POST /api/auth/login` `{email,password}` → `{token,user:{id,email,name,role,initials}}`
- `GET /api/auth/me` → `{user}`
- Demo: `demo@lexia.es` / `Lexia2026!` (rol admin). Segundo: `equipo@lexia.es` / `Lexia2026!` (rol abogado).

## Dashboard / búsqueda
- `GET /api/dashboard` → `{stats:{clients,casesOpen,deadlinesWeek,tasksOpen,pendingAmount,overdueAmount,collectedYear,documents}, deadlines:[...próximos 8 con case_code,case_title,client_name], tasks:[...6], activity:[events 8], casesByStatus:[{status,count}], casesByArea:[{area,count}], invoicesByMonth:[{month,total}] (últimos 6 meses), messagesUnread}`
- `GET /api/search?q=` → `{clients:[],cases:[],documents:[]}` (máx 6 c/u)

## CRUD genérico (mismo patrón)
Recursos: `clients`, `cases`, `deadlines`, `tasks`, `invoices`, `messages`, `events`, `time-entries`
- `GET /api/<r>?q=&client_id=&case_id=&status=` → `{items:[...]}` (filas enriquecidas: cases con client_name; deadlines/tasks/invoices/documents/events/messages con client_name/case_code cuando aplique)
- `GET /api/<r>/:id` → `{item}`
- `POST /api/<r>` body campos → `201 {item}`
- `PUT /api/<r>/:id` → `{item}`
- `DELETE /api/<r>/:id` → `{ok:true}`
- `GET /api/clients/:id/full` → `{client,cases,documents,messages,invoices,events}`
- `GET /api/cases/:id/full` → `{case (con client_name),client,documents,events,deadlines,tasks,invoices,timeEntries,messages}`
- `GET /api/clients/:id/portal` → `{client,cases (solo campos públicos),events visibles,documents visibles,invoices,deadlines}` — vista portal del cliente.
- `POST /api/conflict-check` `{name}` → `{matches:[{type:'cliente'|'parte contraria'|'contacto',name,detail}]}`

Campos:
- clients: name,type('persona'|'empresa'),nif,email,phone,address,city,notes,status('activo'|'potencial'|'archivado'),tags
- cases: code,client_id,title,area('Civil'|'Laboral'|'Penal'|'Familia'|'Mercantil'|'Administrativo'|'Inmobiliario'|'Fiscal'),status('abierto'|'en_tramite'|'esperando'|'cerrado'),priority('alta'|'media'|'baja'),court,autos,nig,opponent,opponent_lawyer,responsible,description,amount,probability,opened_at
- deadlines: case_id,title,due_date(YYYY-MM-DD),type('procesal'|'vista'|'reunion'|'vencimiento'),status('pendiente'|'hecho'),notes
- tasks: case_id,client_id,title,due_date,priority,status('pendiente'|'en_curso'|'hecha'),assignee
- invoices: number,client_id,case_id,concept,base,vat_rate,irpf_rate,status('borrador'|'emitida'|'cobrada'|'vencida'),issued_at,due_at,paid_at → backend calcula total = base*(1+vat/100-irpf/100)
- messages: client_id,case_id,channel('correo'|'whatsapp'|'portal'),direction('in'|'out'),body,is_read(0/1)
- events (bitácora): case_id,client_id,type('nota'|'llamada'|'correo'|'notificacion'|'escrito'|'vista'|'reunion'),title,body,visible_client(0/1),author
- time-entries: case_id,description,minutes,rate,billable(0/1) → amount calculado

## Documentos
- `GET /api/documents?q=&client_id=&case_id=` → `{items}` (sin extracted_text completo; sí summary, category, visible_client, size, mime, created_at, client_name, case_code)
- `POST /api/documents` multipart: file + client_id, case_id, category, visible_client → `201 {item, analysis:{summary,dates:[],amounts:[],suggestedDeadline:{title,due_date}|null}}`
- `GET /api/documents/:id/download` → fichero (auth por header; frontend usa fetch+blob)
- `PUT /api/documents/:id` {category,visible_client,name}
- `DELETE /api/documents/:id`
- `POST /api/documents/:id/analyze` → `{analysis}` re-analiza texto extraído

## Plazos procesales
- `POST /api/deadlines/calculate` `{notification_date, days, jurisdiction('civil'|'social'|'contencioso'|'administrativo'), urgent(bool), extra_holidays:[YYYY-MM-DD]}` →
  `{due_date, grace_date, start_date, counted:[{date,weekday}], skipped:[{date,reason}], explanation:[string]}` 
  Reglas LEC: empieza día siguiente; excluye sáb/dom, festivos nacionales, agosto y 24dic–6ene (salvo urgent); administrativo (Ley 39/2015): solo sáb/dom/festivos. Día de gracia: hábil siguiente 15:00 (no en administrativo).
- `POST /api/deadlines/from-calculation` `{case_id,title,notification_date,days,jurisdiction,urgent}` → crea deadline con due_date calculado → `{item,calculation}`

## IA
- `POST /api/ai/chat` `{message, case_id?, anonymize(bool)}` header opcional `x-gemini-key` →
  `{reply, mode:'local'|'gemini', actions:[{type:'open_case'|'create_task'|'create_deadline', label, payload}], sources:[{label,case_id?}]}`
  Sin clave: motor local sobre datos reales (plazos semana, resumen expediente por código/nombre, tareas, facturación pendiente, redactar correo, qué falta). Con clave: Gemini con contexto del despacho (anonimizado si anonymize).
- `POST /api/ai/draft` `{kind:'correo_cliente'|'hoja_encargo'|'escrito_tramite'|'resumen_expediente', case_id}` → `{title, body}` plantilla rellena con datos reales.
- `GET /api/ai/log` → `{items}` registro de consultas IA.
- `POST /api/ai/save-draft` `{case_id,title,body}` → guarda como documento .txt en el expediente → `{item}`

## Export / misc
- `GET /api/export/clients.csv` y `/api/export/cases.csv` (auth header, blob)
- `POST /api/import/clients` `{rows:[{name,email,phone,nif,type}]}` → `{created}`
- `GET /api/health` → `{ok:true,db:'sqlite'|'postgres',version}`

## Seed
Datos 100% ficticios, fechas relativas a hoy (plazos/tareas/facturas siempre vivos):
8 clientes, 12 expedientes, documentos con fichero real descargable, bitácora,
plazos, tareas, facturas, horas, mensajes. Seed solo si la BD está vacía.
