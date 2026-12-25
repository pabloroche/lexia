import React, { useEffect, useRef, useState } from 'react';
import {
  Calculator, CalendarClock, CheckCircle2, Circle, Download, Eye, FileText, KeyRound, Mail, MessageCircle,
  Plus, Receipt, Send, ShieldCheck, Sparkles, Upload,
} from 'lucide-react';
import {
  aiHeaders, download, get, getAnonymize, getGeminiKey, post, put, setAnonymize, setGeminiKey,
} from './api.js';
import {
  Avatar, Badge, DateInput, Empty, Field, INVOICE_STATUS, Loading, MiniMarkdown, PRIORITY, Select,
  dueLabel, dueTone, fmtDate, fmtDateTime, fmtEUR, fmtEUR2,
} from './ui.jsx';
import { DeadlineForm, InvoiceForm, TaskForm } from './forms.jsx';

export function Agenda({ go, toast }) {
  const [deadlines, setDeadlines] = useState(null);
  const [tasks, setTasks] = useState(null);
  const [modal, setModal] = useState(null);
  const load = () => {
    get('/deadlines').then((d) => setDeadlines(d.items)).catch((e) => toast(e.message));
    get('/tasks').then((d) => setTasks(d.items)).catch((e) => toast(e.message));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line
  if (!deadlines || !tasks) return <Loading />;

  const pending = deadlines.filter((d) => d.status !== 'hecho');
  const groups = [
    ['Vencidos', pending.filter((d) => dueTone(d.due_date) === 'overdue')],
    ['Hoy y mañana', pending.filter((d) => ['urgent'].includes(dueTone(d.due_date)))],
    ['Esta semana', pending.filter((d) => dueTone(d.due_date) === 'soon')],
    ['Más adelante', pending.filter((d) => dueTone(d.due_date) === 'ok')],
  ];

  async function toggleDeadline(d) {
    try { await put(`/deadlines/${d.id}`, { status: d.status === 'hecho' ? 'pendiente' : 'hecho' }); load(); } catch (e) { toast(e.message); }
  }
  async function toggleTask(t) {
    try { await put(`/tasks/${t.id}`, { status: t.status === 'hecha' ? 'pendiente' : 'hecha' }); load(); } catch (e) { toast(e.message); }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div><h2>Agenda, plazos y tareas</h2><p className="muted">Ningún vencimiento te pilla por sorpresa.</p></div>
        <div className="head-actions">
          <button className="btn btn-ghost" onClick={() => go('calculator')}><Calculator size={15} /> Calculadora procesal</button>
          <button className="btn btn-primary" onClick={() => setModal('deadline')}><Plus size={16} /> Nuevo plazo</button>
        </div>
      </header>
      <div className="two-col">
        <section className="card">
          <div className="card-head"><h3><CalendarClock size={17} /> Plazos</h3></div>
          {groups.every(([, items]) => items.length === 0) && <Empty title="Sin plazos pendientes" text="Calcula uno desde la notificación y guárdalo en su expediente." />}
          {groups.map(([label, items]) => items.length > 0 && (
            <div key={label} className="agenda-group">
              <h4>{label}</h4>
              <ul className="check-list">
                {items.map((d) => (
                  <li key={d.id}>
                    <button className="check-btn" onClick={() => toggleDeadline(d)} aria-label="Marcar hecho"><Circle size={19} /></button>
                    <button className="row-main as-button" onClick={() => d.case_id && go('case', d.case_id)}>
                      <strong>{d.title}</strong>
                      <em>{d.case_code} · {d.client_name}</em>
                    </button>
                    <span className={`due-chip tone-${dueTone(d.due_date)}`}>{fmtDate(d.due_date)} · {dueLabel(d.due_date)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        <section className="card">
          <div className="card-head"><h3>Tareas del despacho</h3>
            <button className="btn btn-primary btn-sm" onClick={() => setModal('task')}><Plus size={14} /> Tarea</button></div>
          <ul className="check-list">
            {tasks.map((t) => (
              <li key={t.id} className={t.status === 'hecha' ? 'done' : ''}>
                <button className="check-btn" onClick={() => toggleTask(t)} aria-label="Marcar tarea">
                  {t.status === 'hecha' ? <CheckCircle2 size={19} /> : <Circle size={19} />}
                </button>
                <span className="row-main"><strong>{t.title}</strong><em>{t.case_code ? `${t.case_code} · ` : ''}{t.assignee || ''}</em></span>
                <Badge map={PRIORITY} value={t.priority} />
                {t.due_date && <span className={`due-chip tone-${dueTone(t.due_date, t.status === 'hecha')}`}>{dueLabel(t.due_date)}</span>}
              </li>
            ))}
            {tasks.length === 0 && <p className="muted">Sin tareas.</p>}
          </ul>
        </section>
      </div>
      {modal === 'deadline' && <DeadlineForm onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} toast={toast} />}
      {modal === 'task' && <TaskForm onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} toast={toast} />}
    </div>
  );
}

export function CalculatorView({ go, toast }) {
  const [form, setForm] = useState({ notification_date: new Date().toISOString().slice(0, 10), days: 20, jurisdiction: 'civil', urgent: false });
  const [result, setResult] = useState(null);
  const [cases, setCases] = useState([]);
  const [caseId, setCaseId] = useState('');
  const [title, setTitle] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  useEffect(() => { get('/cases').then((d) => { setCases(d.items); if (d.items[0]) setCaseId(d.items[0].id); }).catch(() => {}); }, []);

  async function calculate(e) {
    e.preventDefault();
    try {
      const r = await post('/deadlines/calculate', { ...form, days: Number(form.days) });
      setResult(r);
    } catch (err) { toast(err.message); }
  }
  async function save() {
    if (!caseId || !title.trim()) { toast('Elige expediente y ponle nombre al plazo'); return; }
    try {
      await post('/deadlines/from-calculation', { case_id: caseId, title, ...form, days: Number(form.days) });
      toast('Plazo calculado y guardado en la agenda');
      go('agenda');
    } catch (err) { toast(err.message); }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h2>Calculadora de plazos procesales</h2>
          <p className="muted">Calendario procesal español: agosto y del 24 de diciembre al 6 de enero son inhábiles (art. 130.2 LEC), con día de gracia hasta las 15:00 (art. 135.5 LEC).</p>
        </div>
      </header>
      <div className="two-col">
        <section className="card">
          <form onSubmit={calculate} className="form-grid">
            <Field label="Fecha de notificación"><DateInput  required value={form.notification_date} onChange={set('notification_date')} /></Field>
            <Field label="Plazo (días hábiles)"><input type="number" min="1" max="365" required value={form.days} onChange={set('days')} /></Field>
            <Field label="Orden" span>
              <Select value={form.jurisdiction} onChange={set('jurisdiction')}>
                <option value="civil">Civil (LEC)</option>
                <option value="social">Social (LRJS)</option>
                <option value="contencioso">Contencioso-administrativo (LJCA)</option>
                <option value="administrativo">Administrativo (Ley 39/2015)</option>
              </Select>
            </Field>
            <label className="check-field field-span">
              <input type="checkbox" checked={form.urgent} onChange={set('urgent')} />
              Actuación urgente (agosto y Navidad cuentan como hábiles)
            </label>
            <div className="form-actions field-span">
              <button className="btn btn-primary"><Calculator size={15} /> Calcular vencimiento</button>
            </div>
          </form>
          {result && (
            <div className="calc-result">
              <p className="calc-due">Vence el <strong>{fmtDate(result.due_date)}</strong></p>
              {result.grace_date && <p>Día de gracia: hasta las <strong>15:00 del {fmtDate(result.grace_date)}</strong></p>}
              <ul className="calc-explain">
                {(result.explanation || []).map((line, i) => <li key={i}>{line}</li>)}
              </ul>
              <div className="form-grid" style={{ marginTop: 14 }}>
                <Field label="Guardarlo en el expediente" span>
                  <Select value={caseId} onChange={(e) => setCaseId(e.target.value)}>
                    {cases.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
                  </Select>
                </Field>
                <Field label="Nombre del plazo" span>
                  <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej.: Contestar la demanda" />
                </Field>
                <div className="form-actions field-span">
                  <button className="btn btn-gold" onClick={save}>Guardar en la agenda</button>
                </div>
              </div>
            </div>
          )}
        </section>
        <section className="card">
          <div className="card-head"><h3>Cómo se ha contado</h3></div>
          {!result && <p className="muted">Calcula un plazo y verás día a día qué cuenta y qué se salta, y por qué. Sin cajas negras.</p>}
          {result && (
            <>
              <h4 className="small-title">Días que cuentan ({result.counted?.length || 0})</h4>
              <div className="day-chips">
                {(result.counted || []).map((d, i) => <span key={i} className="day-chip counted">{i + 1}. {fmtDate(d.date)}</span>)}
              </div>
              <h4 className="small-title">Días inhábiles saltados ({result.skipped?.length || 0})</h4>
              <ul className="skipped-list">
                {(result.skipped || []).slice(0, 40).map((d, i) => (
                  <li key={i}><span>{fmtDate(d.date)}</span><em>{d.reason}</em></li>
                ))}
              </ul>
              <p className="muted small">Resultado orientativo con festivos nacionales. Añade los festivos autonómicos y locales de tu partido judicial y revisa siempre la resolución.</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

export function Billing({ go, toast }) {
  const [items, setItems] = useState(null);
  const [form, setForm] = useState(false);
  const load = () => get('/invoices').then((d) => setItems(d.items)).catch((e) => toast(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line
  if (!items) return <Loading />;
  const pending = items.filter((i) => ['emitida', 'vencida'].includes(i.status));
  const pendingTotal = pending.reduce((s, i) => s + Number(i.total || 0), 0);
  const overdueTotal = items.filter((i) => i.status === 'vencida').reduce((s, i) => s + Number(i.total || 0), 0);
  const collected = items.filter((i) => i.status === 'cobrada').reduce((s, i) => s + Number(i.total || 0), 0);

  async function changeStatus(inv, status) {
    try {
      await put(`/invoices/${inv.id}`, { status, paid_at: status === 'cobrada' ? new Date().toISOString().slice(0, 10) : inv.paid_at });
      toast(status === 'cobrada' ? 'Factura marcada como cobrada' : 'Factura actualizada');
      load();
    } catch (e) { toast(e.message); }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div><h2>Facturación y cobros</h2><p className="muted">Horas, provisiones y facturas con IVA e IRPF, sin hojas de cálculo.</p></div>
        <button className="btn btn-primary" onClick={() => setForm(true)}><Plus size={16} /> Nueva factura</button>
      </header>
      <section className="kpi-grid three">
        <div className="kpi static"><span className="kpi-icon gold"><Receipt size={19} /></span><strong>{fmtEUR(pendingTotal)}</strong><span>Pendiente de cobro</span></div>
        <div className="kpi static"><span className="kpi-icon red"><CalendarClock size={19} /></span><strong>{fmtEUR(overdueTotal)}</strong><span>Vencido</span></div>
        <div className="kpi static"><span className="kpi-icon green"><CheckCircle2 size={19} /></span><strong>{fmtEUR(collected)}</strong><span>Cobrado</span></div>
      </section>
      <section className="card table-card">
        <table className="table">
          <thead><tr><th>Número</th><th>Concepto</th><th>Cliente</th><th>Emisión</th><th>Base</th><th>Total</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {items.map((inv) => (
              <tr key={inv.id}>
                <td><span className="case-code">{inv.number}</span></td>
                <td><strong>{inv.concept}</strong>{inv.case_code && <span className="cell-sub">{inv.case_code}</span>}</td>
                <td>{inv.client_name}</td>
                <td>{fmtDate(inv.issued_at)}</td>
                <td>{fmtEUR2(inv.base)}</td>
                <td><strong>{fmtEUR2(inv.total)}</strong></td>
                <td><Badge map={INVOICE_STATUS} value={inv.status} /></td>
                <td>
                  {inv.status !== 'cobrada' && (
                    <button className="btn btn-ghost btn-sm" onClick={() => changeStatus(inv, 'cobrada')}>Marcar cobrada</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && <Empty icon={<Receipt size={26} />} title="Sin facturas todavía" />}
      </section>
      {form && <InvoiceForm onClose={() => setForm(false)} onSaved={() => { setForm(false); load(); }} toast={toast} />}
    </div>
  );
}

const CHANNEL_ICON = { correo: <Mail size={13} />, whatsapp: <MessageCircle size={13} />, portal: <Sparkles size={13} /> };

export function Messages({ initialClientId, go, toast }) {
  const [clients, setClients] = useState([]);
  const [selected, setSelected] = useState(initialClientId || null);
  const [thread, setThread] = useState([]);
  const [body, setBody] = useState('');
  const [channel, setChannel] = useState('correo');
  const [drafting, setDrafting] = useState(false);
  useEffect(() => {
    get('/clients').then((d) => {
      setClients(d.items);
      if (!selected && d.items[0]) setSelected(d.items[0].id);
    }).catch((e) => toast(e.message));
  }, []); // eslint-disable-line
  const loadThread = () => {
    if (!selected) return;
    get(`/messages?client_id=${selected}`).then((d) => setThread(d.items)).catch((e) => toast(e.message));
  };
  useEffect(() => { loadThread(); }, [selected]); // eslint-disable-line

  async function send(e) {
    e.preventDefault();
    if (!body.trim()) return;
    try {
      await post('/messages', { client_id: selected, channel, direction: 'out', body, is_read: 1 });
      setBody('');
      loadThread();
      toast('Mensaje registrado en la ficha del cliente');
    } catch (err) { toast(err.message); }
  }

  async function aiDraft() {
    setDrafting(true);
    try {
      const client = clients.find((c) => c.id === selected);
      const r = await post('/ai/chat', {
        message: `Redacta un correo breve y claro para ${client?.name || 'el cliente'} contándole en qué punto está su asunto y cuál es el siguiente paso. Solo el texto del correo.`,
        anonymize: getAnonymize(),
      }, aiHeaders());
      setBody(r.reply.replace(/\*\*/g, '').replace(/^Aquí tienes un borrador[^:]*:\s*/i, '').replace(/^---+\s*/, '').trim());
      toast('Borrador de la IA listo para revisar. No se envía nada sin tu clic.');
    } catch (err) { toast(err.message); } finally { setDrafting(false); }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div><h2>Mensajes</h2><p className="muted">Correo, WhatsApp y portal de cada cliente en una sola conversación.</p></div>
      </header>
      <div className="messages-layout card">
        <aside className="thread-list">
          {clients.map((c) => (
            <button key={c.id} className={selected === c.id ? 'active' : ''} onClick={() => setSelected(c.id)}>
              <Avatar name={c.name} size={36} />
              <span><strong>{c.name}</strong><em>{c.email || c.phone || ''}</em></span>
            </button>
          ))}
        </aside>
        <section className="thread-main">
          <div className="chat-thread grow">
            {thread.length === 0 && <p className="muted">Sin mensajes con este cliente todavía.</p>}
            {thread.map((m) => (
              <div key={m.id} className={`bubble ${m.direction === 'out' ? 'out' : 'in'}`}>
                <p>{m.body}</p>
                <span>{CHANNEL_ICON[m.channel]} {m.channel} · {fmtDateTime(m.created_at)}</span>
              </div>
            ))}
          </div>
          <form onSubmit={send} className="composer">
            <div className="composer-bar">
              <div className="segmented" role="group" aria-label="Canal">
                {[['correo', 'Correo'], ['whatsapp', 'WhatsApp'], ['portal', 'Portal']].map(([v, label]) => (
                  <button type="button" key={v} className={channel === v ? 'active' : ''} onClick={() => setChannel(v)}>{label}</button>
                ))}
              </div>
              <span className="composer-hint">Se registra en la ficha del cliente</span>
            </div>
            <textarea
              rows={Math.min(9, Math.max(3, body.split('\n').length + 1))}
              value={body} onChange={(e) => setBody(e.target.value)}
              placeholder="Escribe la respuesta… o pide un borrador a la IA y revísalo aquí."
            />
            <div className="composer-actions">
              <button type="button" className="btn btn-ghost" onClick={aiDraft} disabled={drafting}>
                <Sparkles size={15} /> {drafting ? 'Redactando…' : 'Borrador IA'}
              </button>
              <button className="btn btn-primary" disabled={!body.trim()}><Send size={15} /> Enviar por {channel === 'correo' ? 'correo' : channel === 'whatsapp' ? 'WhatsApp' : 'el portal'}</button>
            </div>
          </form>
          <p className="muted small">En esta demo el envío queda registrado en la ficha; en producción saldría desde tu correo o tu WhatsApp.</p>
        </section>
      </div>
    </div>
  );
}

const SUGGESTIONS = [
  '¿Qué plazos tengo esta semana?',
  'Resume el expediente 2026/0014',
  '¿Qué facturas están pendientes de cobro?',
  '¿Qué tareas tengo abiertas?',
  'Redacta un correo para Elena Prieto contándole cómo va su despido',
];

export function Assistant({ go, toast, preset }) {
  const [messages, setMessages] = useState([
    { role: 'ai', text: 'Hola. Conozco tus clientes, expedientes, plazos y facturas. Pídeme un resumen, los vencimientos de la semana o que te redacte un correo. Todo lo que hago queda registrado.' },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [cases, setCases] = useState([]);
  const [caseId, setCaseId] = useState(preset?.caseId || '');
  const [anonymize, setAnon] = useState(getAnonymize());
  const [log, setLog] = useState([]);
  const bottomRef = useRef(null);
  const askedPreset = useRef(false);

  useEffect(() => {
    get('/cases').then((d) => setCases(d.items)).catch(() => {});
    get('/ai/log').then((d) => setLog(d.items)).catch(() => {});
  }, []);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);

  async function ask(text) {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', text: message }]);
    setBusy(true);
    try {
      const r = await post('/ai/chat', { message, case_id: caseId || undefined, anonymize }, aiHeaders());
      setMessages((m) => [...m, { role: 'ai', text: r.reply, mode: r.mode, actions: r.actions || [], sources: r.sources || [] }]);
      get('/ai/log').then((d) => setLog(d.items)).catch(() => {});
    } catch (e) {
      setMessages((m) => [...m, { role: 'ai', text: `No he podido responder: ${e.message}` }]);
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (preset?.question && !askedPreset.current) {
      askedPreset.current = true;
      ask(preset.question);
    }
  }, []); // eslint-disable-line

  async function runAction(action) {
    try {
      if (action.type === 'open_case') go('case', action.payload?.case_id || action.payload?.id);
      else if (action.type === 'create_task') { await post('/tasks', action.payload); toast('Tarea creada desde la IA'); }
      else if (action.type === 'create_deadline') { await post('/deadlines', action.payload); toast('Plazo creado desde la IA'); }
    } catch (e) { toast(e.message); }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h2>Asistente IA</h2>
          <p className="muted">
            {getGeminiKey()
              ? 'Conectado a Gemini con tu clave. El contexto sale de tu despacho, no de copiar y pegar.'
              : 'Modo local: responde sobre tus datos reales sin clave. Añade tu clave de Gemini en Ajustes para el modelo completo.'}
          </p>
        </div>
        <label className="switch-field">
          <ShieldCheck size={16} /> Anonimizar datos
          <input
            type="checkbox"
            checked={anonymize}
            onChange={(e) => { setAnon(e.target.checked); setAnonymize(e.target.checked); }}
          />
        </label>
      </header>

      <div className="two-col ai-layout">
        <section className="card chat-card">
          <div className="chat-context">
            <label>Contexto:
              <Select value={caseId} onChange={(e) => setCaseId(e.target.value)}>
                <option value="">Todo el despacho</option>
                {cases.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
              </Select>
            </label>
          </div>
          <div className="chat-thread grow">
            {messages.map((m, i) => (
              <div key={i} className={`bubble ${m.role === 'user' ? 'out' : 'in ai-bubble'}`}>
                {m.role === 'ai' ? <MiniMarkdown text={m.text} /> : <p>{m.text}</p>}
                {m.mode && <span>{m.mode === 'gemini' ? 'Gemini · con contexto del despacho' : 'Motor local · datos reales'}</span>}
                {m.actions?.length > 0 && (
                  <div className="ai-actions">
                    {m.actions.map((a, j) => (
                      <button key={j} className="btn btn-ghost btn-sm" onClick={() => runAction(a)}>{a.label}</button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {busy && <div className="bubble in ai-bubble"><p className="typing">Lexia está leyendo el despacho…</p></div>}
            <div ref={bottomRef} />
          </div>
          <div className="suggestions">
            {SUGGESTIONS.map((s) => <button key={s} className="chip chip-btn" onClick={() => ask(s)}>{s}</button>)}
          </div>
          <form className="composer" onSubmit={(e) => { e.preventDefault(); ask(); }}>
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } }}
              placeholder="Ej.: abre el 2026/0014 y dime qué falta para la audiencia"
            />
            <button className="btn btn-primary" disabled={busy}><Send size={15} /> Preguntar</button>
          </form>
        </section>

        <aside className="card">
          <div className="card-head"><h3>Registro de la IA</h3></div>
          <p className="muted small">Cada consulta queda anotada con su hora y si salió anonimizada. Tú decides los permisos y puedes revocarlo todo.</p>
          <ul className="ai-log">
            {log.slice(0, 12).map((l) => (
              <li key={l.id}>
                <strong>{l.question}</strong>
                <span>{fmtDateTime(l.created_at)} · {l.mode}{l.anonymized ? ' · anonimizado' : ''}</span>
              </li>
            ))}
            {log.length === 0 && <li className="muted">Todavía sin consultas.</li>}
          </ul>
        </aside>
      </div>
    </div>
  );
}

export function Portal({ clientId, go, toast }) {
  const [data, setData] = useState(null);
  useEffect(() => { get(`/clients/${clientId}/portal`).then(setData).catch((e) => toast(e.message)); }, [clientId]); // eslint-disable-line
  if (!data) return <Loading />;
  const c = data.client;
  return (
    <div className="page portal-page">
      <div className="portal-banner">
        <Eye size={16} /> Vista previa del portal: esto es exactamente lo que ve {c.name}. Lo interno no sale del despacho.
        <button className="link-btn" onClick={() => go('client', c.id)}>Volver a la ficha</button>
      </div>
      <header className="portal-head card">
        <Avatar name={c.name} size={52} />
        <div>
          <h2>Hola, {c.name.split(' ')[0]}</h2>
          <p className="muted">Aquí puedes seguir tus asuntos sin tener que llamarnos.</p>
        </div>
      </header>
      <div className="two-col">
        <section className="card">
          <div className="card-head"><h3>Tus asuntos</h3></div>
          {data.cases.map((cs) => (
            <article key={cs.id} className="portal-case">
              <span className="case-code">{cs.code}</span>
              <strong>{cs.title}</strong>
              <span className="muted small">{cs.area}{cs.court ? ` · ${cs.court}` : ''}</span>
            </article>
          ))}
          {data.cases.length === 0 && <p className="muted">Sin asuntos abiertos.</p>}
          <div className="card-head" style={{ marginTop: 18 }}><h3>Próximas fechas</h3></div>
          {(data.deadlines || []).map((d) => (
            <p key={d.id} className="next-deadline">
              <CalendarClock size={16} /> <strong>{d.title}</strong>
              <span className={`due-chip tone-${dueTone(d.due_date)}`}>{fmtDate(d.due_date)} · {dueLabel(d.due_date)}</span>
            </p>
          ))}
          {(data.deadlines || []).length === 0 && <p className="muted">Sin fechas próximas.</p>}
        </section>
        <div className="stack">
          <section className="card">
            <div className="card-head"><h3>Novedades</h3></div>
            <ul className="timeline">
              {(data.events || []).map((e) => (
                <li key={e.id}><span className="timeline-dot" /><div>
                  <strong>{e.title}</strong>{e.body && <p>{e.body}</p>}
                  <span className="muted small">{fmtDateTime(e.created_at)}</span>
                </div></li>
              ))}
              {(data.events || []).length === 0 && <p className="muted">Sin novedades todavía.</p>}
            </ul>
          </section>
          <section className="card">
            <div className="card-head"><h3>Tus documentos</h3></div>
            <ul className="row-list">
              {(data.documents || []).map((d) => (
                <li key={d.id}>
                  <FileText size={17} className="muted" />
                  <span className="row-main"><strong>{d.name}</strong><em>{fmtDate(d.created_at)}</em></span>
                  <button className="btn btn-ghost btn-sm" onClick={() => download(`/documents/${d.id}/download`, d.name).catch((e) => toast(e.message))}>
                    <Download size={14} /> Descargar
                  </button>
                </li>
              ))}
              {(data.documents || []).length === 0 && <p className="muted">Sin documentos compartidos.</p>}
            </ul>
          </section>
          <section className="card">
            <div className="card-head"><h3>Tus facturas</h3></div>
            <ul className="row-list">
              {(data.invoices || []).map((inv) => (
                <li key={inv.id}>
                  <span className="case-code">{inv.number}</span>
                  <span className="row-main"><strong>{inv.concept}</strong><em>{fmtDate(inv.issued_at)}</em></span>
                  <strong>{fmtEUR(inv.total)}</strong>
                  <Badge map={INVOICE_STATUS} value={inv.status} />
                </li>
              ))}
              {(data.invoices || []).length === 0 && <p className="muted">Sin facturas.</p>}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

export function Settings({ user, toast }) {
  const [key, setKey] = useState(getGeminiKey());
  const [anon, setAnon] = useState(getAnonymize());
  const fileRef = useRef(null);

  function saveKey() {
    setGeminiKey(key.trim());
    toast(key.trim() ? 'Clave de Gemini guardada en este navegador' : 'Clave eliminada: la IA vuelve al modo local');
  }

  async function importCsv(e) {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    const [head, ...lines] = text.split(/\r?\n/).filter(Boolean);
    const cols = head.split(/[;,]/).map((h) => h.trim().toLowerCase());
    const rows = lines.map((line) => {
      const values = line.split(/[;,]/).map((v) => v.trim());
      const row = {};
      cols.forEach((col, i) => { row[col] = values[i] || ''; });
      return {
        name: row.nombre || row.name || '',
        email: row.correo || row.email || '',
        phone: row.telefono || row.teléfono || row.phone || '',
        nif: row.dni || row.nif || row.cif || '',
        type: row.tipo || row.type || 'persona',
      };
    }).filter((r) => r.name);
    if (!rows.length) { toast('No he encontrado clientes en el CSV (cabecera: nombre,correo,telefono,dni)'); return; }
    try {
      const r = await post('/import/clients', { rows });
      toast(`${r.created} clientes importados`);
    } catch (err) { toast(err.message); }
    e.target.value = '';
  }

  return (
    <div className="page">
      <header className="page-head"><div><h2>Ajustes</h2><p className="muted">Tu despacho, tus datos, tus claves.</p></div></header>
      <div className="two-col">
        <section className="card">
          <div className="card-head"><h3><KeyRound size={16} /> IA con tu clave (BYOK)</h3></div>
          <p className="muted">
            Sin clave, el asistente responde en modo local sobre tus datos. Si pegas tu clave de Gemini,
            el modelo completo trabaja con el contexto del despacho. La clave se guarda solo en este
            navegador y viaja en cada petición: nunca queda en el servidor ni en el repositorio.
          </p>
          <Field label="Clave de API de Gemini" span>
            <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" autoComplete="off" />
          </Field>
          <div className="form-actions">
            <button className="btn btn-primary" onClick={saveKey}>Guardar clave</button>
          </div>
          <label className="switch-field" style={{ marginTop: 16 }}>
            <ShieldCheck size={16} /> Anonimizar antes de enviar a la IA
            <input type="checkbox" checked={anon} onChange={(e) => { setAnon(e.target.checked); setAnonymize(e.target.checked); }} />
          </label>
          <p className="muted small">Con la anonimización activada, nombres y DNI se sustituyen por referencias como [CLIENTE_1A2B3C] antes de salir hacia el modelo.</p>
        </section>

        <div className="stack">
          <section className="card">
            <div className="card-head"><h3>Tu cuenta</h3></div>
            <dl className="dl">
              <div><dt>Nombre</dt><dd>{user?.name}</dd></div>
              <div><dt>Correo</dt><dd>{user?.email}</dd></div>
              <div><dt>Rol</dt><dd>{user?.role}</dd></div>
            </dl>
          </section>
          <section className="card">
            <div className="card-head"><h3>Tus datos, tuyos</h3></div>
            <p className="muted">Exporta cuando quieras e importa tus clientes desde Excel o CSV. Sin secuestro de datos.</p>
            <div className="head-actions">
              <button className="btn btn-ghost" onClick={() => download('/export/clients.csv', 'clientes.csv').catch((e) => toast(e.message))}>
                <Download size={14} /> Clientes CSV
              </button>
              <button className="btn btn-ghost" onClick={() => download('/export/cases.csv', 'expedientes.csv').catch((e) => toast(e.message))}>
                <Download size={14} /> Expedientes CSV
              </button>
              <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
                <Upload size={14} /> Importar clientes
              </button>
              <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={importCsv} />
            </div>
          </section>
          <section className="card">
            <div className="card-head"><h3>Sobre Lexia</h3></div>
            <p className="muted">
              CRM jurídico con IA construido para esta prueba: React + Express, Postgres en producción
              (SQLite sin configuración para la demo), plazos procesales con calendario LEC y asistente
              con anonimización RGPD. Datos 100% ficticios.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
