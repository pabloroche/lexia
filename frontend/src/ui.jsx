import React, { useEffect, useState } from 'react';
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';

export const fmtEUR = (n) =>
  new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(Number(n) || 0);

export const fmtEUR2 = (n) =>
  new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(Number(n) || 0);

export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fmtDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function daysUntil(iso) {
  if (!iso) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  d.setHours(0, 0, 0, 0);
  return Math.round((d - today) / 86400000);
}

export function dueLabel(iso) {
  const n = daysUntil(iso);
  if (n === null) return '';
  if (n < 0) return `vencido hace ${Math.abs(n)} d`;
  if (n === 0) return 'hoy';
  if (n === 1) return 'mañana';
  return `en ${n} días`;
}

export function dueTone(iso, done) {
  if (done) return 'done';
  const n = daysUntil(iso);
  if (n === null) return '';
  if (n < 0) return 'overdue';
  if (n <= 2) return 'urgent';
  if (n <= 7) return 'soon';
  return 'ok';
}

export const initials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

const AVATAR_COLORS = ['#1d3a5f', '#6b4e1e', '#274e3d', '#5b2a4a', '#7a3b2e', '#2e4a6b', '#4a3b6b', '#365314'];
export const avatarColor = (name = '') => {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 997;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};

export function Avatar({ name, size = 38 }) {
  return (
    <span className="avatar" style={{ width: size, height: size, background: avatarColor(name), fontSize: size * 0.36 }}>
      {initials(name)}
    </span>
  );
}

export const CASE_STATUS = {
  abierto: { label: 'Abierto', tone: 'blue' },
  en_tramite: { label: 'En trámite', tone: 'gold' },
  esperando: { label: 'Esperando', tone: 'violet' },
  cerrado: { label: 'Cerrado', tone: 'gray' },
};
export const CLIENT_STATUS = {
  activo: { label: 'Activo', tone: 'green' },
  potencial: { label: 'Potencial', tone: 'gold' },
  archivado: { label: 'Archivado', tone: 'gray' },
};
export const INVOICE_STATUS = {
  borrador: { label: 'Borrador', tone: 'gray' },
  emitida: { label: 'Emitida', tone: 'blue' },
  cobrada: { label: 'Cobrada', tone: 'green' },
  vencida: { label: 'Vencida', tone: 'red' },
};
export const PRIORITY = {
  alta: { label: 'Alta', tone: 'red' },
  media: { label: 'Media', tone: 'gold' },
  baja: { label: 'Baja', tone: 'gray' },
};
export const AREAS = ['Civil', 'Laboral', 'Penal', 'Familia', 'Mercantil', 'Administrativo', 'Inmobiliario', 'Fiscal'];

