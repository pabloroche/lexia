import { dateOffset, eur, fmtDateEs, norm, HttpError } from './util.js';

const CASE_JOIN = `SELECT c.*, cl.name AS client_name FROM cases c
  LEFT JOIN clients cl ON cl.id = c.client_id`;

async function caseFull(db, caseId) {
  const kase = await db.get(`${CASE_JOIN} WHERE c.id = ?`, [caseId]);
  if (!kase) return null;
  const [client, deadlines, tasks, documents, events, invoices] = await Promise.all([
    db.get('SELECT * FROM clients WHERE id = ?', [kase.client_id]),
    db.all('SELECT * FROM deadlines WHERE case_id = ? ORDER BY due_date', [caseId]),
    db.all('SELECT * FROM tasks WHERE case_id = ? ORDER BY due_date', [caseId]),
    db.all('SELECT id,name,category,summary,created_at FROM documents WHERE case_id = ? ORDER BY created_at DESC', [caseId]),
    db.all('SELECT * FROM events WHERE case_id = ? ORDER BY created_at DESC LIMIT 6', [caseId]),
    db.all('SELECT * FROM invoices WHERE case_id = ? ORDER BY issued_at DESC', [caseId]),
  ]);
  return { case: kase, client, deadlines, tasks, documents, events, invoices };
}

function caseSummaryMarkdown(full) {
  const { case: c, deadlines, tasks, documents, events } = full;
  const next = deadlines.filter((x) => x.status === 'pendiente');
  const openTasks = tasks.filter((x) => x.status !== 'hecha');
  const lines = [
    `**Expediente ${c.code || ''} — ${c.title}**`,
    `- Cliente: **${c.client_name || '—'}** · Área: ${c.area || '—'} · Estado: ${c.status} · Prioridad: ${c.priority}`,
    `- Órgano: ${c.court || '—'}${c.autos ? ` · ${c.autos}` : ''}`,
    `- Parte contraria: ${c.opponent || '—'} · Responsable: ${c.responsible || '—'}`,
    c.amount ? `- Cuantía: **${eur(c.amount)}**${c.probability != null ? ` · Probabilidad estimada: ${c.probability} %` : ''}` : null,
    c.description ? `\n${c.description}` : null,
    next.length ? `\n**Próximos plazos:**\n${next.slice(0, 4).map((x) => `- ${fmtDateEs(x.due_date)} — ${x.title}`).join('\n')}`
      : '\n**Sin plazos pendientes registrados.** Conviene fijar la próxima fecha.',
    openTasks.length ? `\n**Tareas abiertas:**\n${openTasks.slice(0, 4).map((x) => `- ${x.title}${x.due_date ? ` (${fmtDateEs(x.due_date)})` : ''}`).join('\n')}` : null,
    documents.length ? `\n**Documentos (${documents.length}):** ${documents.slice(0, 5).map((x) => x.name).join('; ')}` : '\n**Sin documentos** en el expediente.',
    events.length ? `\n**Última actuación:** ${events[0].title} (${fmtDateEs(events[0].created_at)}).` : null,
  ].filter(Boolean);
  return lines.join('\n');
}

async function findCase(db, message, caseId) {
  if (caseId) { const f = await caseFull(db, caseId); if (f) return f; }
  const codeMatch = message.match(/\b(\d{4}\/\d{3,4})\b/);
  if (codeMatch) {
    const row = await db.get('SELECT id FROM cases WHERE code = ?', [codeMatch[1]]);
    if (row) return caseFull(db, row.id);
  }
  const msg = norm(message);
  const clients = await db.all('SELECT id,name FROM clients');
  for (const client of clients) {
    const first = norm(client.name).split(' ')[0];
    if (first.length > 3 && msg.includes(first)) {
      const row = await db.get(
        `SELECT id FROM cases WHERE client_id = ? AND status != 'cerrado' ORDER BY created_at DESC LIMIT 1`,
        [client.id]);
      if (row) return caseFull(db, row.id);
    }
  }
  return null;
}

const HELP = `Puedo ayudarte con los datos reales del despacho. Prueba a pedirme:

- **«¿Qué plazos vencen esta semana?»**
- **«Resume el expediente 2026/0014»** (o dime el nombre del cliente)
- **«¿Qué tareas tengo pendientes?»**
- **«¿Cuánto hay pendiente de cobro?»**
- **«¿Qué expedientes no tienen próxima fecha?»**
- **«Redacta un correo para el cliente del 2026/0014»**`;

