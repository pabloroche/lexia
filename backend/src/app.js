import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from './db.js';
import { seed } from './seed.js';
import { signToken, checkPassword, publicUser, requireAuth } from './auth.js';
import { calculateDeadline } from './deadlines.js';
import { analyzeText, isTextFile } from './analysis.js';
import { localChat, makeDraft, geminiChat } from './ai.js';
import { uuid, nowIso, dateOffset, round2, HttpError } from './util.js';

const VERSION = '1.0.0';
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const RESOURCES = {
  clients: {
    table: 'clients', required: ['name'],
    fields: { name: 'text', type: 'text', nif: 'text', email: 'text', phone: 'text', address: 'text', city: 'text', notes: 'text', status: 'text', tags: 'text' },
    enums: { type: ['persona', 'empresa'], status: ['activo', 'potencial', 'archivado'] },
    defaults: { type: 'persona', status: 'activo' },
    search: ['r.name', 'r.email', 'r.nif', 'r.city', 'r.phone'],
    from: 'clients r', select: 'r.*', order: 'r.name ASC',
  },
  cases: {
    table: 'cases', required: ['client_id', 'title'],
    fields: { code: 'text', client_id: 'text', title: 'text', area: 'text', status: 'text', priority: 'text', court: 'text', autos: 'text', nig: 'text', opponent: 'text', opponent_lawyer: 'text', responsible: 'text', description: 'text', amount: 'number', probability: 'number', opened_at: 'text' },
    enums: { area: ['Civil', 'Laboral', 'Penal', 'Familia', 'Mercantil', 'Administrativo', 'Inmobiliario', 'Fiscal'], status: ['abierto', 'en_tramite', 'esperando', 'cerrado'], priority: ['alta', 'media', 'baja'] },
    defaults: { status: 'abierto', priority: 'media' },
    search: ['r.title', 'r.code', 'r.opponent', 'cl.name', 'r.autos'],
    from: 'cases r LEFT JOIN clients cl ON cl.id = r.client_id',
    select: 'r.*, cl.name AS client_name', order: 'r.created_at DESC',
  },
  deadlines: {
    table: 'deadlines', required: ['case_id', 'title', 'due_date'],
    fields: { case_id: 'text', title: 'text', due_date: 'text', type: 'text', status: 'text', notes: 'text' },
    enums: { type: ['procesal', 'vista', 'reunion', 'vencimiento'], status: ['pendiente', 'hecho'] },
    defaults: { type: 'procesal', status: 'pendiente' },
    search: ['r.title', 'c.code', 'cl.name'],
    from: 'deadlines r LEFT JOIN cases c ON c.id = r.case_id LEFT JOIN clients cl ON cl.id = c.client_id',
    select: 'r.*, c.code AS case_code, c.title AS case_title, c.client_id AS client_id, cl.name AS client_name',
    order: 'r.due_date ASC',
  },
  tasks: {
    table: 'tasks', required: ['title'],
    fields: { case_id: 'text', client_id: 'text', title: 'text', due_date: 'text', priority: 'text', status: 'text', assignee: 'text' },
    enums: { priority: ['alta', 'media', 'baja'], status: ['pendiente', 'en_curso', 'hecha'] },
    defaults: { priority: 'media', status: 'pendiente' },
    search: ['r.title', 'c.code', 'cl.name'],
    from: 'tasks r LEFT JOIN cases c ON c.id = r.case_id LEFT JOIN clients cl ON cl.id = COALESCE(r.client_id, c.client_id)',
    select: 'r.*, c.code AS case_code, c.title AS case_title, cl.name AS client_name',
    order: 'r.due_date ASC',
  },
  invoices: {
    table: 'invoices', required: ['client_id', 'concept'],
    fields: { number: 'text', client_id: 'text', case_id: 'text', concept: 'text', base: 'number', vat_rate: 'number', irpf_rate: 'number', status: 'text', issued_at: 'text', due_at: 'text', paid_at: 'text' },
    enums: { status: ['borrador', 'emitida', 'cobrada', 'vencida'] },
    defaults: { base: 0, vat_rate: 21, irpf_rate: 0, status: 'borrador' },
    search: ['r.number', 'r.concept', 'cl.name'],
    from: 'invoices r LEFT JOIN clients cl ON cl.id = r.client_id LEFT JOIN cases c ON c.id = r.case_id',
    select: 'r.*, cl.name AS client_name, c.code AS case_code', order: 'r.issued_at DESC',
  },
  messages: {
    table: 'messages', required: ['client_id', 'body'],
    fields: { client_id: 'text', case_id: 'text', channel: 'text', direction: 'text', body: 'text', is_read: 'int' },
    enums: { channel: ['correo', 'whatsapp', 'portal'], direction: ['in', 'out'] },
    defaults: { channel: 'portal', direction: 'in', is_read: 0 },
    search: ['r.body', 'cl.name'],
    from: 'messages r LEFT JOIN clients cl ON cl.id = r.client_id LEFT JOIN cases c ON c.id = r.case_id',
    select: 'r.*, cl.name AS client_name, c.code AS case_code', order: 'r.created_at ASC',
  },
  events: {
    table: 'events', required: ['title'],
    fields: { case_id: 'text', client_id: 'text', type: 'text', title: 'text', body: 'text', visible_client: 'int', author: 'text' },
    enums: { type: ['nota', 'llamada', 'correo', 'notificacion', 'escrito', 'vista', 'reunion'] },
    defaults: { type: 'nota', visible_client: 0 },
    search: ['r.title', 'r.body', 'c.code'],
    from: 'events r LEFT JOIN cases c ON c.id = r.case_id LEFT JOIN clients cl ON cl.id = COALESCE(r.client_id, c.client_id)',
    select: 'r.*, c.code AS case_code, c.title AS case_title, cl.name AS client_name',
    order: 'r.created_at DESC',
  },
  'time-entries': {
    table: 'time_entries', required: ['case_id'],
    fields: { case_id: 'text', description: 'text', minutes: 'int', rate: 'number', billable: 'int' },
    enums: {}, defaults: { minutes: 0, rate: 0, billable: 1 },
    search: ['r.description', 'c.code'],
    from: 'time_entries r LEFT JOIN cases c ON c.id = r.case_id LEFT JOIN clients cl ON cl.id = c.client_id',
    select: 'r.*, c.code AS case_code, cl.name AS client_name', order: 'r.created_at DESC',
  },
};