export function Badge({ map, value }) {
  const item = map[value] || { label: value || '—', tone: 'gray' };
  return <span className={`badge tone-${item.tone}`}>{item.label}</span>;
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const fn = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, span }) {
  return (
    <label className={`field ${span ? 'field-span' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Empty({ icon, title, text, action }) {
  return (
    <div className="empty">
      {icon}
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Loading() {
  return <div className="loading"><span className="spinner" /> Cargando…</div>;
}

// Mini-markdown seguro para respuestas de la IA: **negrita**, listas con -, saltos.
export function MiniMarkdown({ text = '' }) {
  const lines = String(text).split('\n');
  const out = [];
  let list = null;
  const inline = (s, key) => {
    const parts = s.split(/(\*\*[^*]+\*\*)/g);
    return (
      <React.Fragment key={key}>
        {parts.map((p, i) =>
          p.startsWith('**') && p.endsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>
        )}
      </React.Fragment>
    );
  };
  lines.forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith('- ') || t.startsWith('• ')) {
      if (!list) list = [];
      list.push(<li key={i}>{inline(t.slice(2), i)}</li>);
      return;
    }
    if (list) {
      out.push(<ul key={`ul-${i}`}>{list}</ul>);
      list = null;
    }
    if (!t) return;
    if (t.startsWith('### ')) out.push(<h5 key={i}>{inline(t.slice(4), i)}</h5>);
    else if (t.startsWith('## ')) out.push(<h4 key={i}>{inline(t.slice(3), i)}</h4>);
    else out.push(<p key={i}>{inline(t, i)}</p>);
  });
  if (list) out.push(<ul key="ul-end">{list}</ul>);
  return <div className="md">{out}</div>;
}

export function useToast() {
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);
  return [toast, setToast];
}

// ---------- Select propio (sin desplegable nativo) ----------
export function Select({ value, onChange, children, className = '', ...rest }) {
  const [open, setOpen] = useState(false);
  const ref = React.useRef(null);
  const options = React.Children.toArray(children)
    .filter((c) => React.isValidElement(c))
    .map((c) => ({
      value: c.props.value !== undefined ? String(c.props.value) : String(c.props.children),
      label: c.props.children,
    }));
  const current = options.find((o) => o.value === String(value ?? '')) || options[0];

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <span className={`picker-wrap ${className}`} ref={ref}>
      <button
        type="button" className={`picker-btn ${open ? 'open' : ''}`}
        onClick={() => setOpen(!open)} aria-haspopup="listbox" aria-expanded={open}
        aria-label={rest['aria-label']}
      >
        <span className="picker-value">{current ? current.label : 'Seleccionar'}</span>
        <ChevronDown size={16} className="picker-chevron" />
      </button>
      {open && (
        <span className="picker-pop" role="listbox">
          {options.map((o) => (
            <button
              type="button" key={o.value} role="option" aria-selected={o.value === String(value ?? '')}
              className={`picker-option ${o.value === String(value ?? '') ? 'selected' : ''}`}
              onClick={() => { onChange({ target: { value: o.value } }); setOpen(false); }}
            >
              <span>{o.label}</span>
              {o.value === String(value ?? '') && <Check size={15} />}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

// ---------- Selector de fecha propio ----------
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function DateInput({ value, onChange, required }) {
  const [open, setOpen] = useState(false);
  const ref = React.useRef(null);
  const selected = value ? new Date(`${String(value).slice(0, 10)}T12:00:00`) : null;
  const [cursor, setCursor] = useState(() => {
    const base = selected && !Number.isNaN(selected.getTime()) ? selected : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const today = new Date(); today.setHours(12, 0, 0, 0);
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const startOffset = (first.getDay() + 6) % 7; // lunes primero
  const gridStart = new Date(first); gridStart.setDate(1 - startOffset);
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(gridStart); d.setDate(gridStart.getDate() + i); return d;
  });
  const pick = (d) => { onChange({ target: { value: isoOf(d) } }); setOpen(false); };

  return (
    <span className="picker-wrap" ref={ref}>
      <button type="button" className={`picker-btn ${open ? 'open' : ''}`} onClick={() => setOpen(!open)} aria-haspopup="dialog" aria-expanded={open}>
        <span className={`picker-value ${value ? '' : 'placeholder'}`}>
          {value ? fmtDate(value) : 'Elegir fecha'}
        </span>
        <Calendar size={16} className="picker-chevron" />
      </button>
      {open && (
        <span className="picker-pop calendar-pop" role="dialog" aria-label="Elegir fecha">
          <span className="cal-head">
            <strong>{MONTHS[cursor.getMonth()]} <em>{cursor.getFullYear()}</em></strong>
            <span className="cal-nav">
              <button type="button" aria-label="Mes anterior" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
              <button type="button" aria-label="Mes siguiente" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
            </span>
          </span>
          <span className="cal-weekdays">{['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <em key={d}>{d}</em>)}</span>
          <span className="cal-grid">
            {days.map((d) => {
              const inMonth = d.getMonth() === cursor.getMonth();
              const isSel = value && isoOf(d) === String(value).slice(0, 10);
              const isToday = isoOf(d) === isoOf(today);
              const weekend = d.getDay() === 0 || d.getDay() === 6;
              return (
                <button
                  type="button" key={isoOf(d)} onClick={() => pick(d)}
                  className={`cal-day ${inMonth ? '' : 'other'} ${weekend ? 'weekend' : ''} ${isSel ? 'selected' : ''} ${isToday ? 'today' : ''}`}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </span>
          <span className="cal-foot">
            {!required && <button type="button" className="link-btn" onClick={() => { onChange({ target: { value: '' } }); setOpen(false); }}>Borrar</button>}
            <button type="button" className="link-btn" onClick={() => pick(today)}>Hoy</button>
          </span>
        </span>
      )}
    </span>
  );
}