export async function localChat(db, message, caseId) {
  const msg = norm(message);
  const actions = [], sources = [];
  const full = await findCase(db, message, caseId);
  if (full) sources.push({ label: `Expediente ${full.case.code} — ${full.case.title}`, case_id: full.case.id });

  const wantsEmail = /(redacta|escribe|prepara).*(correo|email|mensaje|whatsapp)/.test(msg) || msg.includes('correo para');
  if (wantsEmail && full) {
    const draft = await makeDraft(db, 'correo_cliente', full.case.id);
    actions.push({ type: 'open_case', label: `Abrir expediente ${full.case.code}`, payload: { case_id: full.case.id } });
    return { reply: `Aquí tienes un borrador listo para revisar y enviar:\n\n---\n\n**${draft.title}**\n\n${draft.body}`, actions, sources };
  }

  if (/(plazo|venc|agenda|esta semana|hoy|manana)/.test(msg) && !full) {
    const rows = await db.all(
      `SELECT d.*, c.code AS case_code, c.title AS case_title, cl.name AS client_name
       FROM deadlines d LEFT JOIN cases c ON c.id = d.case_id
       LEFT JOIN clients cl ON cl.id = c.client_id
       WHERE d.status = 'pendiente' AND d.due_date <= ? ORDER BY d.due_date LIMIT 10`,
      [dateOffset(7)]);
    if (!rows.length) return { reply: 'No hay plazos pendientes en los próximos 7 días. Semana tranquila en el juzgado.', actions, sources };
    const lines = rows.map((r) => {
      const when = r.due_date === dateOffset(0) ? '**hoy**' : r.due_date === dateOffset(1) ? '**mañana**' : fmtDateEs(r.due_date);
      return `- ${when} (${r.due_date}) — **${r.title}** · ${r.case_code || ''} ${r.client_name || ''}`;
    });
    for (const r of rows.slice(0, 3)) {
      if (r.case_id) actions.push({ type: 'open_case', label: `Abrir ${r.case_code}`, payload: { case_id: r.case_id } });
      if (r.case_id) sources.push({ label: `${r.case_code} — ${r.case_title}`, case_id: r.case_id });
    }
    return { reply: `**Plazos de los próximos 7 días (${rows.length}):**\n\n${lines.join('\n')}\n\nEl más urgente es «${rows[0].title}».`, actions, sources };
  }

  if (/(tarea|pendiente de hacer|que tengo que hacer)/.test(msg) && !/(factur|cobr)/.test(msg)) {
    const rows = await db.all(
      `SELECT t.*, c.code AS case_code FROM tasks t LEFT JOIN cases c ON c.id = t.case_id
       WHERE t.status != 'hecha' ORDER BY t.due_date LIMIT 10`);
    if (!rows.length) return { reply: 'No quedan tareas abiertas. Despacho al día.', actions, sources };
    return {
      reply: `**Tareas abiertas (${rows.length}):**\n\n${rows.map((t) =>
        `- ${t.due_date ? fmtDateEs(t.due_date) : 'sin fecha'} — **${t.title}**${t.case_code ? ` (${t.case_code})` : ''} · ${t.assignee || 'sin asignar'} · prioridad ${t.priority}`).join('\n')}`,
      actions, sources,
    };
  }

  if (/(factur|cobr|pendiente de pago|deuda|ingres)/.test(msg)) {
    const pending = await db.all(
      `SELECT i.*, cl.name AS client_name FROM invoices i LEFT JOIN clients cl ON cl.id = i.client_id
       WHERE i.status IN ('emitida','vencida') ORDER BY i.due_at`);
    const total = pending.reduce((s, i) => s + Number(i.total || 0), 0);
    const overdue = pending.filter((i) => i.status === 'vencida');
    const overdueTotal = overdue.reduce((s, i) => s + Number(i.total || 0), 0);
    if (!pending.length) return { reply: 'No hay facturas pendientes de cobro. Todo cobrado.', actions, sources };
    return {
      reply: `**Pendiente de cobro: ${eur(total)}** en ${pending.length} factura(s)` +
        (overdue.length ? `, de las que **${eur(overdueTotal)} están vencidas**` : '') + '.\n\n' +
        pending.map((i) => `- Factura ${i.number || ''} — ${i.client_name || ''}: **${eur(i.total)}** (${i.status}, vence ${fmtDateEs(i.due_at)})`).join('\n') +
        (overdue.length ? '\n\nTe recomiendo enviar un recordatorio de cobro de la factura vencida hoy mismo.' : ''),
      actions, sources,
    };
  }

  if (/(falta|sin expediente|sin proxima|no tienen proxima|sin fecha|hueco|que revisar)/.test(msg)) {
    const noDeadline = await db.all(
      `SELECT c.id, c.code, c.title, cl.name AS client_name FROM cases c
       LEFT JOIN clients cl ON cl.id = c.client_id
       WHERE c.status != 'cerrado' AND NOT EXISTS (
         SELECT 1 FROM deadlines d WHERE d.case_id = c.id AND d.status = 'pendiente')`);
    const noCase = await db.all(
      `SELECT cl.name FROM clients cl WHERE cl.status = 'activo' AND NOT EXISTS (
         SELECT 1 FROM cases c WHERE c.client_id = cl.id AND c.status != 'cerrado')`);
    const parts = [];
    if (noDeadline.length) {
      parts.push(`**Expedientes abiertos sin próxima fecha (${noDeadline.length}):**\n` +
        noDeadline.map((c) => `- ${c.code} — ${c.title} (${c.client_name})`).join('\n'));
      for (const c of noDeadline.slice(0, 3)) {
        actions.push({ type: 'create_deadline', label: `Crear plazo en ${c.code}`, payload: { case_id: c.id } });
        sources.push({ label: `${c.code} — ${c.title}`, case_id: c.id });
      }
    }
    if (noCase.length) parts.push(`**Clientes activos sin expediente abierto:** ${noCase.map((c) => c.name).join(', ')}.`);
    if (!parts.length) parts.push('Todo en orden: cada expediente abierto tiene próxima fecha y cada cliente activo tiene asunto en curso.');
    return { reply: parts.join('\n\n'), actions, sources };
  }

  if (full) {
    actions.push({ type: 'open_case', label: `Abrir expediente ${full.case.code}`, payload: { case_id: full.case.id } });
    actions.push({ type: 'create_task', label: 'Crear tarea en este expediente', payload: { case_id: full.case.id } });
    return { reply: caseSummaryMarkdown(full), actions, sources };
  }

  if (/(hola|buenas|ayuda|que puedes|quien eres)/.test(msg)) {
    return { reply: `Hola. Soy el asistente de Lexia y trabajo sobre los datos de tu despacho.\n\n${HELP}`, actions, sources };
  }

  const stats = await db.get(
    `SELECT (SELECT COUNT(*) FROM cases WHERE status != 'cerrado') AS open_cases,
            (SELECT COUNT(*) FROM deadlines WHERE status='pendiente' AND due_date <= ?) AS week_deadlines`,
    [dateOffset(7)]);
  return {
    reply: `No he encontrado un expediente que coincida con eso. Ahora mismo hay **${stats.open_cases} expedientes abiertos** y **${stats.week_deadlines} plazos** en los próximos 7 días.\n\n${HELP}`,
    actions, sources,
  };
}

