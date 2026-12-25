import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { calculateDeadline } from '../src/deadlines.js';
import { analyzeText } from '../src/analysis.js';
import { createApp } from '../src/app.js';

// ---------- Calculadora de plazos ----------
test('plazos: agosto inhábil en civil', () => {
  const r = calculateDeadline({ notification_date: '2026-07-29', days: 3, jurisdiction: 'civil' });
  assert.equal(r.due_date, '2026-09-01'); // 30 y 31 jul + 1 sep
  assert.equal(r.grace_date, '2026-09-02');
  assert.ok(r.skipped.some((s) => s.reason.includes('agosto')));
});

test('plazos: Navidad 24 dic–6 ene inhábil en civil', () => {
  const r = calculateDeadline({ notification_date: '2026-12-22', days: 3, jurisdiction: 'civil' });
  assert.equal(r.due_date, '2027-01-08'); // 23 dic, 7 y 8 ene
  assert.equal(r.grace_date, '2027-01-11'); // lunes siguiente
  assert.ok(r.skipped.some((s) => s.date === '2026-12-25'));
});

test('plazos: administrativo cuenta Navidad y no tiene día de gracia', () => {
  const r = calculateDeadline({ notification_date: '2026-12-22', days: 3, jurisdiction: 'administrativo' });
  assert.equal(r.due_date, '2026-12-28'); // 23, 24 y 28 dic (25 festivo, 26-27 finde)
  assert.equal(r.grace_date, null);
});

test('plazos: urgente cuenta agosto', () => {
  const r = calculateDeadline({ notification_date: '2026-07-30', days: 2, jurisdiction: 'civil', urgent: true });
  assert.equal(r.due_date, '2026-08-03'); // 31 jul y 3 ago
});

test('análisis: detecta fecha de audiencia e importes', () => {
  const future = new Date(); future.setDate(future.getDate() + 30);
  const dd = String(future.getDate()).padStart(2, '0');
  const mm = String(future.getMonth() + 1).padStart(2, '0');
  const a = analyzeText(
    `NOTIFICACIÓN. Se señala audiencia para el ${dd}/${mm}/${future.getFullYear()}. ` +
    'La indemnización reclamada asciende a 18.450 euros.');
  assert.equal(a.suggestedDeadline?.due_date,
    `${future.getFullYear()}-${mm}-${dd}`);
  assert.ok(a.amounts.includes(18450));
});

// ---------- API ----------
let server, base, token, dataDir;
before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexia-test-'));
  const app = await createApp({ dataDir });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

const api = async (method, url, body, headers = {}) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

