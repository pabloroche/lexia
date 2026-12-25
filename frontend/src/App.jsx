import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase, Calculator, CalendarClock, FileText, LayoutDashboard, LogOut, MessagesSquare,
  Receipt, Scale, Search, Settings as SettingsIcon, Sparkles, Users,
} from 'lucide-react';
import { get, getToken, post, setToken } from './api.js';
import { Avatar, useToast } from './ui.jsx';
import { ClientDetail, Clients, Dashboard } from './views1.jsx';
import { CaseDetail, Cases, Documents } from './views2.jsx';
import { Agenda, Assistant, Billing, CalculatorView, Messages, Portal, Settings } from './views3.jsx';

const NAV = [
  ['dashboard', 'Panel', LayoutDashboard],
  ['clients', 'Clientes', Users],
  ['cases', 'Expedientes', Briefcase],
  ['documents', 'Documentos', FileText],
  ['agenda', 'Agenda y plazos', CalendarClock],
  ['calculator', 'Calculadora', Calculator],
  ['messages', 'Mensajes', MessagesSquare],
  ['billing', 'Facturación', Receipt],
  ['ai', 'Asistente IA', Sparkles],
  ['settings', 'Ajustes', SettingsIcon],
];
const MOBILE_NAV = ['dashboard', 'cases', 'agenda', 'ai', 'clients'];

function Login({ onLogin, toast }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e?.preventDefault();
    setBusy(true);
    try {
      const r = await post('/auth/login', { email, password });
      setToken(r.token);
      onLogin(r.user);
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  }
  async function demo() {
    setEmail('demo@lexia.es');
    setPassword('Lexia2026!');
    setBusy(true);
    try {
      const r = await post('/auth/login', { email: 'demo@lexia.es', password: 'Lexia2026!' });
      setToken(r.token);
      onLogin(r.user);
    } catch (err) { toast(err.message); } finally { setBusy(false); }
  }

  return (
    <div className="login-page">
      <section className="login-brand">
        <div className="brand-mark"><Scale size={26} /><span>Lexia</span></div>
        <h1>Tu despacho, en una sola pantalla.</h1>
        <p>Clientes, expedientes, documentos, plazos procesales y facturación, con una IA que conoce cada asunto y anonimiza antes de preguntar.</p>
        <ul className="login-points">
          <li>Cuando un cliente llama, su asunto aparece a la primera.</li>
          <li>Plazos calculados con el calendario procesal, explicados día a día.</li>
          <li>Portal del cliente: ve su asunto sin llamarte.</li>
        </ul>
        <p className="login-foot">Demo con datos 100% ficticios · Hecha para la prueba de Derecho Virtual</p>
      </section>
      <section className="login-form-wrap">
        <form className="login-form card" onSubmit={submit}>
          <h2>Entrar al despacho</h2>
          <label className="field"><span>Correo</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="demo@lexia.es" autoComplete="username" />
          </label>
          <label className="field"><span>Contraseña</span>
            <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
          </label>
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
          <button type="button" className="btn btn-gold btn-block" onClick={demo} disabled={busy}>
            <Sparkles size={15} /> Entrar a la demo con un clic
          </button>
          <p className="muted small center">Usuario de prueba: <strong>demo@lexia.es</strong> · Contraseña: <strong>Lexia2026!</strong></p>
        </form>
      </section>
    </div>
  );
}