function sanitize(cfg, body, { partial = false } = {}) {
  const out = {};
  for (const [field, type] of Object.entries(cfg.fields)) {
    if (!(field in body)) continue;
    let v = body[field];
    if (v === '' || v === undefined) v = null;
    if (v !== null && type === 'number') { v = Number(v); if (Number.isNaN(v)) throw new HttpError(400, `El campo ${field} debe ser un número.`); }
    if (v !== null && type === 'int') { v = Math.round(Number(v)); if (Number.isNaN(v)) throw new HttpError(400, `El campo ${field} debe ser un número entero.`); }
    if (v !== null && type === 'text') v = String(v).trim();
    if (v !== null && cfg.enums[field] && !cfg.enums[field].includes(v)) {
      throw new HttpError(400, `Valor no válido para ${field}: usa ${cfg.enums[field].join(', ')}.`);
    }
    out[field] = v;
  }
  if (!partial) {
    for (const [k, v] of Object.entries(cfg.defaults)) if (out[k] == null) out[k] = v;
    for (const req of cfg.required) {
      if (out[req] == null || out[req] === '') throw new HttpError(400, `Falta el campo obligatorio: ${req}.`);
    }
  }
  return out;
}

export async function createApp({ dataDir = process.env.DATA_DIR || './data' } = {}) {
  const db = await createDb(dataDir);
  await seed(db, dataDir);
  const uploadsDir = path.join(dataDir, 'uploads');
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    if (process.env.CORS_ORIGIN) {
      res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN);
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, x-gemini-key');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
      if (req.method === 'OPTIONS') return res.sendStatus(204);
    }
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  const getItem = async (name, id) => {
    const cfg = RESOURCES[name];
    return db.get(`SELECT ${cfg.select} FROM ${cfg.from} WHERE r.id = ?`, [id]);
  };
  const checkFk = async (data) => {
    if (data.client_id && !(await db.get('SELECT id FROM clients WHERE id = ?', [data.client_id]))) {
      throw new HttpError(400, 'El cliente indicado no existe.');
    }
    if (data.case_id && !(await db.get('SELECT id FROM cases WHERE id = ?', [data.case_id]))) {
      throw new HttpError(400, 'El expediente indicado no existe.');
    }
  };
  const deriveClient = async (data) => {
    if (!data.client_id && data.case_id) {
      const c = await db.get('SELECT client_id FROM cases WHERE id = ?', [data.case_id]);
      if (c) data.client_id = c.client_id;
    }
  };
  const compute = (name, data, existing = {}) => {
    const merged = { ...existing, ...data };
    if (name === 'invoices') {
      data.total = round2(Number(merged.base || 0) * (1 + Number(merged.vat_rate || 0) / 100 - Number(merged.irpf_rate || 0) / 100));
      if (merged.status === 'cobrada' && !merged.paid_at) data.paid_at = dateOffset(0);
    }
    if (name === 'time-entries') data.amount = round2(Number(merged.minutes || 0) / 60 * Number(merged.rate || 0));
  };
  async function insertRow(name, data) {
    const cfg = RESOURCES[name];
    const row = { id: uuid(), ...data, created_at: nowIso(), updated_at: nowIso() };
    const cols = Object.keys(row);
    await db.run(`INSERT INTO ${cfg.table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      cols.map((c) => row[c]));
    return getItem(name, row.id);
  }
  async function nextCode(table, field) {
    const year = new Date().getFullYear();
    const rows = await db.all(`SELECT ${field} AS v FROM ${table} WHERE ${field} LIKE ?`, [`${year}/%`]);
    let max = 0;
    for (const r of rows) max = Math.max(max, Number(String(r.v).split('/')[1]) || 0);
    return `${year}/${String(max + 1).padStart(4, '0')}`;
  }

  // --- Salud y auth ---
  app.get('/api/health', (_req, res) => res.json({ ok: true, db: db.kind, version: VERSION }));
  app.post('/api/auth/login', wrap(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) throw new HttpError(400, 'Indica correo y contraseña.');
    const user = await db.get('SELECT * FROM users WHERE LOWER(email) = LOWER(?)', [String(email).trim()]);
    if (!user || !checkPassword(String(password), user.password_hash)) {
      throw new HttpError(401, 'Correo o contraseña incorrectos.');
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  }));
  app.use('/api', requireAuth);
  app.get('/api/auth/me', wrap(async (req, res) => {
    const user = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    if (!user) throw new HttpError(401, 'Sesión no válida.');
    res.json({ user: publicUser(user) });
  }));

  // --- Dashboard y búsqueda ---
  app.get('/api/dashboard', wrap(async (_req, res) => {
    const one = async (sql, p = []) => (await db.get(sql, p)) || {};
    const [clients, casesOpen, deadlinesWeek, tasksOpen, pending, overdue, collected, documents, unread] = await Promise.all([
      one("SELECT COUNT(*) AS n FROM clients WHERE status != 'archivado'"),
      one("SELECT COUNT(*) AS n FROM cases WHERE status != 'cerrado'"),
      one("SELECT COUNT(*) AS n FROM deadlines WHERE status='pendiente' AND due_date <= ?", [dateOffset(7)]),
      one("SELECT COUNT(*) AS n FROM tasks WHERE status != 'hecha'"),
      one("SELECT COALESCE(SUM(total),0) AS n FROM invoices WHERE status IN ('emitida','vencida')"),
      one("SELECT COALESCE(SUM(total),0) AS n FROM invoices WHERE status = 'vencida'"),
      one("SELECT COALESCE(SUM(total),0) AS n FROM invoices WHERE status='cobrada' AND paid_at >= ?", [`${new Date().getFullYear()}-01-01`]),
      one('SELECT COUNT(*) AS n FROM documents'),
      one("SELECT COUNT(*) AS n FROM messages WHERE direction='in' AND is_read = 0"),
    ]);
    const num = (r) => Number(r.n || 0);
    const [deadlines, tasks, activity, casesByStatus, casesByArea, invoiceRows] = await Promise.all([
      db.all(`SELECT d.*, c.code AS case_code, c.title AS case_title, cl.name AS client_name
              FROM deadlines d LEFT JOIN cases c ON c.id=d.case_id LEFT JOIN clients cl ON cl.id=c.client_id
              WHERE d.status='pendiente' ORDER BY d.due_date ASC LIMIT 8`),
      db.all(`SELECT t.*, c.code AS case_code, cl.name AS client_name FROM tasks t
              LEFT JOIN cases c ON c.id=t.case_id LEFT JOIN clients cl ON cl.id=COALESCE(t.client_id,c.client_id)
              WHERE t.status != 'hecha' ORDER BY t.due_date ASC LIMIT 6`),
      db.all(`SELECT e.*, c.code AS case_code, cl.name AS client_name FROM events e
              LEFT JOIN cases c ON c.id=e.case_id LEFT JOIN clients cl ON cl.id=COALESCE(e.client_id,c.client_id)
              ORDER BY e.created_at DESC LIMIT 8`),
      db.all('SELECT status, COUNT(*) AS count FROM cases GROUP BY status'),
      db.all('SELECT area, COUNT(*) AS count FROM cases GROUP BY area'),
      db.all("SELECT issued_at, total FROM invoices WHERE status != 'borrador' AND issued_at >= ?", [dateOffset(-200)]),
    ]);
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const m = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`);
    }
    const invoicesByMonth = months.map((month) => ({
      month, total: round2(invoiceRows.filter((r) => String(r.issued_at).startsWith(month))
        .reduce((s, r) => s + Number(r.total || 0), 0)),
    }));
    res.json({
      stats: { clients: num(clients), casesOpen: num(casesOpen), deadlinesWeek: num(deadlinesWeek),
        tasksOpen: num(tasksOpen), pendingAmount: round2(num(pending)), overdueAmount: round2(num(overdue)),
        collectedYear: round2(num(collected)), documents: num(documents) },
      deadlines, tasks, activity,
      casesByStatus: casesByStatus.map((r) => ({ status: r.status, count: Number(r.count) })),
      casesByArea: casesByArea.map((r) => ({ area: r.area, count: Number(r.count) })),
      invoicesByMonth, messagesUnread: num(unread),
    });
  }));

  app.get('/api/search', wrap(async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ clients: [], cases: [], documents: [] });
    const like = `%${q.toLowerCase()}%`;
    const [clients, cases, documents] = await Promise.all([
      db.all(`SELECT * FROM clients WHERE LOWER(name) LIKE ? OR LOWER(COALESCE(email,'')) LIKE ? OR LOWER(COALESCE(nif,'')) LIKE ? LIMIT 6`, [like, like, like]),
      db.all(`SELECT c.*, cl.name AS client_name FROM cases c LEFT JOIN clients cl ON cl.id=c.client_id
              WHERE LOWER(c.title) LIKE ? OR LOWER(COALESCE(c.code,'')) LIKE ? OR LOWER(COALESCE(c.opponent,'')) LIKE ? OR LOWER(COALESCE(cl.name,'')) LIKE ? LIMIT 6`,
        [like, like, like, like]),
      db.all(`SELECT d.id,d.name,d.category,d.summary,d.size,d.mime,d.created_at,d.client_id,d.case_id,d.visible_client,
                     cl.name AS client_name, c.code AS case_code
              FROM documents d LEFT JOIN clients cl ON cl.id=d.client_id LEFT JOIN cases c ON c.id=d.case_id
              WHERE LOWER(d.name) LIKE ? OR LOWER(COALESCE(d.summary,'')) LIKE ? LIMIT 6`, [like, like]),
    ]);
    res.json({ clients, cases, documents });
  }));

  app.post('/api/conflict-check', wrap(async (req, res) => {
    const name = String(req.body?.name || '').trim();
    if (!name) throw new HttpError(400, 'Indica un nombre para comprobar el conflicto de intereses.');
    const like = `%${name.toLowerCase()}%`;
    const [clients, opponents, lawyers] = await Promise.all([
      db.all('SELECT name, status FROM clients WHERE LOWER(name) LIKE ?', [like]),
      db.all(`SELECT c.opponent AS name, c.code, cl.name AS client_name FROM cases c
              LEFT JOIN clients cl ON cl.id=c.client_id WHERE LOWER(COALESCE(c.opponent,'')) LIKE ?`, [like]),
      db.all(`SELECT c.opponent_lawyer AS name, c.code FROM cases c
              WHERE LOWER(COALESCE(c.opponent_lawyer,'')) LIKE ?`, [like]),
    ]);
    res.json({ matches: [
      ...clients.map((r) => ({ type: 'cliente', name: r.name, detail: `Cliente del despacho (${r.status})` })),
      ...opponents.map((r) => ({ type: 'parte contraria', name: r.name, detail: `Parte contraria en ${r.code} de ${r.client_name || ''}` })),
      ...lawyers.map((r) => ({ type: 'contacto', name: r.name, detail: `Letrado contrario en ${r.code}` })),
    ] });
  }));

  // --- Plazos procesales (antes del CRUD genérico de deadlines) ---
  app.post('/api/deadlines/calculate', wrap(async (req, res) => {
    res.json(calculateDeadline(req.body || {}));
  }));
  app.post('/api/deadlines/from-calculation', wrap(async (req, res) => {
    const { case_id, title } = req.body || {};
    if (!case_id || !title) throw new HttpError(400, 'Indica expediente y título del plazo.');
    const calculation = calculateDeadline(req.body);
    const item = await insertRow('deadlines', sanitize(RESOURCES.deadlines, {
      case_id, title, due_date: calculation.due_date, type: 'procesal', status: 'pendiente',
      notes: calculation.explanation.join(' '),
    }));
    res.status(201).json({ item, calculation });
  }));

  // --- Documentos ---
  const docSelect = `d.id,d.name,d.mime,d.size,d.category,d.visible_client,d.client_id,d.case_id,
    d.summary,d.created_at,d.updated_at, cl.name AS client_name, c.code AS case_code`;
  const docFrom = 'documents d LEFT JOIN clients cl ON cl.id=d.client_id LEFT JOIN cases c ON c.id=d.case_id';
  const getDoc = (id) => db.get(`SELECT ${docSelect} FROM ${docFrom} WHERE d.id = ?`, [id]);

  app.get('/api/documents', wrap(async (req, res) => {
    const where = [], params = [];
    if (req.query.q) { where.push('(LOWER(d.name) LIKE ? OR LOWER(COALESCE(d.summary,\'\')) LIKE ?)'); const l = `%${String(req.query.q).toLowerCase()}%`; params.push(l, l); }
    if (req.query.client_id) { where.push('d.client_id = ?'); params.push(req.query.client_id); }
    if (req.query.case_id) { where.push('d.case_id = ?'); params.push(req.query.case_id); }
    const items = await db.all(`SELECT ${docSelect} FROM ${docFrom} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY d.created_at DESC`, params);
    res.json({ items });
  }));

  const upload = multer({
    storage: multer.diskStorage({
      destination: uploadsDir,
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 12);
        cb(null, `${uuid()}${ext}`);
      },
    }),
    limits: { fileSize: 25 * 1024 * 1024 },
  });
  app.post('/api/documents', upload.single('file'), wrap(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Adjunta un fichero en el campo "file".');
    const data = {
      client_id: req.body.client_id || null, case_id: req.body.case_id || null,
      category: req.body.category || null,
      visible_client: ['1', 'true', true].includes(req.body.visible_client) ? 1 : 0,
    };
    await checkFk(data); await deriveClient(data);
    let extracted = '';
    if (isTextFile(req.file.originalname, req.file.mimetype)) {
      extracted = fs.readFileSync(req.file.path, 'utf8').slice(0, 200000);
    }
    const analysis = analyzeText(extracted, { name: req.file.originalname, mime: req.file.mimetype, size: req.file.size });
    const row = { id: uuid(), name: req.file.originalname, stored_name: req.file.filename,
      mime: req.file.mimetype, size: req.file.size, ...data,
      summary: analysis.summary, extracted_text: extracted || null,
      created_at: nowIso(), updated_at: nowIso() };
    const cols = Object.keys(row);
    await db.run(`INSERT INTO documents (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((c) => row[c]));
    res.status(201).json({ item: await getDoc(row.id), analysis });
  }));
  app.get('/api/documents/:id/download', wrap(async (req, res) => {
    const doc = await db.get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
    if (!doc) throw new HttpError(404, 'Documento no encontrado.');
    const filePath = path.join(uploadsDir, path.basename(doc.stored_name));
    if (!fs.existsSync(filePath)) throw new HttpError(404, 'El fichero ya no está en el servidor.');
    res.download(filePath, doc.name);
  }));
  app.put('/api/documents/:id', wrap(async (req, res) => {
    const doc = await db.get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
    if (!doc) throw new HttpError(404, 'Documento no encontrado.');
    const sets = [], params = [];
    for (const field of ['category', 'name']) {
      if (field in req.body) { sets.push(`${field} = ?`); params.push(req.body[field] || null); }
    }
    if ('visible_client' in req.body) { sets.push('visible_client = ?'); params.push(req.body.visible_client ? 1 : 0); }
    if (sets.length) {
      sets.push('updated_at = ?'); params.push(nowIso(), req.params.id);
      await db.run(`UPDATE documents SET ${sets.join(', ')} WHERE id = ?`, params);
    }
    res.json({ item: await getDoc(req.params.id) });
  }));
  app.delete('/api/documents/:id', wrap(async (req, res) => {
    const doc = await db.get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
    if (!doc) throw new HttpError(404, 'Documento no encontrado.');
    await db.run('DELETE FROM documents WHERE id = ?', [req.params.id]);
    fs.rmSync(path.join(uploadsDir, path.basename(doc.stored_name)), { force: true });
    res.json({ ok: true });
  }));
  app.post('/api/documents/:id/analyze', wrap(async (req, res) => {
    const doc = await db.get('SELECT * FROM documents WHERE id = ?', [req.params.id]);
    if (!doc) throw new HttpError(404, 'Documento no encontrado.');
    let text = doc.extracted_text || '';
    if (!text && isTextFile(doc.name, doc.mime || '')) {
      const p = path.join(uploadsDir, path.basename(doc.stored_name));
      if (fs.existsSync(p)) text = fs.readFileSync(p, 'utf8').slice(0, 200000);
    }
    const analysis = analyzeText(text, { name: doc.name, mime: doc.mime, size: doc.size });
    await db.run('UPDATE documents SET summary = ?, extracted_text = COALESCE(?, extracted_text), updated_at = ? WHERE id = ?',
      [analysis.summary, text || null, nowIso(), doc.id]);
    res.json({ analysis });
  }));

  // --- IA ---
  app.post('/api/ai/chat', wrap(async (req, res) => {
    const { message, case_id, anonymize } = req.body || {};
    if (!message || !String(message).trim()) throw new HttpError(400, 'Escribe una pregunta para el asistente.');
    const apiKey = req.headers['x-gemini-key'];
    let reply, mode = 'local', actions = [], sources = [], note = '';
    if (apiKey) {
      try {
        reply = await geminiChat(db, { message: String(message), caseId: case_id, anonymize: Boolean(anonymize), apiKey });
        mode = 'gemini';
        if (case_id) sources = [{ label: 'Expediente en pantalla', case_id }];
      } catch {
        const local = await localChat(db, String(message), case_id);
        ({ reply, actions, sources } = local);
        note = '\n\n_Nota: Gemini no ha respondido (clave o servicio), así que te contesto con el motor local de Lexia._';
      }
    } else {
      ({ reply, actions, sources } = await localChat(db, String(message), case_id));
    }
    await db.run(`INSERT INTO ai_log (id,user_id,mode,anonymized,question,reply_preview,case_id,created_at)
                  VALUES (?,?,?,?,?,?,?,?)`,
      [uuid(), req.user.id, mode, anonymize ? 1 : 0, String(message).slice(0, 500),
       reply.slice(0, 300), case_id || null, nowIso()]);
    res.json({ reply: reply + note, mode, actions, sources });
  }));
  app.post('/api/ai/draft', wrap(async (req, res) => {
    res.json(await makeDraft(db, req.body?.kind, req.body?.case_id));
  }));
  app.get('/api/ai/log', wrap(async (_req, res) => {
    const items = await db.all('SELECT * FROM ai_log ORDER BY created_at DESC LIMIT 50');
    res.json({ items });
  }));
  app.post('/api/ai/save-draft', wrap(async (req, res) => {
    const { case_id, title, body } = req.body || {};
    if (!case_id || !title || !body) throw new HttpError(400, 'Indica expediente, título y texto del borrador.');
    const data = { client_id: null, case_id };
    await checkFk(data); await deriveClient(data);
    const stored = `${uuid()}.txt`;
    const content = `${title}\n\n${body}`;
    fs.writeFileSync(path.join(uploadsDir, stored), content, 'utf8');
    const analysis = analyzeText(content, { name: `${title}.txt`, mime: 'text/plain', size: Buffer.byteLength(content) });
    const row = { id: uuid(), name: `${String(title).slice(0, 120)}.txt`, stored_name: stored,
      mime: 'text/plain', size: Buffer.byteLength(content), category: 'borrador IA', visible_client: 0,
      client_id: data.client_id, case_id, summary: analysis.summary, extracted_text: content,
      created_at: nowIso(), updated_at: nowIso() };
    const cols = Object.keys(row);
    await db.run(`INSERT INTO documents (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((c) => row[c]));
    res.status(201).json({ item: await getDoc(row.id) });
  }));

  // --- Export / import ---
  const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const sendCsv = (res, filename, header, rows) => {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send('\ufeff' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\n'));
  };
  app.get('/api/export/clients.csv', wrap(async (_req, res) => {
    const rows = await db.all('SELECT * FROM clients ORDER BY name');
    sendCsv(res, 'clientes-lexia.csv',
      ['Nombre', 'Tipo', 'NIF', 'Correo', 'Teléfono', 'Dirección', 'Ciudad', 'Estado', 'Etiquetas'],
      rows.map((r) => [r.name, r.type, r.nif, r.email, r.phone, r.address, r.city, r.status, r.tags]));
  }));
  app.get('/api/export/cases.csv', wrap(async (_req, res) => {
    const rows = await db.all(`SELECT c.*, cl.name AS client_name FROM cases c
      LEFT JOIN clients cl ON cl.id=c.client_id ORDER BY c.code`);
    sendCsv(res, 'expedientes-lexia.csv',
      ['Código', 'Cliente', 'Título', 'Área', 'Estado', 'Prioridad', 'Órgano', 'Autos', 'Parte contraria', 'Responsable', 'Cuantía', 'Apertura'],
      rows.map((r) => [r.code, r.client_name, r.title, r.area, r.status, r.priority, r.court, r.autos, r.opponent, r.responsible, r.amount, r.opened_at]));
  }));
  app.post('/api/import/clients', wrap(async (req, res) => {
    const rows = req.body?.rows;
    if (!Array.isArray(rows)) throw new HttpError(400, 'Envía { rows: [...] } con los clientes a importar.');
    let created = 0;
    for (const r of rows.slice(0, 500)) {
      if (!r?.name) continue;
      await insertRow('clients', sanitize(RESOURCES.clients, {
        name: r.name, email: r.email, phone: r.phone, nif: r.nif,
        type: ['persona', 'empresa'].includes(r.type) ? r.type : 'persona', status: 'activo',
      }));
      created++;
    }
    res.status(201).json({ created });
  }));

  // --- Fichas completas y portal ---
  app.get('/api/clients/:id/full', wrap(async (req, res) => {
    const client = await getItem('clients', req.params.id);
    if (!client) throw new HttpError(404, 'Cliente no encontrado.');
    const [cases, documents, messages, invoices, events] = await Promise.all([
      db.all(`SELECT c.*, cl.name AS client_name FROM cases c LEFT JOIN clients cl ON cl.id=c.client_id
              WHERE c.client_id = ? ORDER BY c.created_at DESC`, [req.params.id]),
      db.all(`SELECT ${docSelect} FROM ${docFrom} WHERE d.client_id = ? ORDER BY d.created_at DESC`, [req.params.id]),
      db.all(`SELECT m.*, c.code AS case_code FROM messages m LEFT JOIN cases c ON c.id=m.case_id
              WHERE m.client_id = ? ORDER BY m.created_at ASC`, [req.params.id]),
      db.all(`SELECT i.*, c.code AS case_code FROM invoices i LEFT JOIN cases c ON c.id=i.case_id
              WHERE i.client_id = ? ORDER BY i.issued_at DESC`, [req.params.id]),
      db.all(`SELECT e.*, c.code AS case_code FROM events e LEFT JOIN cases c ON c.id=e.case_id
              WHERE e.client_id = ? ORDER BY e.created_at DESC`, [req.params.id]),
    ]);
    res.json({ client, cases, documents, messages, invoices, events });
  }));
  app.get('/api/cases/:id/full', wrap(async (req, res) => {
    const kase = await getItem('cases', req.params.id);
    if (!kase) throw new HttpError(404, 'Expediente no encontrado.');
    const [client, documents, events, deadlines, tasks, invoices, timeEntries, messages] = await Promise.all([
      db.get('SELECT * FROM clients WHERE id = ?', [kase.client_id]),
      db.all(`SELECT ${docSelect} FROM ${docFrom} WHERE d.case_id = ? ORDER BY d.created_at DESC`, [req.params.id]),
      db.all('SELECT * FROM events WHERE case_id = ? ORDER BY created_at DESC', [req.params.id]),
      db.all('SELECT * FROM deadlines WHERE case_id = ? ORDER BY due_date ASC', [req.params.id]),
      db.all('SELECT * FROM tasks WHERE case_id = ? ORDER BY due_date ASC', [req.params.id]),
      db.all('SELECT * FROM invoices WHERE case_id = ? ORDER BY issued_at DESC', [req.params.id]),
      db.all('SELECT * FROM time_entries WHERE case_id = ? ORDER BY created_at DESC', [req.params.id]),
      db.all('SELECT * FROM messages WHERE case_id = ? ORDER BY created_at ASC', [req.params.id]),
    ]);
    res.json({ case: kase, client, documents, events, deadlines, tasks, invoices, timeEntries, messages });
  }));
  app.get('/api/clients/:id/portal', wrap(async (req, res) => {
    const client = await getItem('clients', req.params.id);
    if (!client) throw new HttpError(404, 'Cliente no encontrado.');
    const [cases, events, documents, invoices, deadlines] = await Promise.all([
      db.all(`SELECT id, code, title, area, status, priority, court, opened_at
              FROM cases WHERE client_id = ? ORDER BY created_at DESC`, [req.params.id]),
      db.all(`SELECT e.id,e.case_id,e.type,e.title,e.body,e.created_at,c.code AS case_code
              FROM events e LEFT JOIN cases c ON c.id=e.case_id
              WHERE e.client_id = ? AND e.visible_client = 1 ORDER BY e.created_at DESC`, [req.params.id]),
      db.all(`SELECT ${docSelect} FROM ${docFrom} WHERE d.client_id = ? AND d.visible_client = 1
              ORDER BY d.created_at DESC`, [req.params.id]),
      db.all('SELECT * FROM invoices WHERE client_id = ? ORDER BY issued_at DESC', [req.params.id]),
      db.all(`SELECT d.*, c.code AS case_code, c.title AS case_title FROM deadlines d
              JOIN cases c ON c.id=d.case_id WHERE c.client_id = ? AND d.status='pendiente'
              ORDER BY d.due_date ASC`, [req.params.id]),
    ]);
    res.json({ client, cases, events, documents, invoices, deadlines });
  }));

  // --- CRUD genérico ---
  for (const [name, cfg] of Object.entries(RESOURCES)) {
    app.get(`/api/${name}`, wrap(async (req, res) => {
      const where = [], params = [];
      if (req.query.q) {
        where.push(`(${cfg.search.map((f) => `LOWER(COALESCE(${f},'')) LIKE ?`).join(' OR ')})`);
        const l = `%${String(req.query.q).toLowerCase()}%`;
        cfg.search.forEach(() => params.push(l));
      }
      if (req.query.client_id) {
        if (name === 'deadlines') { where.push('c.client_id = ?'); }
        else if (name === 'time-entries') { where.push('c.client_id = ?'); }
        else where.push('r.client_id = ?');
        params.push(req.query.client_id);
      }
      if (req.query.case_id && cfg.fields.case_id) { where.push('r.case_id = ?'); params.push(req.query.case_id); }
      if (req.query.status && cfg.fields.status) { where.push('r.status = ?'); params.push(req.query.status); }
      const items = await db.all(`SELECT ${cfg.select} FROM ${cfg.from}
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${cfg.order}`, params);
      res.json({ items });
    }));
    app.get(`/api/${name}/:id`, wrap(async (req, res) => {
      const item = await getItem(name, req.params.id);
      if (!item) throw new HttpError(404, 'No encontrado.');
      res.json({ item });
    }));
    app.post(`/api/${name}`, wrap(async (req, res) => {
      const data = sanitize(cfg, req.body || {});
      await checkFk(data); await deriveClient(data);
      if (name === 'cases' && !data.code) data.code = await nextCode('cases', 'code');
      if (name === 'cases' && !data.opened_at) data.opened_at = dateOffset(0);
      if (name === 'invoices' && !data.number) data.number = await nextCode('invoices', 'number');
      if (name === 'invoices' && !data.issued_at) data.issued_at = dateOffset(0);
      if (name === 'messages' && data.direction === 'out' && !('is_read' in (req.body || {}))) data.is_read = 1;
      if (name === 'events' && !data.author) data.author = req.user.name;
      compute(name, data);
      res.status(201).json({ item: await insertRow(name, data) });
    }));
    app.put(`/api/${name}/:id`, wrap(async (req, res) => {
      const existing = await db.get(`SELECT * FROM ${cfg.table} WHERE id = ?`, [req.params.id]);
      if (!existing) throw new HttpError(404, 'No encontrado.');
      const data = sanitize(cfg, req.body || {}, { partial: true });
      await checkFk(data);
      compute(name, data, existing);
      if (Object.keys(data).length) {
        const sets = Object.keys(data).map((k) => `${k} = ?`);
        sets.push('updated_at = ?');
        await db.run(`UPDATE ${cfg.table} SET ${sets.join(', ')} WHERE id = ?`,
          [...Object.values(data), nowIso(), req.params.id]);
      }
      res.json({ item: await getItem(name, req.params.id) });
    }));
    app.delete(`/api/${name}/:id`, wrap(async (req, res) => {
      const existing = await db.get(`SELECT id FROM ${cfg.table} WHERE id = ?`, [req.params.id]);
      if (!existing) throw new HttpError(404, 'No encontrado.');
      if (name === 'clients') {
        const cases = await db.all('SELECT id FROM cases WHERE client_id = ?', [req.params.id]);
        for (const c of cases) await deleteCase(c.id);
        for (const t of ['messages', 'invoices', 'events', 'tasks', 'documents']) {
          await db.run(`DELETE FROM ${t} WHERE client_id = ?`, [req.params.id]);
        }
      }
      if (name === 'cases') await deleteCase(req.params.id, true);
      else await db.run(`DELETE FROM ${cfg.table} WHERE id = ?`, [req.params.id]);
      res.json({ ok: true });
    }));
  }
  async function deleteCase(caseId, includeSelf = false) {
    for (const t of ['deadlines', 'tasks', 'events', 'time_entries', 'documents']) {
      await db.run(`DELETE FROM ${t} WHERE case_id = ?`, [caseId]);
    }
    await db.run('UPDATE invoices SET case_id = NULL WHERE case_id = ?', [caseId]);
    await db.run('UPDATE messages SET case_id = NULL WHERE case_id = ?', [caseId]);
    if (includeSelf) await db.run('DELETE FROM cases WHERE id = ?', [caseId]);
    else await db.run('DELETE FROM cases WHERE id = ?', [caseId]);
  }

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Ruta de API no encontrada.')));

  // --- Frontend compilado (despliegue en un solo contenedor) ---
  const here = path.dirname(fileURLToPath(import.meta.url));
  const distCandidates = [process.env.FRONTEND_DIST,
    path.resolve(here, '../../frontend/dist'), path.resolve(here, '../frontend/dist')].filter(Boolean);
  const dist = distCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')));
  if (dist) {
    app.use(express.static(dist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE'
        ? 'El fichero supera el máximo de 25 MB.' : `Error al subir el fichero: ${err.message}` });
    }
    const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
    if (status >= 500) console.error('[lexia]', err);
    res.status(status).json({ error: status >= 500 ? 'Error interno del servidor.' : err.message });
  });

  app.locals.db = db;
  return app;
}
