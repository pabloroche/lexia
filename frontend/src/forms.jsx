import React, { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { get, post, put, uploadDocument } from './api.js';
import { AREAS, Field, Modal, fmtDate } from './ui.jsx';

function useClientsCases() {
  const [clients, setClients] = useState([]);
  const [cases, setCases] = useState([]);
  useEffect(() => {
    get('/clients').then((d) => setClients(d.items)).catch(() => {});
    get('/cases').then((d) => setCases(d.items)).catch(() => {});
  }, []);
  return { clients, cases };
}

export function ClientForm({ initial, onClose, onSaved, toast }) {
  const [form, setForm] = useState(initial || { name: '', type: 'persona', nif: '', email: '', phone: '', address: '', city: 'Sevilla', notes: '', status: 'activo', tags: '' });
  const [conflict, setConflict] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function checkConflict() {
    if (!form.name.trim()) return;
    try {
      const r = await post('/conflict-check', { name: form.name });
      setConflict(r.matches);
    } catch (e) { toast(e.message); }
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = initial?.id ? await put(`/clients/${initial.id}`, form) : await post('/clients', form);
      toast(initial?.id ? 'Cliente actualizado' : 'Cliente creado');
      onSaved(r.item);
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  }

  return (
    <Modal title={initial?.id ? 'Editar cliente' : 'Nuevo cliente'} onClose={onClose} wide>
      <form onSubmit={submit} className="form-grid">
        <Field label="Nombre completo / razón social *" span>
          <input required value={form.name} onChange={set('name')} placeholder="Ej.: Elena Prieto García" autoFocus />
        </Field>
        <Field label="Tipo">
          <select value={form.type} onChange={set('type')}>
            <option value="persona">Persona</option>
            <option value="empresa">Empresa</option>
          </select>
        </Field>
        <Field label="Estado">
          <select value={form.status} onChange={set('status')}>
            <option value="activo">Activo</option>
            <option value="potencial">Potencial</option>
            <option value="archivado">Archivado</option>
          </select>
        </Field>
        <Field label="DNI / CIF"><input value={form.nif || ''} onChange={set('nif')} placeholder="00000000X" /></Field>
        <Field label="Teléfono"><input value={form.phone || ''} onChange={set('phone')} placeholder="600 000 000" /></Field>
        <Field label="Correo" span><input type="email" value={form.email || ''} onChange={set('email')} placeholder="cliente@correo.es" /></Field>
        <Field label="Dirección"><input value={form.address || ''} onChange={set('address')} /></Field>
        <Field label="Ciudad"><input value={form.city || ''} onChange={set('city')} /></Field>
        <Field label="Notas" span><textarea rows={3} value={form.notes || ''} onChange={set('notes')} placeholder="Contexto, preferencias de contacto, RGPD…" /></Field>

        {!initial?.id && (
          <div className="conflict-box field-span">
            <div>
              <strong>Conflicto de intereses</strong>
              <p>Comprueba si esta persona ya es cliente, parte contraria o contacto antes de aceptar el asunto.</p>
            </div>
            <button type="button" className="btn btn-ghost" onClick={checkConflict} disabled={!form.name.trim()}>Comprobar</button>
            {conflict && (conflict.length === 0 ? (
              <p className="conflict-ok"><ShieldCheck size={16} /> Sin coincidencias. Puedes aceptar el asunto.</p>
            ) : (
              <div className="conflict-warn">
                <p><ShieldAlert size={16} /> Posible conflicto:</p>
                <ul>{conflict.map((m, i) => <li key={i}><strong>{m.name}</strong> — {m.type}{m.detail ? `: ${m.detail}` : ''}</li>)}</ul>
              </div>
            ))}
          </div>
        )}

        <div className="form-actions field-span">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar cliente'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function CaseForm({ initial, clientId, onClose, onSaved, toast }) {
  const { clients } = useClientsCases();
  const [form, setForm] = useState(initial || {
    client_id: clientId || '', title: '', area: 'Civil', status: 'abierto', priority: 'media',
    court: '', autos: '', opponent: '', opponent_lawyer: '', responsible: 'Pablo Roche',
    description: '', amount: '', probability: 60,
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  useEffect(() => {
    if (!form.client_id && clients.length) setForm((f) => ({ ...f, client_id: clients[0].id }));
  }, [clients]); // eslint-disable-line

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...form, amount: form.amount === '' ? null : Number(form.amount), probability: Number(form.probability) };
      const r = initial?.id ? await put(`/cases/${initial.id}`, body) : await post('/cases', body);
      toast(initial?.id ? 'Expediente actualizado' : `Expediente ${r.item.code || ''} creado`);
      onSaved(r.item);
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  }

  return (
    <Modal title={initial?.id ? 'Editar expediente' : 'Nuevo expediente'} onClose={onClose} wide>
      <form onSubmit={submit} className="form-grid">
        <Field label="Cliente *">
          <select required value={form.client_id} onChange={set('client_id')}>
            <option value="">Selecciona…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Materia">
          <select value={form.area} onChange={set('area')}>{AREAS.map((a) => <option key={a}>{a}</option>)}</select>
        </Field>
        <Field label="Asunto *" span><input required value={form.title} onChange={set('title')} placeholder="Ej.: Despido improcedente — reclamación" autoFocus /></Field>
        <Field label="Estado">
          <select value={form.status} onChange={set('status')}>
            <option value="abierto">Abierto</option><option value="en_tramite">En trámite</option>
            <option value="esperando">Esperando</option><option value="cerrado">Cerrado</option>
          </select>
        </Field>
        <Field label="Prioridad">
          <select value={form.priority} onChange={set('priority')}>
            <option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option>
          </select>
        </Field>
        <Field label="Órgano judicial"><input value={form.court || ''} onChange={set('court')} placeholder="Juzgado de lo Social nº 3 de Sevilla" /></Field>
        <Field label="Nº autos"><input value={form.autos || ''} onChange={set('autos')} placeholder="123/2026" /></Field>
        <Field label="Parte contraria"><input value={form.opponent || ''} onChange={set('opponent')} /></Field>
        <Field label="Letrado contrario"><input value={form.opponent_lawyer || ''} onChange={set('opponent_lawyer')} /></Field>
        <Field label="Responsable"><input value={form.responsible || ''} onChange={set('responsible')} /></Field>
        <Field label="Cuantía (€)"><input type="number" min="0" step="any" value={form.amount ?? ''} onChange={set('amount')} /></Field>
        <Field label="Probabilidad de éxito (%)"><input type="number" min="0" max="100" value={form.probability ?? ''} onChange={set('probability')} /></Field>
        <Field label="Resumen / estrategia" span><textarea rows={3} value={form.description || ''} onChange={set('description')} placeholder="Hechos, estrategia y siguiente paso. Esto es la memoria que lee la IA." /></Field>
        <div className="form-actions field-span">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar expediente'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function DeadlineForm({ caseId, onClose, onSaved, toast }) {
  const { cases } = useClientsCases();
  const [form, setForm] = useState({ case_id: caseId || '', title: '', due_date: '', type: 'procesal', notes: '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  useEffect(() => { if (!form.case_id && cases.length) setForm((f) => ({ ...f, case_id: cases[0].id })); }, [cases]); // eslint-disable-line
  async function submit(e) {
    e.preventDefault();
    try {
      const r = await post('/deadlines', form);
      toast('Plazo guardado en la agenda');
      onSaved(r.item);
    } catch (err) { toast(err.message); }
  }
  return (
    <Modal title="Nuevo plazo / cita" onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <Field label="Expediente" span>
          <select value={form.case_id} onChange={set('case_id')}>
            {cases.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
          </select>
        </Field>
        <Field label="Qué vence *" span><input required value={form.title} onChange={set('title')} placeholder="Ej.: Presentar demanda / Audiencia previa" autoFocus /></Field>
        <Field label="Fecha *"><input required type="date" value={form.due_date} onChange={set('due_date')} /></Field>
        <Field label="Tipo">
          <select value={form.type} onChange={set('type')}>
            <option value="procesal">Plazo procesal</option><option value="vista">Vista</option>
            <option value="reunion">Reunión</option><option value="vencimiento">Vencimiento</option>
          </select>
        </Field>
        <Field label="Notas" span><textarea rows={2} value={form.notes} onChange={set('notes')} /></Field>
        <div className="form-actions field-span">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary">Guardar plazo</button>
        </div>
      </form>
    </Modal>
  );
}

export function TaskForm({ caseId, clientId, onClose, onSaved, toast }) {
  const { cases } = useClientsCases();
  const [form, setForm] = useState({ case_id: caseId || '', client_id: clientId || '', title: '', due_date: '', priority: 'media', assignee: 'Pablo Roche' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    try {
      const r = await post('/tasks', { ...form, case_id: form.case_id || null });
      toast('Tarea creada');
      onSaved(r.item);
    } catch (err) { toast(err.message); }
  }
  return (
    <Modal title="Nueva tarea" onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <Field label="Tarea *" span><input required value={form.title} onChange={set('title')} placeholder="Ej.: Pedir las tres últimas nóminas" autoFocus /></Field>
        <Field label="Expediente" span>
          <select value={form.case_id} onChange={set('case_id')}>
            <option value="">Sin expediente</option>
            {cases.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
          </select>
        </Field>
        <Field label="Fecha"><input type="date" value={form.due_date} onChange={set('due_date')} /></Field>
        <Field label="Prioridad">
          <select value={form.priority} onChange={set('priority')}>
            <option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option>
          </select>
        </Field>
        <Field label="Responsable" span><input value={form.assignee} onChange={set('assignee')} /></Field>
        <div className="form-actions field-span">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary">Crear tarea</button>
        </div>
      </form>
    </Modal>
  );
}

export function InvoiceForm({ clientId, caseId, onClose, onSaved, toast }) {
  const { clients, cases } = useClientsCases();
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ client_id: clientId || '', case_id: caseId || '', concept: '', base: '', vat_rate: 21, irpf_rate: 15, status: 'emitida', issued_at: today, due_at: '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  useEffect(() => { if (!form.client_id && clients.length) setForm((f) => ({ ...f, client_id: clients[0].id })); }, [clients]); // eslint-disable-line
  const total = (Number(form.base) || 0) * (1 + Number(form.vat_rate) / 100 - Number(form.irpf_rate) / 100);
  async function submit(e) {
    e.preventDefault();
    try {
      const r = await post('/invoices', { ...form, base: Number(form.base), vat_rate: Number(form.vat_rate), irpf_rate: Number(form.irpf_rate), case_id: form.case_id || null, due_at: form.due_at || null });
      toast(`Factura ${r.item.number || ''} creada`);
      onSaved(r.item);
    } catch (err) { toast(err.message); }
  }
  return (
    <Modal title="Nueva factura" onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <Field label="Cliente" span>
          <select value={form.client_id} onChange={set('client_id')}>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Expediente" span>
          <select value={form.case_id} onChange={set('case_id')}>
            <option value="">Sin expediente</option>
            {cases.filter((c) => !form.client_id || c.client_id === form.client_id).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
          </select>
        </Field>
        <Field label="Concepto *" span><input required value={form.concept} onChange={set('concept')} placeholder="Ej.: Honorarios — demanda y audiencia previa" autoFocus /></Field>
        <Field label="Base (€) *"><input required type="number" min="0" step="any" value={form.base} onChange={set('base')} /></Field>
        <Field label="Estado">
          <select value={form.status} onChange={set('status')}>
            <option value="borrador">Borrador</option><option value="emitida">Emitida</option><option value="cobrada">Cobrada</option>
          </select>
        </Field>
        <Field label="IVA (%)"><input type="number" value={form.vat_rate} onChange={set('vat_rate')} /></Field>
        <Field label="IRPF (%)"><input type="number" value={form.irpf_rate} onChange={set('irpf_rate')} /></Field>
        <Field label="Emisión"><input type="date" value={form.issued_at} onChange={set('issued_at')} /></Field>
        <Field label="Vencimiento"><input type="date" value={form.due_at} onChange={set('due_at')} /></Field>
        <p className="invoice-total field-span">Total a cobrar: <strong>{total.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })}</strong></p>
        <div className="form-actions field-span">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary">Crear factura</button>
        </div>
      </form>
    </Modal>
  );
}

export function UploadForm({ clientId, caseId, onClose, onSaved, toast }) {
  const { clients, cases } = useClientsCases();
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({ client_id: clientId || '', case_id: caseId || '', category: 'General', visible_client: false });
  const [analysis, setAnalysis] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    if (!file) { toast('Elige un fichero'); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (form.client_id) fd.append('client_id', form.client_id);
      if (form.case_id) fd.append('case_id', form.case_id);
      fd.append('category', form.category);
      fd.append('visible_client', form.visible_client ? '1' : '0');
      const r = await uploadDocument(fd);
      setAnalysis({ ...r.analysis, item: r.item });
      onSaved(r.item, true);
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  }

  async function createSuggestedDeadline() {
    const s = analysis?.suggestedDeadline;
    if (!s || !form.case_id) return;
    try {
      await post('/deadlines', { case_id: form.case_id, title: s.title, due_date: s.due_date, type: 'procesal', notes: 'Detectado por la IA al leer el documento' });
      toast('Plazo creado en la agenda');
      onClose();
    } catch (err) { toast(err.message); }
  }

  if (analysis) {
    return (
      <Modal title="Documento leído por la IA" onClose={onClose}>
        <div className="analysis">
          <p className="analysis-head"><Sparkles size={18} /> {analysis.item?.name}</p>
          {analysis.summary && <p>{analysis.summary}</p>}
          {analysis.dates?.length > 0 && <p><strong>Fechas detectadas:</strong> {analysis.dates.map((d) => fmtDate(d)).join(' · ')}</p>}
          {analysis.amounts?.length > 0 && <p><strong>Importes:</strong> {analysis.amounts.join(' · ')}</p>}
          {analysis.suggestedDeadline && (
            <div className="suggested">
              <p><strong>Posible plazo:</strong> {analysis.suggestedDeadline.title} — {fmtDate(analysis.suggestedDeadline.due_date)}</p>
              {form.case_id
                ? <button className="btn btn-primary" onClick={createSuggestedDeadline}>Crear este plazo en la agenda</button>
                : <p className="muted">Vincula el documento a un expediente para crear el plazo automáticamente.</p>}
            </div>
          )}
          <div className="form-actions">
            <button className="btn btn-primary" onClick={onClose}>Hecho</button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Subir documento" onClose={onClose}>
      <form onSubmit={submit} className="form-grid">
        <Field label="Fichero *" span>
          <input required type="file" onChange={(e) => setFile(e.target.files[0])} />
        </Field>
        <Field label="Cliente">
          <select value={form.client_id} onChange={set('client_id')}>
            <option value="">Sin cliente</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Expediente">
          <select value={form.case_id} onChange={set('case_id')}>
            <option value="">Sin expediente</option>
            {cases.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
          </select>
        </Field>
        <Field label="Categoría">
          <select value={form.category} onChange={set('category')}>
            {['General', 'Demanda', 'Notificación', 'Contrato', 'Prueba', 'Escrito', 'Factura', 'Identificación'].map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <label className="check-field">
          <input type="checkbox" checked={form.visible_client} onChange={(e) => setForm({ ...form, visible_client: e.target.checked })} />
          Visible en el portal del cliente
        </label>
        <p className="muted field-span">Al subirlo, la IA lo lee y te propone resumen, fechas e importes. Solo datos ficticios en esta demo.</p>
        <div className="form-actions field-span">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Subiendo y leyendo…' : 'Subir documento'}</button>
        </div>
      </form>
    </Modal>
  );
}