export async function makeDraft(db, kind, caseId) {
  if (!caseId) throw new HttpError(400, 'Indica el expediente (case_id) para generar el borrador.');
  const full = await caseFull(db, caseId);
  if (!full) throw new HttpError(404, 'Expediente no encontrado.');
  const { case: c, client, deadlines, documents } = full;
  const next = deadlines.find((x) => x.status === 'pendiente');
  const firstName = (client?.name || '').split(' ')[0];
  const today = fmtDateEs(dateOffset(0));
  switch (kind) {
    case 'correo_cliente':
      return {
        title: `Actualización de tu asunto ${c.code || ''}: ${c.title}`,
        body: `Hola ${firstName}:\n\nTe escribo para ponerte al día de tu asunto «${c.title}» (expediente ${c.code || ''}), que se sigue ante ${c.court || 'el órgano competente'}.\n\n` +
          (next ? `La próxima fecha importante es el **${fmtDateEs(next.due_date)}**: ${next.title.toLowerCase()}. Nosotros nos encargamos de la preparación; si necesitamos algo de ti te lo pediremos con antelación.\n\n` : 'Ahora mismo estamos a la espera de la siguiente actuación del juzgado y te avisaré en cuanto haya novedades.\n\n') +
          `Si tienes cualquier duda, respóndeme a este correo o escríbeme por WhatsApp y lo vemos.\n\nUn saludo,\n${c.responsible || 'Tu abogado'}\nDespacho Lexia`,
      };
    case 'hoja_encargo':
      return {
        title: `Hoja de encargo — ${c.code || ''} ${c.title}`,
        body: `HOJA DE ENCARGO PROFESIONAL\n\nEn Sevilla, a ${today}.\n\nCliente: ${client?.name || ''}${client?.nif ? `, con NIF ${client.nif}` : ''}${client?.address ? `, domicilio en ${client.address}, ${client.city || ''}` : ''}.\n\nAsunto encargado: ${c.title} (expediente ${c.code || ''}), área ${c.area || ''}, ante ${c.court || 'el órgano competente'}${c.autos ? `, ${c.autos}` : ''}. Parte contraria: ${c.opponent || '—'}.\n\nHonorarios: se presupuestan en función de la cuantía del asunto${c.amount ? ` (${eur(c.amount)})` : ''} y de las actuaciones necesarias, más IVA y suplidos. Se solicita provisión de fondos inicial a cuenta de honorarios.\n\nEl cliente autoriza al despacho a actuar en su nombre, a presentar escritos por vía telemática y a recibir notificaciones. El despacho se compromete a informar puntualmente del estado del asunto y a guardar secreto profesional.\n\nFirmado por ambas partes.`,
      };
    case 'escrito_tramite':
      return {
        title: `Escrito de trámite — ${c.code || ''} ${c.autos || ''}`,
        body: `AL ${String(c.court || 'JUZGADO').toUpperCase()}\n\n${c.autos || ''} — ${c.title}\n\n${c.responsible || 'El letrado que suscribe'}, en nombre y representación de ${client?.name || 'mi representado'}, comparece y DICE:\n\nPRIMERO. Que por medio del presente escrito se aporta la documentación requerida y se interesa la continuación del procedimiento en el estado en que se encuentra.\n\nSEGUNDO. Que ${next ? `la próxima actuación señalada es «${next.title}» el ${fmtDateEs(next.due_date)}` : 'se está a la espera de señalamiento'}, sin que conste causa de suspensión.\n\nSUPLICO AL JUZGADO que tenga por presentado este escrito, por hechas las manifestaciones que contiene y acuerde lo procedente en Derecho.\n\nEn Sevilla, a ${today}.\n\nFdo.: ${c.responsible || 'Letrado'} — Colegiado del Ilustre Colegio de Abogados de Sevilla.`,
      };
    case 'resumen_expediente':
      return { title: `Resumen del expediente ${c.code || ''}`, body: caseSummaryMarkdown(full) +
        (documents.length ? `\n\n**Resúmenes de documentos:**\n${documents.slice(0, 4).map((x) => `- ${x.name}: ${x.summary || 'sin resumen'}`).join('\n')}` : '') };
    default:
      throw new HttpError(400, 'Tipo de borrador no válido: correo_cliente, hoja_encargo, escrito_tramite o resumen_expediente.');
  }
}