test('health público y login correcto/incorrecto', async () => {
  const health = await fetch(`${base}/api/health`).then((r) => r.json());
  assert.equal(health.ok, true);
  assert.equal(health.db, 'sqlite');
  const bad = await api('POST', '/api/auth/login', { email: 'demo@lexia.es', password: 'mal' });
  assert.equal(bad.status, 401);
  const noAuth = await fetch(`${base}/api/dashboard`);
  assert.equal(noAuth.status, 401);
  const ok = await api('POST', '/api/auth/login', { email: 'demo@lexia.es', password: 'Lexia2026!' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.role, 'admin');
  token = ok.data.token;
});

test('dashboard con seed vivo', async () => {
  const { status, data } = await api('GET', '/api/dashboard');
  assert.equal(status, 200);
  assert.equal(data.stats.clients, 8);
  assert.ok(data.stats.casesOpen >= 10);
  assert.ok(data.deadlines.length > 0);
  assert.equal(data.invoicesByMonth.length, 6);
  assert.ok(data.messagesUnread > 0);
});

test('CRUD cliente + expediente + factura con total calculado', async () => {
  const client = await api('POST', '/api/clients', { name: 'Cliente de Prueba', type: 'persona', city: 'Sevilla' });
  assert.equal(client.status, 201);
  const clientId = client.data.item.id;
  const kase = await api('POST', '/api/cases', { client_id: clientId, title: 'Asunto de prueba', area: 'Civil' });
  assert.equal(kase.status, 201);
  assert.match(kase.data.item.code, /^\d{4}\/\d{4}$/);
  assert.equal(kase.data.item.client_name, 'Cliente de Prueba');
  const inv = await api('POST', '/api/invoices', { client_id: clientId, case_id: kase.data.item.id,
    concept: 'Honorarios', base: 1000, vat_rate: 21, irpf_rate: 15, status: 'emitida' });
  assert.equal(inv.data.item.total, 1060);
  const full = await api('GET', `/api/cases/${kase.data.item.id}/full`);
  assert.equal(full.data.invoices.length, 1);
  const upd = await api('PUT', `/api/clients/${clientId}`, { city: 'Dos Hermanas' });
  assert.equal(upd.data.item.city, 'Dos Hermanas');
  const bad = await api('POST', '/api/clients', { type: 'persona' });
  assert.equal(bad.status, 400);
  const del = await api('DELETE', `/api/clients/${clientId}`);
  assert.equal(del.data.ok, true);
});

test('subida, análisis y descarga de documento', async () => {
  const cases = await api('GET', '/api/cases?q=2026/0014');
  const caseId = cases.data.items[0].id;
  const future = new Date(); future.setDate(future.getDate() + 20);
  const fecha = `${String(future.getDate()).padStart(2, '0')}/${String(future.getMonth() + 1).padStart(2, '0')}/${future.getFullYear()}`;
  const form = new FormData();
  form.append('file', new Blob([`NOTIFICACIÓN. El plazo para recurrir vence el ${fecha}. Importe: 2.500 euros.`],
    { type: 'text/plain' }), 'notificacion.txt');
  form.append('case_id', caseId);
  form.append('category', 'notificación');
  const res = await fetch(`${base}/api/documents`, { method: 'POST',
    headers: { authorization: `Bearer ${token}` }, body: form });
  assert.equal(res.status, 201);
  const { item, analysis } = await res.json();
  assert.ok(analysis.suggestedDeadline);
  assert.ok(analysis.amounts.includes(2500));
  const dl = await fetch(`${base}/api/documents/${item.id}/download`,
    { headers: { authorization: `Bearer ${token}` } });
  assert.equal(dl.status, 200);
  assert.match(await dl.text(), /NOTIFICACIÓN/);
  const noAuth = await fetch(`${base}/api/documents/${item.id}/download`);
  assert.equal(noAuth.status, 401);
});

test('IA local: plazos, resumen por código y facturación', async () => {
  const plazos = await api('POST', '/api/ai/chat', { message: '¿Qué plazos vencen esta semana?' });
  assert.equal(plazos.data.mode, 'local');
  assert.match(plazos.data.reply, /Plazos/);
  const resumen = await api('POST', '/api/ai/chat', { message: 'Resume el expediente 2026/0014' });
  assert.match(resumen.data.reply, /Elena Prieto/);
  assert.ok(resumen.data.actions.some((a) => a.type === 'open_case'));
  const facturas = await api('POST', '/api/ai/chat', { message: '¿Cuánto hay pendiente de cobro?' });
  assert.match(facturas.data.reply, /Pendiente de cobro/);
  const huecos = await api('POST', '/api/ai/chat', { message: '¿Qué expedientes no tienen próxima fecha?' });
  assert.match(huecos.data.reply, /sin próxima fecha|Todo en orden/);
  const log = await api('GET', '/api/ai/log');
  assert.ok(log.data.items.length >= 3);
});

test('borrador y calculadora por API', async () => {
  const cases = await api('GET', '/api/cases?q=2026/0014');
  const draft = await api('POST', '/api/ai/draft', { kind: 'correo_cliente', case_id: cases.data.items[0].id });
  assert.match(draft.data.body, /Elena/);
  const calc = await api('POST', '/api/deadlines/calculate',
    { notification_date: '2026-12-22', days: 3, jurisdiction: 'civil' });
  assert.equal(calc.data.due_date, '2027-01-08');
});