function SearchPalette({ go, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const inputRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return undefined; }
    const t = setTimeout(() => {
      get(`/search?q=${encodeURIComponent(q)}`).then(setResults).catch(() => setResults(null));
    }, 180);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette">
        <label className="palette-input">
          <Search size={18} />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca un cliente, un expediente, un documento…" />
          <kbd>esc</kbd>
        </label>
        {results && (
          <div className="palette-results">
            {results.cases?.map((c) => (
              <button key={c.id} onClick={() => { go('case', c.id); onClose(); }}>
                <Briefcase size={15} /><span><strong>{c.code} · {c.title}</strong><em>{c.client_name}</em></span>
              </button>
            ))}
            {results.clients?.map((c) => (
              <button key={c.id} onClick={() => { go('client', c.id); onClose(); }}>
                <Users size={15} /><span><strong>{c.name}</strong><em>{c.email || c.phone || ''}</em></span>
              </button>
            ))}
            {results.documents?.map((d) => (
              <button key={d.id} onClick={() => { go(d.case_id ? 'case' : 'documents', d.case_id); onClose(); }}>
                <FileText size={15} /><span><strong>{d.name}</strong><em>{d.category}{d.case_code ? ` · ${d.case_code}` : ''}</em></span>
              </button>
            ))}
            {!results.cases?.length && !results.clients?.length && !results.documents?.length && (
              <p className="muted palette-empty">Sin resultados para «{q}».</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [view, setView] = useState({ name: 'dashboard', id: null, preset: null });
  const [palette, setPalette] = useState(false);
  const [toast, setToast] = useToast();

  useEffect(() => {
    if (!getToken()) { setChecking(false); return; }
    get('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setToken(null))
      .finally(() => setChecking(false));
  }, []);
  useEffect(() => {
    const fn = () => setUser(null);
    window.addEventListener('lexia:unauthorized', fn);
    return () => window.removeEventListener('lexia:unauthorized', fn);
  }, []);
  useEffect(() => {
    const fn = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); }
      if (e.key === 'Escape') setPalette(false);
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, []);

  const go = (name, id = null, preset = null) => {
    setView({ name, id, preset });
    window.scrollTo({ top: 0 });
  };

  if (checking) return <div className="loading full"><span className="spinner" /> Abriendo el despacho…</div>;
  if (!user) {
    return (
      <>
        <Login onLogin={setUser} toast={setToast} />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  const activeNav = { client: 'clients', case: 'cases', portal: 'clients' }[view.name] || view.name;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand-mark light"><Scale size={24} /><span>Lexia</span></div>
        <p className="sidebar-sub">CRM jurídico con IA</p>
        <nav>
          {NAV.map(([name, label, Icon]) => (
            <button key={name} className={activeNav === name ? 'active' : ''} onClick={() => go(name)}>
              <Icon size={17} /> {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-user">
          <Avatar name={user.name} size={36} />
          <span><strong>{user.name}</strong><em>{user.role}</em></span>
          <button className="icon-btn light" title="Salir" onClick={() => { setToken(null); setUser(null); }}>
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <main className="main">
        <div className="topbar">
          <button className="global-search" onClick={() => setPalette(true)}>
            <Search size={15} /> Buscar en todo el despacho… <kbd>⌘K</kbd>
          </button>
          <button className="btn btn-gold btn-sm" onClick={() => go('ai')}><Sparkles size={14} /> Preguntar a la IA</button>
        </div>

        {view.name === 'dashboard' && <Dashboard go={go} user={user} toast={setToast} />}
        {view.name === 'clients' && <Clients go={go} toast={setToast} />}
        {view.name === 'client' && <ClientDetail id={view.id} go={go} toast={setToast} />}
        {view.name === 'cases' && <Cases go={go} toast={setToast} />}
        {view.name === 'case' && <CaseDetail id={view.id} go={go} toast={setToast} />}
        {view.name === 'documents' && <Documents go={go} toast={setToast} />}
        {view.name === 'agenda' && <Agenda go={go} toast={setToast} />}
        {view.name === 'calculator' && <CalculatorView go={go} toast={setToast} />}
        {view.name === 'messages' && <Messages initialClientId={view.id} go={go} toast={setToast} />}
        {view.name === 'billing' && <Billing go={go} toast={setToast} />}
        {view.name === 'ai' && <Assistant go={go} toast={setToast} preset={view.preset} key={JSON.stringify(view.preset)} />}
        {view.name === 'portal' && <Portal clientId={view.id} go={go} toast={setToast} />}
        {view.name === 'settings' && <Settings user={user} toast={setToast} />}
      </main>

      <nav className="mobile-nav">
        {MOBILE_NAV.map((name) => {
          const [, label, Icon] = NAV.find(([n]) => n === name);
          return (
            <button key={name} className={activeNav === name ? 'active' : ''} onClick={() => go(name)}>
              <Icon size={19} /><span>{label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {palette && <SearchPalette go={go} onClose={() => setPalette(false)} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