/** Contexto compacto del despacho para Gemini, con anonimización opcional. */
export async function geminiChat(db, { message, caseId, anonymize, apiKey }) {
  const [openCases, deadlines, clients] = await Promise.all([
    db.all(`${CASE_JOIN} WHERE c.status != 'cerrado' ORDER BY c.created_at DESC LIMIT 20`),
    db.all(`SELECT d.title, d.due_date, c.code AS case_code FROM deadlines d
            LEFT JOIN cases c ON c.id = d.case_id
            WHERE d.status = 'pendiente' ORDER BY d.due_date LIMIT 12`),
    db.all('SELECT name, nif FROM clients'),
  ]);
  let context = 'Expedientes abiertos:\n' + openCases.map((c) =>
    `- ${c.code} ${c.title} | cliente ${c.client_name} | ${c.area} | ${c.status} | ${c.court || ''} | contrario ${c.opponent || ''}`).join('\n') +
    '\nPlazos próximos:\n' + deadlines.map((d) => `- ${d.due_date} ${d.title} (${d.case_code || ''})`).join('\n');
  if (caseId) {
    const full = await caseFull(db, caseId);
    if (full) context += '\n\nExpediente en pantalla:\n' + caseSummaryMarkdown(full);
  }
  let prompt = message;
  const replacements = [];
  if (anonymize) {
    clients.forEach((client, i) => {
      const tag = `[CLIENTE_${String(i + 1).padStart(6, '0')}]`;
      if (client.name) replacements.push([client.name, tag]);
      if (client.nif) replacements.push([client.nif, '[NIF_OCULTO]']);
    });
    for (const [real, tag] of replacements) {
      context = context.split(real).join(tag);
      prompt = prompt.split(real).join(tag);
    }
  }
  const res = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'Eres Lexia, asistente de IA de un despacho de abogados español. Responde en español, con markdown ligero (negritas y listas), de forma breve y práctica, usando solo los datos del contexto. Si falta un dato, dilo.' }] },
        contents: [{ role: 'user', parts: [{ text: `Contexto del despacho:\n${context}\n\nPregunta del abogado: ${prompt}` }] }],
      }),
      signal: AbortSignal.timeout(30000),
    });
  if (!res.ok) throw new Error(`Gemini respondió ${res.status}`);
  const data = await res.json();
  let reply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  if (!reply.trim()) throw new Error('Gemini devolvió una respuesta vacía');
  for (const [real, tag] of replacements) reply = reply.split(tag).join(real);
  return reply;
}
