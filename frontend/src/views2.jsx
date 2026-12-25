import React, { useEffect, useState } from 'react';
import {
  Briefcase, CalendarClock, CheckCircle2, Circle, Download, Eye, EyeOff, FileText, LayoutGrid,
  List, Plus, Receipt, Search, Sparkles, Trash2, Upload,
} from 'lucide-react';
import { aiHeaders, del, download, get, post, put } from './api.js';
import { getAnonymize } from './api.js';
import {
  AREAS, Avatar, Badge, CASE_STATUS, Empty, Field, INVOICE_STATUS, Loading, MiniMarkdown, Modal, Select,
  PRIORITY, dueLabel, dueTone, fmtDate, fmtDateTime, fmtEUR, fmtEUR2,
} from './ui.jsx';
import { CaseForm, DeadlineForm, InvoiceForm, TaskForm, UploadForm } from './forms.jsx';

export function Cases({ go, toast }) {
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [view, setView] = useState('list');
  const [form, setForm] = useState(null);
  const load = () => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    get(`/cases?${params}`).then((d) => setItems(d.items)).catch((e) => toast(e.message));
  };
  useEffect(() => { load(); }, [q]); // eslint-disable-line
  const filtered = (items || []).filter((c) => !area || c.area === area);

  async function move(caseId, status) {
    try {
      await put(`/cases/${caseId}`, { status });
      setItems((prev) => prev.map((c) => (c.id === caseId ? { ...c, status } : c)));
      toast('Expediente movido');
    } catch (e) { toast(e.message); }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div><h2>Expedientes</h2><p className="muted">Cada asunto con su ficha, su bitácora y su memoria para la IA.</p></div>
        <button className="btn btn-primary" onClick={() => setForm('new')}><Plus size={16} /> Nuevo expediente</button>
      </header>
      <div className="toolbar">
        <label className="search-box"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por código, asunto, cliente, contrario…" /></label>
        <Select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Materia">
          <option value="">Todas las materias</option>
          {AREAS.map((a) => <option key={a}>{a}</option>)}
        </Select>
        <div className="segmented">
          <button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}><List size={15} /> Lista</button>
          <button className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}><LayoutGrid size={15} /> Tablero</button>
        </div>
      </div>

      {!items ? <Loading /> : filtered.length === 0 ? (
        <Empty icon={<Briefcase size={28} />} title="Sin expedientes con ese criterio" />
      ) : view === 'list' ? (
        <section className="card table-card">
          <table className="table">
            <thead><tr><th>Código</th><th>Asunto</th><th>Cliente</th><th>Materia</th><th>Estado</th><th>Prioridad</th><th>Cuantía</th></tr></thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} onClick={() => go('case', c.id)} className="clickable">
                  <td><span className="case-code">{c.code}</span></td>
                  <td><strong>{c.title}</strong><span className="cell-sub">{c.court || ''}</span></td>
                  <td>{c.client_name}</td>
                  <td>{c.area}</td>
                  <td><Badge map={CASE_STATUS} value={c.status} /></td>
                  <td><Badge map={PRIORITY} value={c.priority} /></td>
                  <td>{c.amount ? fmtEUR(c.amount) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <div className="kanban">
          {Object.entries(CASE_STATUS).map(([status, meta]) => (
            <section
              key={status}
              className="kanban-col"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => move(e.dataTransfer.getData('text/plain'), status)}
            >
              <h3>{meta.label} <span>{filtered.filter((c) => c.status === status).length}</span></h3>
              {filtered.filter((c) => c.status === status).map((c) => (
                <article
                  key={c.id}
                  className="kanban-card"
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', c.id)}
                  onClick={() => go('case', c.id)}
                >
                  <span className="case-code">{c.code}</span>
                  <strong>{c.title}</strong>
                  <span className="muted small">{c.client_name} · {c.area}</span>
                  <Badge map={PRIORITY} value={c.priority} />
                </article>
              ))}
            </section>
          ))}
        </div>
      )}
      {form && (
        <CaseForm onClose={() => setForm(null)} onSaved={(item) => { setForm(null); go('case', item.id); }} toast={toast} />
      )}
    </div>
  );
}

