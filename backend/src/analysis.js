import { norm, toDateStr } from './util.js';

const MONTHS = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7,
  agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };

const TYPE_RULES = [
  ['demanda', ['demanda', 'suplico', 'juzgado de lo social', 'juzgado de primera instancia']],
  ['notificación', ['notificacion', 'se le notifica', 'diligencia de ordenacion', 'providencia', 'auto de']],
  ['contrato', ['contrato', 'clausula', 'arrendamiento', 'las partes acuerdan']],
  ['nómina', ['nomina', 'salario base', 'devengos', 'deducciones', 'liquido a percibir']],
  ['factura', ['factura', 'base imponible', 'iva 21', 'total factura']],
  ['hoja de encargo', ['hoja de encargo', 'honorarios', 'provision de fondos']],
  ['sentencia', ['sentencia', 'fallo', 'en nombre del rey']],
  ['escrito', ['escrito', 'al juzgado', 'comparece y dice']],
];

export function detectDates(text) {
  const found = new Map();
  const add = (y, m, d, raw, index) => {
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return;
    const iso = toDateStr(new Date(y, m - 1, d));
    if (!found.has(iso)) found.set(iso, { date: iso, raw, context: text.slice(Math.max(0, index - 90), index + raw.length + 90) });
  };
  for (const m of text.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g)) {
    add(Number(m[3]), Number(m[2]), Number(m[1]), m[0], m.index);
  }
  for (const m of text.matchAll(/\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s+de\s+(\d{4})\b/gi)) {
    add(Number(m[3]), MONTHS[norm(m[2])], Number(m[1]), m[0], m.index);
  }
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function detectAmounts(text) {
  const amounts = new Set();
  for (const m of text.matchAll(/(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:,\d{1,2})?)\s*(?:€|euros?\b)/gi)) {
    const value = Number(m[1].replace(/\./g, '').replace(',', '.'));
    if (value > 0) amounts.add(value);
  }
  return [...amounts].sort((a, b) => b - a).slice(0, 10);
}

function detectType(text) {
  const t = norm(text);
  let best = null, bestScore = 0;
  for (const [type, words] of TYPE_RULES) {
    const score = words.filter((w) => t.includes(norm(w))).length;
    if (score > bestScore) { best = type; bestScore = score; }
  }
  return best;
}

function summarize(text, type, dates, amounts) {
  const sentences = text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/)
    .map((s) => s.trim()).filter((s) => s.length > 40 && s.length < 320);
  const parts = [];
  if (type) parts.push(`Documento de tipo ${type} detectado automáticamente.`);
  if (sentences.length) parts.push(sentences.slice(0, 2).join(' '));
  if (amounts.length) parts.push(`Importes mencionados: ${amounts.slice(0, 3).map((a) => a.toLocaleString('es-ES') + ' €').join(', ')}.`);
  if (dates.length) parts.push(`Fechas detectadas: ${dates.slice(0, 4).map((d) => d.date).join(', ')}.`);
  return parts.join(' ').slice(0, 600) || 'Sin texto extraíble; resumen generado a partir de los metadatos del fichero.';
}

const DEADLINE_WORDS = ['plazo', 'vencimiento', 'vence', 'audiencia', 'vista', 'juicio', 'comparecencia', 'senalamiento', 'señalamiento', 'requerimiento', 'antes del', 'fecha limite', 'fecha límite'];

/** Análisis por reglas de un documento ya con texto extraído (o vacío). */
export function analyzeText(text, meta = {}) {
  const clean = String(text || '');
  if (!clean.trim()) {
    return {
      summary: `Fichero ${meta.name || ''} (${meta.mime || 'tipo desconocido'}, ${meta.size || 0} bytes). ` +
        'No se ha podido extraer texto automáticamente; revísalo manualmente o sube una versión .txt/.md para el análisis completo.',
      dates: [], amounts: [], suggestedDeadline: null, detectedType: null,
    };
  }
  const dates = detectDates(clean);
  const amounts = detectAmounts(clean);
  const type = detectType(clean);
  const today = toDateStr(new Date());
  let suggestedDeadline = null;
  for (const d of dates) {
    if (d.date <= today) continue;
    const ctx = norm(d.context);
    if (DEADLINE_WORDS.some((w) => ctx.includes(norm(w)))) {
      const isHearing = /audiencia|vista|juicio|comparecencia/.test(ctx);
      suggestedDeadline = {
        title: isHearing ? 'Vista / audiencia detectada en documento' : 'Plazo detectado en documento',
        due_date: d.date,
      };
      break;
    }
  }
  return {
    summary: summarize(clean, type, dates, amounts),
    dates: dates.map((d) => d.date),
    amounts,
    suggestedDeadline,
    detectedType: type,
  };
}

export const TEXT_EXTENSIONS = ['.txt', '.md', '.csv', '.json'];
export const isTextFile = (name = '', mime = '') =>
  TEXT_EXTENSIONS.some((e) => name.toLowerCase().endsWith(e)) || mime.startsWith('text/');
