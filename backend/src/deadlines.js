import { parseDateStr, addDaysUtc, toDateStr, HttpError } from './util.js';

/**
 * Festivos nacionales (no sustituibles) de España 2026 y 2027.
 * Fuente: calendario laboral publicado en el BOE (Resolución de la Dirección
 * General de Trabajo). No incluye festivos autonómicos ni locales: el
 * resultado es orientativo y debe revisarse con el calendario del partido judicial.
 */
export const NATIONAL_HOLIDAYS = new Set([
  // 2026
  '2026-01-01', '2026-01-06', '2026-04-03', '2026-05-01', '2026-08-15',
  '2026-10-12', '2026-11-01', '2026-12-06', '2026-12-08', '2026-12-25',
  // 2027
  '2027-01-01', '2027-01-06', '2027-03-26', '2027-05-01', '2027-08-15',
  '2027-10-12', '2027-11-01', '2027-12-06', '2027-12-08', '2027-12-25',
]);

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const JURISDICTIONS = ['civil', 'social', 'contencioso', 'administrativo'];

/** Devuelve el motivo de inhabilidad de un día, o null si es hábil. */
function skipReason(date, { jurisdiction, urgent, extraHolidays }) {
  const str = toDateStr(new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dow = date.getUTCDay();
  if (dow === 0 || dow === 6) return 'fin de semana';
  if (NATIONAL_HOLIDAYS.has(str)) return 'festivo nacional';
  if (extraHolidays.has(str)) return 'festivo añadido (autonómico/local)';
  if (jurisdiction !== 'administrativo' && !urgent) {
    const m = date.getUTCMonth() + 1, d = date.getUTCDate();
    if (m === 8) return 'agosto inhábil (art. 183 LOPJ)';
    if ((m === 12 && d >= 24) || (m === 1 && d <= 6)) return 'Navidad inhábil, 24 dic–6 ene (art. 183 LOPJ)';
  }
  return null;
}

const strOf = (date) => toDateStr(new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/**
 * Calculadora de plazos procesales.
 * - Procesal (LEC/LJS/LJCA): cómputo desde el día siguiente a la notificación,
 *   excluyendo sábados, domingos, festivos, agosto y 24 dic–6 ene (salvo urgente).
 * - Administrativo (Ley 39/2015): solo sábados, domingos y festivos.
 * - Día de gracia (art. 135.5 LEC): día hábil siguiente hasta las 15:00;
 *   no existe en vía administrativa.
 */
export function calculateDeadline({ notification_date, days, jurisdiction = 'civil', urgent = false, extra_holidays = [] }) {
  if (!notification_date || !/^\d{4}-\d{2}-\d{2}/.test(notification_date)) {
    throw new HttpError(400, 'Indica la fecha de notificación (YYYY-MM-DD).');
  }
  const n = Number(days);
  if (!Number.isInteger(n) || n < 1 || n > 365) {
    throw new HttpError(400, 'El plazo debe ser un número de días hábiles entre 1 y 365.');
  }
  if (!JURISDICTIONS.includes(jurisdiction)) {
    throw new HttpError(400, `Jurisdicción no válida. Usa: ${JURISDICTIONS.join(', ')}.`);
  }
  const opts = { jurisdiction, urgent: Boolean(urgent), extraHolidays: new Set(extra_holidays || []) };
  const start = addDaysUtc(parseDateStr(notification_date), 1);
  const counted = [], skipped = [];
  let cursor = start, remaining = n, guard = 0;
  while (remaining > 0 && guard++ < 1500) {
    const reason = skipReason(cursor, opts);
    if (reason) skipped.push({ date: strOf(cursor), reason });
    else { counted.push({ date: strOf(cursor), weekday: WEEKDAYS[cursor.getUTCDay()] }); remaining--; }
    if (remaining > 0) cursor = addDaysUtc(cursor, 1);
  }
  const due = cursor;
  let grace = null;
  if (jurisdiction !== 'administrativo') {
    let g = addDaysUtc(due, 1);
    while (skipReason(g, opts)) g = addDaysUtc(g, 1);
    grace = strOf(g);
  }
  const explanation = [
    `Notificación el ${notification_date}; el cómputo empieza el día siguiente (${strOf(start)}).`,
    jurisdiction === 'administrativo'
      ? 'Vía administrativa (Ley 39/2015): se excluyen sábados, domingos y festivos; agosto y Navidad cuentan.'
      : urgent
        ? 'Procedimiento urgente: agosto y el periodo navideño cuentan como hábiles; se excluyen fines de semana y festivos.'
        : 'Se excluyen sábados, domingos, festivos nacionales, todo agosto y del 24 de diciembre al 6 de enero (arts. 182-183 LOPJ y 133 LEC).',
    `Se han contado ${n} días hábiles y saltado ${skipped.length} días inhábiles.`,
    grace
      ? `Vencimiento: ${strOf(due)}. Día de gracia: ${grace} hasta las 15:00 (art. 135.5 LEC).`
      : `Vencimiento: ${strOf(due)}. En vía administrativa no hay día de gracia.`,
    'Cálculo orientativo: añade los festivos autonómicos y locales de tu partido judicial y revisa siempre la resolución notificada.',
  ];
  return { due_date: strOf(due), grace_date: grace, start_date: strOf(start), counted, skipped, explanation };
}