const EVENT_TYPES = { nota: 'Nota', llamada: 'Llamada', correo: 'Correo', notificacion: 'Notificación', escrito: 'Escrito', vista: 'Vista', reunion: 'Reunión' };

export function CaseDetail({ id, go, toast }) {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('summary');
  const [modal, setModal] = useState(null);
  const [note, setNote] = useState({ type: 'nota', title: '', body: '', visible_client: false });
  const [draft, setDraft] = useState(null);
  const [aiBusy, setAiBusy] = useState('');
  const [hours, setHours] = useState({ description: '', minutes: 30, rate: 90 });
  const load = () => get(`/cases/${id}/full`).then(setData).catch((e) => toast(e.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line
  if (!data) return <Loading />;
  const c = data.case;

  async function changeStatus(status) {
    try { await put(`/cases/${id}`, { status }); toast('Estado actualizado'); load(); } catch (e) { toast(e.message); }
  }
  async function addNote(e) {
    e.preventDefault();
    try {
      await post('/events', { ...note, case_id: id, client_id: c.client_id, visible_client: note.visible_client ? 1 : 0 });
      setNote({ type: 'nota', title: '', body: '', visible_client: false });
      toast(note.visible_client ? 'Novedad publicada en el portal del cliente' : 'Nota guardada en la bitácora');
      load();
    } catch (err) { toast(err.message); }
  }
  async function toggleDeadline(d) {
    try { await put(`/deadlines/${d.id}`, { status: d.status === 'hecho' ? 'pendiente' : 'hecho' }); load(); } catch (e) { toast(e.message); }
  }
  async function toggleTask(t) {
    try { await put(`/tasks/${t.id}`, { status: t.status === 'hecha' ? 'pendiente' : 'hecha' }); load(); } catch (e) { toast(e.message); }
  }
  async function makeDraft(kind) {
    setAiBusy(kind);
    try {
      const r = await post('/ai/draft', { kind, case_id: id }, aiHeaders());
      setDraft(r);
    } catch (e) { toast(e.message); } finally { setAiBusy(''); }
  }
  async function saveDraft() {
    try {
      await post('/ai/save-draft', { case_id: id, title: draft.title, body: draft.body });
      toast('Borrador guardado en documentos del expediente');
      setDraft(null);
      load();
    } catch (e) { toast(e.message); }
  }
  async function addHours(e) {
    e.preventDefault();
    try {
      await post('/time-entries', { case_id: id, description: hours.description, minutes: Number(hours.minutes), rate: Number(hours.rate), billable: 1 });
      setHours({ description: '', minutes: 30, rate: 90 });
      toast('Tiempo registrado');
      load();
    } catch (err) { toast(err.message); }
  }
  async function remove() {
    if (!window.confirm(`¿Eliminar el expediente ${c.code}?`)) return;
    try { await del(`/cases/${id}`); toast('Expediente eliminado'); go('cases'); } catch (e) { toast(e.message); }
  }

  const unbilled = (data.timeEntries || []).filter((t) => t.billable).reduce((s, t) => s + Number(t.amount || 0), 0);
  const invoiced = (data.invoices || []).reduce((s, i) => s + Number(i.total || 0), 0);

  return (
    <div className="page">
      <button className="link-btn back" onClick={() => go('cases')}>← Expedientes</button>
      <header className="detail-head card">
        <div className="detail-title">
          <p className="eyebrow">{c.code} · {c.area}</p>
          <h2>{c.title}</h2>
          <p className="muted">
            <button className="link-btn" onClick={() => go('client', c.client_id)}>{c.client_name}</button>
            {c.court ? ` · ${c.court}` : ''}{c.autos ? ` · ${c.autos}` : ''}
          </p>
        </div>
        <Select value={c.status} onChange={(e) => changeStatus(e.target.value)} aria-label="Estado del expediente" className="status-select">
          {Object.entries(CASE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        <div className="detail-actions">
          <button className="btn btn-gold" onClick={() => go('ai', null, { caseId: id, question: `Resume el expediente ${c.code} y dime qué falta` })}>
            <Sparkles size={15} /> Preguntar a la IA
          </button>
          <button className="btn btn-ghost" onClick={() => setModal('edit')}>Editar</button>
          <button className="btn btn-ghost danger" onClick={remove}>Eliminar</button>
        </div>
      </header>

      <nav className="tabs">
        {[['summary', 'Resumen y bitácora'], ['docs', `Documentos (${data.documents.length})`],
          ['deadlines', 'Plazos y tareas'], ['money', 'Economía'], ['ai', 'IA y escritos']].map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </nav>

      {tab === 'summary' && (
        <div className="two-col">
          <section className="card">
            <div className="card-head"><h3>Bitácora</h3></div>
            <form onSubmit={addNote} className="note-form">
              <div className="note-row">
                <Select value={note.type} onChange={(e) => setNote({ ...note, type: e.target.value })} aria-label="Tipo de actuación">
                  {Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
                <input required value={note.title} onChange={(e) => setNote({ ...note, title: e.target.value })} placeholder="Ej.: Llamada con la clienta — confirma la vista" />
              </div>
              <textarea rows={2} value={note.body} onChange={(e) => setNote({ ...note, body: e.target.value })} placeholder="Detalle (opcional). Lo interno nunca sale del despacho." />
              <div className="note-row between">
                <label className="check-field">
                  <input type="checkbox" checked={note.visible_client} onChange={(e) => setNote({ ...note, visible_client: e.target.checked })} />
                  Visible en el portal del cliente
                </label>
                <button className="btn btn-primary btn-sm">Anotar</button>
              </div>
            </form>
            <ul className="timeline">
              {data.events.map((e) => (
                <li key={e.id}>
                  <span className="timeline-dot" />
                  <div>
                    <strong>{e.title}</strong>
                    {e.body && <p>{e.body}</p>}
                    <span className="muted small">
                      {EVENT_TYPES[e.type] || e.type} · {fmtDateTime(e.created_at)}{e.author ? ` · ${e.author}` : ''}
                      {e.visible_client ? ' · visible al cliente' : ' · interno'}
                    </span>
                  </div>
                </li>
              ))}
              {data.events.length === 0 && <p className="muted">Sin actuaciones todavía.</p>}
            </ul>
          </section>

          <div className="stack">
            <section className="card">
              <div className="card-head"><h3>Datos del procedimiento</h3></div>
              <dl className="dl">
                <div><dt>Cliente</dt><dd>{c.client_name}</dd></div>
                <div><dt>Parte contraria</dt><dd>{c.opponent || '—'}</dd></div>
                <div><dt>Letrado contrario</dt><dd>{c.opponent_lawyer || '—'}</dd></div>
                <div><dt>Órgano</dt><dd>{c.court || '—'}</dd></div>
                <div><dt>Autos / NIG</dt><dd>{c.autos || '—'}{c.nig ? ` · ${c.nig}` : ''}</dd></div>
                <div><dt>Responsable</dt><dd>{c.responsible || '—'}</dd></div>
                <div><dt>Cuantía</dt><dd>{c.amount ? fmtEUR(c.amount) : '—'}</dd></div>
                <div><dt>Apertura</dt><dd>{fmtDate(c.opened_at || c.created_at)}</dd></div>
              </dl>
              {c.probability != null && (
                <div className="prob">
                  <span>Probabilidad estimada de éxito</span>
                  <div className="prob-bar"><span style={{ width: `${c.probability}%` }} /></div>
                  <strong>{c.probability}%</strong>
                </div>
              )}
            </section>
            {c.description && (
              <section className="card">
                <div className="card-head"><h3>Memoria del asunto</h3><span className="chip"><Sparkles size={12} /> la lee la IA</span></div>
                <p>{c.description}</p>
              </section>
            )}
            <section className="card">
              <div className="card-head"><h3>Próximo plazo</h3>
                <button className="btn btn-ghost btn-sm" onClick={() => setModal('deadline')}><Plus size={14} /> Plazo</button></div>
              {data.deadlines.filter((d) => d.status !== 'hecho').slice(0, 3).map((d) => (
                <p key={d.id} className="next-deadline">
                  <CalendarClock size={16} /> <strong>{d.title}</strong>
                  <span className={`due-chip tone-${dueTone(d.due_date)}`}>{fmtDate(d.due_date)} · {dueLabel(d.due_date)}</span>
                </p>
              ))}
              {data.deadlines.filter((d) => d.status !== 'hecho').length === 0 && <p className="muted">Sin plazos pendientes.</p>}
            </section>
          </div>
        </div>
      )}

      {tab === 'docs' && (
        <section className="card">
          <div className="card-head"><h3>Documentos del expediente</h3>
            <button className="btn btn-primary btn-sm" onClick={() => setModal('upload')}><Upload size={14} /> Subir</button></div>
          {data.documents.length === 0 && <Empty icon={<FileText size={26} />} title="Sin documentos" text="Sube la demanda, la notificación o las pruebas: quedan en su sitio y la IA los lee." />}
          <ul className="doc-list">
            {data.documents.map((d) => (
              <li key={d.id}>
                <FileText size={20} className="doc-icon" />
                <div className="row-main">
                  <strong>{d.name}</strong>
                  <em>{d.category} · {fmtDate(d.created_at)}{d.visible_client ? ' · visible en portal' : ''}</em>
                  {d.summary && <p className="doc-summary">{d.summary}</p>}
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => download(`/documents/${d.id}/download`, d.name).catch((e) => toast(e.message))}>
                  <Download size={14} /> Abrir
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'deadlines' && (
        <div className="two-col">
          <section className="card">
            <div className="card-head"><h3>Plazos</h3>
              <div className="head-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => go('calculator')}>Calculadora procesal</button>
                <button className="btn btn-primary btn-sm" onClick={() => setModal('deadline')}><Plus size={14} /> Plazo</button>
              </div>
            </div>
            <ul className="check-list">
              {data.deadlines.map((d) => (
                <li key={d.id} className={d.status === 'hecho' ? 'done' : ''}>
                  <button className="check-btn" onClick={() => toggleDeadline(d)} aria-label="Marcar plazo">
                    {d.status === 'hecho' ? <CheckCircle2 size={19} /> : <Circle size={19} />}
                  </button>
                  <span className="row-main"><strong>{d.title}</strong><em>{d.notes || d.type}</em></span>
                  <span className={`due-chip tone-${dueTone(d.due_date, d.status === 'hecho')}`}>{fmtDate(d.due_date)} · {dueLabel(d.due_date)}</span>
                </li>
              ))}
              {data.deadlines.length === 0 && <p className="muted">Sin plazos.</p>}
            </ul>
          </section>
          <section className="card">
            <div className="card-head"><h3>Tareas</h3>
              <button className="btn btn-primary btn-sm" onClick={() => setModal('task')}><Plus size={14} /> Tarea</button></div>
            <ul className="check-list">
              {data.tasks.map((t) => (
                <li key={t.id} className={t.status === 'hecha' ? 'done' : ''}>
                  <button className="check-btn" onClick={() => toggleTask(t)} aria-label="Marcar tarea">
                    {t.status === 'hecha' ? <CheckCircle2 size={19} /> : <Circle size={19} />}
                  </button>
                  <span className="row-main"><strong>{t.title}</strong><em>{t.assignee || ''}</em></span>
                  <Badge map={PRIORITY} value={t.priority} />
                  {t.due_date && <span className={`due-chip tone-${dueTone(t.due_date, t.status === 'hecha')}`}>{dueLabel(t.due_date)}</span>}
                </li>
              ))}
              {data.tasks.length === 0 && <p className="muted">Sin tareas.</p>}
            </ul>
          </section>
        </div>
      )}

      {tab === 'money' && (
        <div className="two-col">
          <section className="card">
            <div className="card-head"><h3>Horas y suplidos</h3><span className="muted small">Sin facturar: {fmtEUR2(unbilled)}</span></div>
            <form onSubmit={addHours} className="hours-form">
              <input required value={hours.description} onChange={(e) => setHours({ ...hours, description: e.target.value })} placeholder="Ej.: Preparación audiencia previa" />
              <input type="number" min="5" step="5" value={hours.minutes} onChange={(e) => setHours({ ...hours, minutes: e.target.value })} aria-label="Minutos" />
              <span className="muted small">min a</span>
              <input type="number" min="0" value={hours.rate} onChange={(e) => setHours({ ...hours, rate: e.target.value })} aria-label="Tarifa €/h" />
              <span className="muted small">€/h</span>
              <button className="btn btn-primary btn-sm">Apuntar</button>
            </form>
            <ul className="row-list">
              {(data.timeEntries || []).map((t) => (
                <li key={t.id}>
                  <span className="row-main"><strong>{t.description}</strong><em>{t.minutes} min · {fmtDate(t.created_at)}</em></span>
                  <strong>{fmtEUR2(t.amount)}</strong>
                </li>
              ))}
              {(data.timeEntries || []).length === 0 && <p className="muted">Sin tiempo registrado.</p>}
            </ul>
          </section>
          <section className="card">
            <div className="card-head"><h3>Facturas</h3>
              <button className="btn btn-primary btn-sm" onClick={() => setModal('invoice')}><Plus size={14} /> Factura</button></div>
            <p className="muted small">Facturado en este asunto: <strong>{fmtEUR(invoiced)}</strong></p>
            <ul className="row-list">
              {data.invoices.map((inv) => (
                <li key={inv.id}>
                  <span className="case-code">{inv.number}</span>
                  <span className="row-main"><strong>{inv.concept}</strong><em>{fmtDate(inv.issued_at)}</em></span>
                  <strong>{fmtEUR(inv.total)}</strong>
                  <Badge map={INVOICE_STATUS} value={inv.status} />
                </li>
              ))}
              {data.invoices.length === 0 && <p className="muted">Sin facturas todavía.</p>}
            </ul>
          </section>
        </div>
      )}

      {tab === 'ai' && (
        <section className="card">
          <div className="card-head"><h3><Sparkles size={17} /> IA sobre este expediente</h3>
            <span className="chip">{getAnonymize() ? 'Anonimización activada' : 'Sin anonimizar'}</span></div>
          <p className="muted">La IA trabaja con la ficha, la bitácora y los documentos de este asunto. Nada se envía sin que tú lo revises.</p>
          <div className="draft-grid">
            {[
              ['resumen_expediente', 'Resumen del asunto', 'En qué punto está, qué falta y cuál es el siguiente paso.'],
              ['correo_cliente', 'Correo al cliente', 'Actualización clara con la próxima fecha, lista para revisar.'],
              ['hoja_encargo', 'Hoja de encargo', 'Partes, objeto y honorarios rellenados con los datos de la ficha.'],
              ['escrito_tramite', 'Escrito de trámite', 'Encabezamiento con órgano, autos y partes, listo para completar.'],
            ].map(([kind, title, text]) => (
              <button key={kind} className="draft-card" onClick={() => makeDraft(kind)} disabled={!!aiBusy}>
                <strong>{aiBusy === kind ? 'Redactando…' : title}</strong>
                <span>{text}</span>
              </button>
            ))}
          </div>
          <button className="btn btn-ghost" onClick={() => go('ai', null, { caseId: id })}>
            Abrir el asistente con este expediente <Sparkles size={14} />
          </button>
        </section>
      )}

      {draft && (
        <Modal title={draft.title} onClose={() => setDraft(null)} wide>
          <textarea className="draft-text" rows={16} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
          <div className="form-actions">
            <button className="btn btn-ghost" onClick={() => { navigator.clipboard?.writeText(draft.body); toast('Copiado al portapapeles'); }}>Copiar</button>
            <button className="btn btn-primary" onClick={saveDraft}>Guardar en el expediente</button>
          </div>
        </Modal>
      )}
      {modal === 'edit' && <CaseForm initial={c} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} toast={toast} />}
      {modal === 'deadline' && <DeadlineForm caseId={id} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} toast={toast} />}
      {modal === 'task' && <TaskForm caseId={id} clientId={c.client_id} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} toast={toast} />}
      {modal === 'invoice' && <InvoiceForm clientId={c.client_id} caseId={id} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} toast={toast} />}
      {modal === 'upload' && <UploadForm clientId={c.client_id} caseId={id} onClose={() => { setModal(null); load(); }} onSaved={() => load()} toast={toast} />}
    </div>
  );
}

export function Documents({ go, toast }) {
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [upload, setUpload] = useState(false);
  const load = () => get(`/documents${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((d) => setItems(d.items)).catch((e) => toast(e.message));
  useEffect(() => { load(); }, [q]); // eslint-disable-line

  async function toggleVisible(d) {
    try { await put(`/documents/${d.id}`, { visible_client: d.visible_client ? 0 : 1 }); load(); } catch (e) { toast(e.message); }
  }
  async function remove(d) {
    if (!window.confirm(`¿Eliminar «${d.name}»?`)) return;
    try { await del(`/documents/${d.id}`); toast('Documento eliminado'); load(); } catch (e) { toast(e.message); }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div><h2>Documentos</h2><p className="muted">Todo en su cliente y su expediente. La IA los lee al subirlos.</p></div>
        <button className="btn btn-primary" onClick={() => setUpload(true)}><Upload size={16} /> Subir documento</button>
      </header>
      <div className="toolbar">
        <label className="search-box"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, categoría, cliente o código…" /></label>
      </div>
      {!items ? <Loading /> : items.length === 0 ? (
        <Empty icon={<FileText size={28} />} title="Sin documentos con ese criterio" />
      ) : (
        <section className="card">
          <ul className="doc-list">
            {items.map((d) => (
              <li key={d.id}>
                <FileText size={20} className="doc-icon" />
                <div className="row-main">
                  <strong>{d.name}</strong>
                  <em>
                    {d.category} · {fmtDate(d.created_at)}
                    {d.client_name ? ` · ${d.client_name}` : ''}
                    {d.case_code ? ` · ${d.case_code}` : ''}
                    {d.size ? ` · ${Math.max(1, Math.round(d.size / 1024))} KB` : ''}
                  </em>
                  {d.summary && <p className="doc-summary">{d.summary}</p>}
                </div>
                <button className="icon-btn" title={d.visible_client ? 'Visible en el portal' : 'Solo despacho'} onClick={() => toggleVisible(d)}>
                  {d.visible_client ? <Eye size={17} /> : <EyeOff size={17} />}
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => download(`/documents/${d.id}/download`, d.name).catch((e) => toast(e.message))}>
                  <Download size={14} /> Abrir
                </button>
                <button className="icon-btn danger" title="Eliminar" onClick={() => remove(d)}><Trash2 size={16} /></button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {upload && <UploadForm onClose={() => { setUpload(false); load(); }} onSaved={() => load()} toast={toast} />}
    </div>
  );
}
