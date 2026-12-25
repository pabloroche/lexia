import React, { useEffect, useState } from 'react';
import {
  ArrowRight, Briefcase, CalendarClock, CheckCircle2, Eye, FileText, Mail, MessageCircle,
  Phone, Plus, Receipt, Search, Sparkles, Upload, Users,
} from 'lucide-react';
import { del, download, get } from './api.js';
import {
  Avatar, Badge, CASE_STATUS, CLIENT_STATUS, Empty, INVOICE_STATUS, Loading, Select,
  dueLabel, dueTone, fmtDate, fmtDateTime, fmtEUR,
} from './ui.jsx';
import { CaseForm, ClientForm, UploadForm } from './forms.jsx';

export function Dashboard({ go, user, toast }) {
  const [data, setData] = useState(null);
  const [question, setQuestion] = useState('');
  useEffect(() => { get('/dashboard').then(setData).catch((e) => toast(e.message)); }, []); // eslint-disable-line
  if (!data) return <Loading />;
  const { stats } = data;
  const maxMonth = Math.max(...(data.invoicesByMonth || []).map((m) => m.total), 1);
  const hour = new Date().getHours();
  const greeting = hour < 7 ? 'Buenas noches' : hour < 14 ? 'Buenos días' : hour < 21 ? 'Buenas tardes' : 'Buenas noches';
  const firstName = (user?.name || '').split(' ')[0];

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">{new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h2>{greeting}{firstName ? `, ${firstName}` : ''}.</h2>
          <p className="muted">
            {stats.deadlinesWeek > 0
              ? `Tienes ${stats.deadlinesWeek} plazo${stats.deadlinesWeek === 1 ? '' : 's'} esta semana y ${stats.tasksOpen} tareas abiertas.`
              : 'Semana despejada: sin plazos urgentes.'}
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => go('cases')}><Plus size={16} /> Nuevo expediente</button>
      </header>

      <form
        className="ai-hero"
        onSubmit={(e) => { e.preventDefault(); go('ai', null, { question: question || '¿Qué plazos tengo esta semana?' }); }}
      >
        <Sparkles size={20} />
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Pregúntale a Lexia: «¿en qué punto está el despido de Elena?»"
          aria-label="Preguntar a la IA"
        />
        <button className="btn btn-gold" type="submit">Preguntar</button>
      </form>

      <section className="kpi-grid">
        <button className="kpi" onClick={() => go('cases')}>
          <span className="kpi-icon navy"><Briefcase size={19} /></span>
          <strong>{stats.casesOpen}</strong><span>Expedientes abiertos</span>
        </button>
        <button className="kpi" onClick={() => go('agenda')}>
          <span className="kpi-icon red"><CalendarClock size={19} /></span>
          <strong>{stats.deadlinesWeek}</strong><span>Plazos en 7 días</span>
        </button>
        <button className="kpi" onClick={() => go('billing')}>
          <span className="kpi-icon gold"><Receipt size={19} /></span>
          <strong>{fmtEUR(stats.pendingAmount)}</strong><span>Pendiente de cobro</span>
        </button>
        <button className="kpi" onClick={() => go('clients')}>
          <span className="kpi-icon green"><Users size={19} /></span>
          <strong>{stats.clients}</strong><span>Clientes · {stats.documents} documentos</span>
        </button>
      </section>

      <div className="dash-grid">
        <section className="card dash-main">
          <div className="card-head">
            <h3>Próximos plazos</h3>
            <button className="link-btn" onClick={() => go('agenda')}>Ver agenda <ArrowRight size={14} /></button>
          </div>
          {data.deadlines.length === 0 && <Empty title="Sin plazos próximos" text="Cuando crees un plazo aparecerá aquí con su semáforo." />}
          <ul className="deadline-list">
            {data.deadlines.map((d) => (
              <li key={d.id}>
                <span className={`due-dot tone-${dueTone(d.due_date, d.status === 'hecho')}`} />
                <button className="deadline-main" onClick={() => d.case_id && go('case', d.case_id)}>
                  <strong>{d.title}</strong>
                  <span>{d.case_code} · {d.client_name}</span>
                </button>
                <span className={`due-chip tone-${dueTone(d.due_date, d.status === 'hecho')}`}>
                  {fmtDate(d.due_date)} · {dueLabel(d.due_date)}
                </span>
              </li>
            ))}
          </ul>

          <div className="card-head" style={{ marginTop: 22 }}>
            <h3>Facturación últimos meses</h3>
            <span className="muted small">Cobrado este año: {fmtEUR(stats.collectedYear)}</span>
          </div>
          <div className="bar-chart">
            {(data.invoicesByMonth || []).map((m) => (
              <div className="bar-col" key={m.month}>
                <span className="bar-value">{fmtEUR(m.total)}</span>
                <div className="bar" style={{ height: `${Math.max(6, (m.total / maxMonth) * 100)}%` }} />
                <span className="bar-label">{m.month}</span>
              </div>
            ))}
          </div>
        </section>

        <div className="dash-side">
          <section className="card">
            <div className="card-head"><h3>Tareas</h3><button className="link-btn" onClick={() => go('agenda')}>Todas <ArrowRight size={14} /></button></div>
            {data.tasks.length === 0 && <p className="muted">Nada pendiente. Buen trabajo.</p>}
            <ul className="task-mini">
              {data.tasks.map((t) => (
                <li key={t.id}>
                  <CheckCircle2 size={16} className={t.status === 'hecha' ? 'done-icon' : 'todo-icon'} />
                  <span>{t.title}{t.due_date && <em> · {dueLabel(t.due_date)}</em>}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="card">
            <div className="card-head"><h3>Expedientes por estado</h3></div>
            <ul className="status-rows">
              {(data.casesByStatus || []).map((s) => (
                <li key={s.status}><Badge map={CASE_STATUS} value={s.status} /><strong>{s.count}</strong></li>
              ))}
            </ul>
            <div className="area-chips">
              {(data.casesByArea || []).map((a) => <span key={a.area} className="chip">{a.area} · {a.count}</span>)}
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h3>Actividad reciente</h3></div>
            <ul className="activity-list">
              {data.activity.map((e) => (
                <li key={e.id}>
                  <strong>{e.title}</strong>
                  <span>{e.case_code || ''} · {fmtDateTime(e.created_at)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

export function Clients({ go, toast }) {
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(null); // 'new' | client
  const load = () => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    get(`/clients?${params}`).then((d) => setItems(d.items)).catch((e) => toast(e.message));
  };
  useEffect(() => { load(); }, [q, status]); // eslint-disable-line

  return (
    <div className="page">
      <header className="page-head">
        <div><h2>Clientes</h2><p className="muted">Cada ficha con sus expedientes, documentos y conversación.</p></div>
        <button className="btn btn-primary" onClick={() => setForm('new')}><Plus size={16} /> Nuevo cliente</button>
      </header>
      <div className="toolbar">
        <label className="search-box"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, correo, teléfono, DNI…" /></label>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Estado">
          <option value="">Todos</option><option value="activo">Activos</option>
          <option value="potencial">Potenciales</option><option value="archivado">Archivados</option>
        </Select>
      </div>
      {!items ? <Loading /> : items.length === 0 ? (
        <Empty icon={<Users size={28} />} title="Sin clientes con ese criterio" text="Prueba otra búsqueda o crea el primer cliente." />
      ) : (
        <div className="client-grid">
          {items.map((c) => (
            <article key={c.id} className="client-card" onClick={() => go('client', c.id)}>
              <div className="client-card-top">
                <Avatar name={c.name} size={44} />
                <Badge map={CLIENT_STATUS} value={c.status} />
              </div>
              <h3>{c.name}</h3>
              <p className="muted small">{c.type === 'empresa' ? 'Empresa' : 'Persona'}{c.city ? ` · ${c.city}` : ''}{c.nif ? ` · ${c.nif}` : ''}</p>
              <p className="client-contact">
                {c.phone && <span><Phone size={13} /> {c.phone}</span>}
                {c.email && <span><Mail size={13} /> {c.email}</span>}
              </p>
              {typeof c.cases_count !== 'undefined' && <p className="small"><strong>{c.cases_count}</strong> expediente{c.cases_count === 1 ? '' : 's'}</p>}
            </article>
          ))}
        </div>
      )}
      {form && (
        <ClientForm
          initial={form === 'new' ? null : form}
          onClose={() => setForm(null)}
          onSaved={(item) => { setForm(null); load(); if (form === 'new') go('client', item.id); }}
          toast={toast}
        />
      )}
    </div>
  );
}

export function ClientDetail({ id, go, toast }) {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('cases');
  const [modal, setModal] = useState(null);
  const load = () => get(`/clients/${id}/full`).then(setData).catch((e) => toast(e.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line
  if (!data) return <Loading />;
  const c = data.client;

  async function remove() {
    if (!window.confirm(`¿Eliminar la ficha de ${c.name}? Se borrarán también sus expedientes y documentos.`)) return;
    try { await del(`/clients/${id}`); toast('Cliente eliminado'); go('clients'); } catch (e) { toast(e.message); }
  }

  return (
    <div className="page">
      <button className="link-btn back" onClick={() => go('clients')}>← Clientes</button>
      <header className="detail-head card">
        <Avatar name={c.name} size={58} />
        <div className="detail-title">
          <h2>{c.name}</h2>
          <p className="muted">
            {c.type === 'empresa' ? 'Empresa' : 'Persona'}{c.nif ? ` · ${c.nif}` : ''}{c.city ? ` · ${c.city}` : ''}
            {c.phone ? ` · ${c.phone}` : ''}{c.email ? ` · ${c.email}` : ''}
          </p>
          {c.notes && <p className="small">{c.notes}</p>}
        </div>
        <Badge map={CLIENT_STATUS} value={c.status} />
        <div className="detail-actions">
          <button className="btn btn-ghost" onClick={() => go('portal', c.id)}><Eye size={15} /> Portal</button>
          <button className="btn btn-ghost" onClick={() => setModal('edit')}>Editar</button>
          <button className="btn btn-ghost danger" onClick={remove}>Eliminar</button>
        </div>
      </header>

      <nav className="tabs">
        {[['cases', `Expedientes (${data.cases.length})`], ['docs', `Documentos (${data.documents.length})`],
          ['messages', 'Conversación'], ['invoices', 'Facturas']].map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </nav>

      {tab === 'cases' && (
        <section className="card">
          <div className="card-head"><h3>Expedientes</h3>
            <button className="btn btn-primary btn-sm" onClick={() => setModal('case')}><Plus size={14} /> Nuevo</button></div>
          {data.cases.length === 0 && <Empty icon={<Briefcase size={26} />} title="Sin expedientes todavía" />}
          <ul className="row-list">
            {data.cases.map((cs) => (
              <li key={cs.id} onClick={() => go('case', cs.id)} className="clickable">
                <span className="case-code">{cs.code}</span>
                <span className="row-main"><strong>{cs.title}</strong><em>{cs.area} · {cs.court || 'Sin órgano'}</em></span>
                <Badge map={CASE_STATUS} value={cs.status} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'docs' && (
        <section className="card">
          <div className="card-head"><h3>Documentos</h3>
            <button className="btn btn-primary btn-sm" onClick={() => setModal('upload')}><Upload size={14} /> Subir</button></div>
          {data.documents.length === 0 && <Empty icon={<FileText size={26} />} title="Sin documentos" text="Sube el primero y la IA lo leerá por ti." />}
          <ul className="row-list">
            {data.documents.map((d) => (
              <li key={d.id}>
                <FileText size={18} className="muted" />
                <span className="row-main"><strong>{d.name}</strong><em>{d.category} · {fmtDate(d.created_at)}{d.visible_client ? ' · visible en portal' : ''}</em></span>
                <button className="btn btn-ghost btn-sm" onClick={() => download(`/documents/${d.id}/download`, d.name).catch((e) => toast(e.message))}>Abrir</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'messages' && (
        <section className="card">
          <div className="card-head"><h3>Conversación</h3>
            <button className="btn btn-ghost btn-sm" onClick={() => go('messages', c.id)}><MessageCircle size={14} /> Abrir bandeja</button></div>
          {data.messages.length === 0 && <p className="muted">Sin mensajes todavía.</p>}
          <div className="chat-thread">
            {data.messages.map((m) => (
              <div key={m.id} className={`bubble ${m.direction === 'out' ? 'out' : 'in'}`}>
                <p>{m.body}</p>
                <span>{m.channel} · {fmtDateTime(m.created_at)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'invoices' && (
        <section className="card">
          <div className="card-head"><h3>Facturas</h3></div>
          {data.invoices.length === 0 && <p className="muted">Sin facturas.</p>}
          <ul className="row-list">
            {data.invoices.map((inv) => (
              <li key={inv.id}>
                <span className="case-code">{inv.number}</span>
                <span className="row-main"><strong>{inv.concept}</strong><em>{fmtDate(inv.issued_at)}</em></span>
                <strong>{fmtEUR(inv.total)}</strong>
                <Badge map={INVOICE_STATUS} value={inv.status} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {modal === 'edit' && <ClientForm initial={c} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} toast={toast} />}
      {modal === 'case' && <CaseForm clientId={c.id} onClose={() => setModal(null)} onSaved={(item) => { setModal(null); go('case', item.id); }} toast={toast} />}
      {modal === 'upload' && <UploadForm clientId={c.id} onClose={() => { setModal(null); load(); }} onSaved={() => load()} toast={toast} />}
    </div>
  );
}
