import fs from 'node:fs';
import path from 'node:path';
import { uuid, nowIso, dateOffset, fmtDateEs } from './util.js';
import { hashPassword } from './auth.js';
import { analyzeText } from './analysis.js';

/** Seed 100% ficticio con fechas relativas a hoy. Solo si no hay usuarios. */
export async function seed(db, dataDir) {
  const existing = await db.get('SELECT id FROM users LIMIT 1');
  if (existing) return false;
  const now = nowIso();
  const ins = async (table, row) => {
    const cols = Object.keys(row);
    await db.run(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      cols.map((c) => row[c]));
    return row.id;
  };
  const base = () => ({ id: uuid(), created_at: now, updated_at: now });
  const d = dateOffset;
  const ts = (days, hour = 10) => {
    const t = new Date(); t.setDate(t.getDate() + days); t.setHours(hour, 15, 0, 0);
    return t.toISOString();
  };

  await ins('users', { id: uuid(), email: 'demo@lexia.es', name: 'Pablo Roche', role: 'admin',
    password_hash: hashPassword('Lexia2026!'), created_at: now });
  await ins('users', { id: uuid(), email: 'equipo@lexia.es', name: 'Marta Iglesias', role: 'abogado',
    password_hash: hashPassword('Lexia2026!'), created_at: now });

  const clientsData = [
    ['Elena Prieto Márquez', 'persona', '28765432X', 'elena.prieto@ejemplo.es', '612 345 678', 'Calle Feria 24, 2ºB', 'Sevilla', 'activo', 'laboral,despido', 'Prefiere contacto por WhatsApp por las mañanas.'],
    ['Talleres Hermanos Ruiz S.L.', 'empresa', 'B41987654', 'administracion@talleresruiz.ejemplo.es', '954 221 340', 'Polígono La Isla, nave 7', 'Dos Hermanas', 'activo', 'mercantil,iguala', 'Iguala mensual de asesoría mercantil y laboral.'],
    ['Carmen Delgado Ortiz', 'persona', '28911223Y', 'carmen.delgado@ejemplo.es', '633 908 112', 'Avenida de Mairena 41', 'Mairena del Aljarafe', 'activo', 'familia,custodia', 'Dos menores, de 7 y 10 años. Muy sensible con los plazos del juzgado.'],
    ['Inversiones Aljarafe S.A.', 'empresa', 'A41099887', 'legal@invaljarafe.ejemplo.es', '954 330 221', 'Avenida de la Palmera 88', 'Sevilla', 'activo', 'inmobiliario,arrendamientos', 'Cartera de 14 locales comerciales en alquiler.'],
    ['Jorge Navarro León', 'persona', '47556677Z', 'jorge.navarro@ejemplo.es', '655 120 987', 'Calle Betis 12', 'Sevilla', 'activo', 'administrativo,sanciones', 'Autónomo, transportista.'],
    ['Lucía Fernández Cano', 'persona', '30223344W', 'lucia.fernandez@ejemplo.es', '677 445 201', 'Calle Nuestra Señora del Águila 5', 'Alcalá de Guadaíra', 'activo', 'civil,consumo', 'Reclamación contra entidad financiera.'],
    ['Mesón El Azahar S.L.', 'empresa', 'B41665544', 'meson@elazahar.ejemplo.es', '954 998 120', 'Plaza del Salvador 3', 'Sevilla', 'potencial', 'fiscal,hostelería', 'Llegó por recomendación de Talleres Ruiz. Pendiente firmar iguala.'],
    ['Antonio Vega Serrano', 'persona', '28445566T', 'antonio.vega@ejemplo.es', '699 876 540', 'Calle María Auxiliadora 19', 'Utrera', 'activo', 'penal', 'Sin antecedentes. Citado como investigado, muy nervioso.'],
  ];
  const C = {};
  for (const [name, type, nif, email, phone, address, city, status, tags, notes] of clientsData) {
    C[name] = await ins('clients', { ...base(), name, type, nif, email, phone, address, city, status, tags, notes });
  }

  const casesData = [
    // code, client, title, area, status, priority, court, autos, opponent, amount, prob, opened offset, responsible, description
    ['2026/0014', 'Elena Prieto Márquez', 'Despido improcedente contra Distribuciones Sur', 'Laboral', 'en_tramite', 'alta', 'Juzgado de lo Social nº 4 de Sevilla', 'Autos 812/2026', 'Distribuciones Sur S.A.', 18450, 70, -46, 'Pablo Roche', 'Despido disciplinario tras 6 años de antigüedad. Se reclama improcedencia e indemnización de 18.450 €. Conciliación previa sin avenencia.'],
    ['2026/0011', 'Carmen Delgado Ortiz', 'Modificación de medidas: custodia compartida', 'Familia', 'en_tramite', 'alta', 'Juzgado de Primera Instancia nº 7 de Sevilla (Familia)', 'Autos 455/2026', 'Raúl Méndez Torres', 0, 60, -72, 'Marta Iglesias', 'Solicita custodia compartida y ajuste de pensión alimenticia tras cambio de domicilio laboral.'],
    ['2026/0009', 'Lucía Fernández Cano', 'Reclamación de cláusulas abusivas hipotecarias', 'Civil', 'abierto', 'media', 'Juzgado de Primera Instancia nº 12 de Sevilla', 'Autos 1032/2026', 'Banco Meridional S.A.', 9200, 75, -30, 'Pablo Roche', 'Nulidad de cláusula suelo y gastos de constitución. Cuantía estimada 9.200 € más intereses.'],
    ['2026/0012', 'Inversiones Aljarafe S.A.', 'Desahucio por impago de local comercial', 'Inmobiliario', 'en_tramite', 'alta', 'Juzgado de Primera Instancia nº 3 de Sevilla', 'Autos 640/2026', 'Moda Paseo S.L.', 26700, 85, -58, 'Marta Iglesias', 'Seis mensualidades impagadas del local de calle Sierpes. Se reclama desahucio y 26.700 € de rentas.'],
    ['2026/0013', 'Jorge Navarro León', 'Recurso contra sanción de tráfico y retirada de puntos', 'Administrativo', 'abierto', 'media', 'Jefatura Provincial de Tráfico de Sevilla', 'Exp. adm. 41/2026/8812', 'Dirección General de Tráfico', 600, 45, -18, 'Pablo Roche', 'Sanción de 600 € y 6 puntos por supuesto uso del móvil. Alega error en la identificación del conductor.'],
    ['2026/0007', 'Talleres Hermanos Ruiz S.L.', 'Reclamación de cantidad a proveedor de recambios', 'Mercantil', 'esperando', 'media', 'Juzgado de lo Mercantil nº 1 de Sevilla', 'Autos 210/2026', 'Recambios Vega S.L.', 34180, 65, -95, 'Marta Iglesias', 'Factura impagada de suministro defectuoso. Monitorio admitido, esperando oposición.'],
    ['2026/0010', 'Antonio Vega Serrano', 'Delito leve de daños tras discusión vecinal', 'Penal', 'abierto', 'media', 'Juzgado de Instrucción nº 6 de Sevilla', 'Diligencias previas 2210/2026', 'Comunidad de Propietarios Residencial Olivar', 1800, 55, -24, 'Pablo Roche', 'Daños en puerta de garaje comunitario. Se busca conformidad y reparación anticipada.'],
    ['2026/0005', 'Mesón El Azahar S.L.', 'Inspección fiscal: regularización IVA 2024', 'Fiscal', 'en_tramite', 'alta', 'Delegación de la AEAT en Sevilla', 'Exp. AEAT 2026/4471', 'Agencia Tributaria', 12750, 50, -64, 'Marta Iglesias', 'Propuesta de liquidación por IVA de 12.750 €. Alegaciones presentadas, pendiente resolución.'],
    ['2026/0003', 'Talleres Hermanos Ruiz S.L.', 'Despido objetivo de dos trabajadores', 'Laboral', 'cerrado', 'baja', 'Juzgado de lo Social nº 2 de Sevilla', 'Autos 98/2026', 'Dos trabajadores del taller', 22100, 80, -160, 'Pablo Roche', 'Cerrado con acuerdo en conciliación y pago fraccionado de indemnizaciones.'],
    ['2026/0008', 'Elena Prieto Márquez', 'Reclamación de horas extraordinarias', 'Laboral', 'abierto', 'baja', 'Juzgado de lo Social nº 4 de Sevilla', 'Autos 815/2026', 'Distribuciones Sur S.A.', 3960, 60, -40, 'Marta Iglesias', 'Horas extra no abonadas del último año, acumulable al procedimiento de despido.'],
    ['2026/0006', 'Inversiones Aljarafe S.A.', 'Revisión de contratos de arrendamiento 2027', 'Inmobiliario', 'esperando', 'baja', '—', '—', 'Varios arrendatarios', 0, 90, -50, 'Marta Iglesias', 'Actualización de rentas y cláusulas de los 14 locales antes de la renovación anual.'],
    ['2026/0004', 'Carmen Delgado Ortiz', 'Liquidación de sociedad de gananciales', 'Familia', 'cerrado', 'media', 'Juzgado de Primera Instancia nº 7 de Sevilla (Familia)', 'Autos 120/2026', 'Raúl Méndez Torres', 84500, 95, -210, 'Marta Iglesias', 'Cerrado con escritura de liquidación y adjudicación de la vivienda familiar.'],
  ];
  const K = {};
  for (const [code, client, title, area, status, priority, court, autos, opponent, amount, probability, opened, responsible, description] of casesData) {
    K[code] = await ins('cases', { ...base(), code, client_id: C[client], title, area, status, priority,
      court, autos, nig: `41091 41 1 2026 ${String(100000 + Math.floor(Math.random() * 899999))}`,
      opponent, opponent_lawyer: 'Letrado contrario por designar', responsible, description,
      amount, probability, opened_at: d(opened) });
  }
  const caseClient = Object.fromEntries(casesData.map(([code, client]) => [code, C[client]]));

  // Plazos: uno mañana, uno en 3 días, varios esta semana
  const deadlines = [
    ['2026/0014', 'Vista de conciliación y juicio (despido Elena Prieto)', 1, 'vista', 'pendiente', 'Llevar nóminas, contrato y carta de despido. Sala 4.'],
    ['2026/0009', 'Contestar a la oposición del banco', 3, 'procesal', 'pendiente', 'Plazo de 10 días hábiles desde la notificación.'],
    ['2026/0011', 'Presentar informe psicosocial de menores', 5, 'procesal', 'pendiente', 'Solicitado por el juzgado de familia.'],
    ['2026/0012', 'Lanzamiento / entrega de llaves del local', 8, 'vencimiento', 'pendiente', 'Si no hay enervación, ejecutar desahucio.'],
    ['2026/0013', 'Fin del plazo de alegaciones DGT', 12, 'procesal', 'pendiente', 'Un mes desde la notificación de la sanción.'],
    ['2026/0005', 'Vencimiento provisión de fondos AEAT', 15, 'vencimiento', 'pendiente', 'Confirmar ingreso del cliente antes de recurrir.'],
    ['2026/0007', 'Requerimiento de pago en monitorio', -2, 'procesal', 'hecho', 'Requerimiento practicado por el juzgado.'],
    ['2026/0010', 'Declaración como investigado', 19, 'vista', 'pendiente', 'Preparar declaración con el cliente la semana anterior.'],
  ];
  for (const [code, title, off, type, status, notes] of deadlines) {
    await ins('deadlines', { ...base(), case_id: K[code], title, due_date: d(off), type, status, notes });
  }

  const tasks = [
    ['2026/0014', 'Preparar interrogatorio de la empresa para la vista', 0, 'alta', 'en_curso', 'Pablo Roche'],
    ['2026/0014', 'Pedir a Elena las tres últimas nóminas', 1, 'alta', 'pendiente', 'Marta Iglesias'],
    ['2026/0009', 'Revisar escritura de préstamo hipotecario', 2, 'media', 'pendiente', 'Pablo Roche'],
    ['2026/0011', 'Llamar al equipo psicosocial del juzgado', 3, 'media', 'pendiente', 'Marta Iglesias'],
    ['2026/0005', 'Enviar borrador de recurso a Mesón El Azahar', 4, 'alta', 'pendiente', 'Marta Iglesias'],
    [null, 'Renovar certificado digital del despacho', 6, 'baja', 'pendiente', 'Pablo Roche'],
    ['2026/0012', 'Comprobar si Moda Paseo ha consignado rentas', 7, 'media', 'pendiente', 'Marta Iglesias'],
    ['2026/0003', 'Archivar expediente cerrado de Talleres Ruiz', -1, 'baja', 'hecha', 'Marta Iglesias'],
  ];
  for (const [code, title, off, priority, status, assignee] of tasks) {
    await ins('tasks', { ...base(), case_id: code ? K[code] : null,
      client_id: code ? caseClient[code] : null, title, due_date: d(off), priority, status, assignee });
  }

  // Facturas: meses anteriores para la gráfica + pendientes/vencida/borrador
  const inv = async (number, client, code, concept, baseAmt, status, issuedOff, dueOff, paidOff, irpf = 15) => {
    const total = Math.round(baseAmt * (1 + 21 / 100 - irpf / 100) * 100) / 100;
    await ins('invoices', { ...base(), number, client_id: C[client], case_id: code ? K[code] : null,
      concept, base: baseAmt, vat_rate: 21, irpf_rate: irpf, total, status,
      issued_at: d(issuedOff), due_at: d(dueOff), paid_at: paidOff == null ? null : d(paidOff) });
  };
  await inv('2026/0041', 'Talleres Hermanos Ruiz S.L.', '2026/0003', 'Honorarios conciliación despidos', 1800, 'cobrada', -150, -120, -118);
  await inv('2026/0052', 'Carmen Delgado Ortiz', '2026/0004', 'Liquidación de gananciales, resto', 2400, 'cobrada', -118, -88, -90);
  await inv('2026/0063', 'Inversiones Aljarafe S.A.', '2026/0012', 'Provisión de fondos desahucio', 1500, 'cobrada', -86, -56, -80, 0);
  await inv('2026/0070', 'Mesón El Azahar S.L.', '2026/0005', 'Alegaciones inspección IVA', 950, 'cobrada', -60, -30, -34);
  await inv('2026/0078', 'Talleres Hermanos Ruiz S.L.', '2026/0007', 'Monitorio reclamación de cantidad', 1100, 'cobrada', -34, -4, -6);
  await inv('2026/0084', 'Elena Prieto Márquez', '2026/0014', 'Provisión de fondos demanda de despido', 800, 'emitida', -9, 21, null);
  await inv('2026/0085', 'Inversiones Aljarafe S.A.', '2026/0012', 'Honorarios demanda de desahucio', 2100, 'emitida', -6, 24, null, 0);
  await inv('2026/0079', 'Jorge Navarro León', '2026/0013', 'Recurso sanción de tráfico', 350, 'vencida', -45, -15, null);
  await inv('2026/0086', 'Lucía Fernández Cano', '2026/0009', 'Estudio de viabilidad cláusulas abusivas', 450, 'borrador', 0, 30, null);

  const events = [
    ['2026/0014', 'llamada', 'Llamada con Elena: repaso de la vista', 'Confirmamos hora, sala y documentación. Traerá el DNI y las nóminas.', 1, -1, 'Pablo Roche'],
    ['2026/0014', 'notificacion', 'Notificación de señalamiento', 'El juzgado señala conciliación y juicio. Plazo creado en la agenda.', 1, -12, 'Marta Iglesias'],
    ['2026/0014', 'nota', 'Estrategia interna', 'Insistir en la falta de concreción de la carta de despido; pedir nulidad subsidiaria.', 0, -11, 'Pablo Roche'],
    ['2026/0011', 'reunion', 'Reunión con Carmen y la psicóloga', 'Acordado calendario de custodia compartida por semanas alternas.', 1, -4, 'Marta Iglesias'],
    ['2026/0009', 'escrito', 'Demanda presentada por LexNET', 'Demanda de nulidad de cláusulas presentada y admitida a trámite.', 1, -20, 'Pablo Roche'],
    ['2026/0012', 'correo', 'Correo a Moda Paseo requiriendo rentas', 'Último requerimiento antes del lanzamiento.', 0, -3, 'Marta Iglesias'],
    ['2026/0005', 'nota', 'Riesgo fiscal interno', 'Si la AEAT confirma la liquidación, valorar recurso económico-administrativo y suspensión.', 0, -7, 'Marta Iglesias'],
    ['2026/0013', 'llamada', 'Jorge confirma que no conducía él', 'Aportará parte de trabajo de esa ruta como prueba.', 1, -2, 'Pablo Roche'],
    ['2026/0007', 'notificacion', 'Admisión del monitorio', 'El juzgado mercantil admite la petición y requiere de pago a Recambios Vega.', 1, -15, 'Marta Iglesias'],
    ['2026/0010', 'reunion', 'Primera reunión con Antonio', 'Explicado el procedimiento de delito leve y la opción de conformidad.', 1, -6, 'Pablo Roche'],
  ];
  for (const [code, type, title, body, visible, off, author] of events) {
    const row = { ...base(), case_id: K[code], client_id: caseClient[code], type, title, body,
      visible_client: visible, author };
    row.created_at = ts(off); row.updated_at = ts(off);
    await ins('events', row);
  }

  const messages = [
    ['Elena Prieto Márquez', '2026/0014', 'whatsapp', 'in', 'Hola Pablo, ¿mañana tengo que llevar algo más aparte del DNI?', 0, -0.2],
    ['Elena Prieto Márquez', '2026/0014', 'whatsapp', 'out', 'Hola Elena, trae también las tres últimas nóminas si las tienes a mano. Nos vemos a las 9:30 en la puerta del juzgado.', 1, -0.1],
    ['Carmen Delgado Ortiz', '2026/0011', 'portal', 'in', 'He subido el calendario escolar de los niños al portal, por si sirve para el informe.', 0, -1],
    ['Jorge Navarro León', '2026/0013', 'correo', 'in', 'Adjunto el parte de ruta del día de la sanción. Yo estaba en Córdoba, no en Sevilla.', 0, -2],
    ['Inversiones Aljarafe S.A.', '2026/0012', 'correo', 'out', 'Les confirmamos que el lanzamiento sigue señalado y que no consta consignación de rentas.', 1, -3],
    ['Lucía Fernández Cano', '2026/0009', 'portal', 'in', '¿Cuánto tardaría el banco en devolverme lo de la cláusula suelo si ganamos?', 1, -5],
    ['Mesón El Azahar S.L.', '2026/0005', 'whatsapp', 'in', 'Marta, ¿habéis podido mirar lo del recurso de Hacienda?', 0, -1],
  ];
  for (const [client, code, channel, direction, body, isRead, off] of messages) {
    const row = { ...base(), client_id: C[client], case_id: K[code], channel, direction, body, is_read: isRead };
    row.created_at = ts(off, 12); row.updated_at = row.created_at;
    await ins('messages', row);
  }

  const timeEntries = [
    ['2026/0014', 'Redacción de la demanda de despido', 150, 90],
    ['2026/0014', 'Preparación de la vista y prueba documental', 95, 90],
    ['2026/0011', 'Reunión con clienta y psicóloga', 60, 85],
    ['2026/0009', 'Estudio de escritura y cálculo de cantidades', 120, 90],
    ['2026/0012', 'Demanda de desahucio y requerimiento previo', 110, 95],
    ['2026/0005', 'Alegaciones a la propuesta de liquidación', 180, 95],
    ['2026/0007', 'Petición de monitorio', 70, 85],
  ];
  for (const [code, description, minutes, rate] of timeEntries) {
    await ins('time_entries', { ...base(), case_id: K[code], description, minutes, rate,
      billable: 1, amount: Math.round(minutes / 60 * rate * 100) / 100 });
  }

  // Documentos seed: ficheros .txt reales descargables
  const hearing = fmtDateEs(d(21));
  const hearingShort = d(21).split('-').reverse().join('/');
  const docs = [
    ['2026/0014', 'Demanda de despido - Elena Prieto.txt', 'demanda', 1,
      `DEMANDA POR DESPIDO IMPROCEDENTE\n\nAl Juzgado de lo Social nº 4 de Sevilla.\n\nDoña Elena Prieto Márquez, con DNI 28765432X, comparece y dice:\n\nPRIMERO. Que prestó servicios para Distribuciones Sur S.A. desde hace seis años, con categoría de administrativa y salario de 1.650 euros mensuales.\n\nSEGUNDO. Que con fecha ${fmtDateEs(d(-52))} la empresa le entregó carta de despido disciplinario sin concreción de los hechos imputados.\n\nSUPLICO AL JUZGADO que declare la improcedencia del despido y condene a la empresa a readmitirla o a abonarle una indemnización de 18.450 euros, más los salarios de tramitación que procedan.\n\nEn Sevilla, a ${fmtDateEs(d(-46))}.`],
    ['2026/0014', 'Notificación de señalamiento.txt', 'notificación', 1,
      `NOTIFICACIÓN DEL JUZGADO DE LO SOCIAL Nº 4 DE SEVILLA\n\nAutos 812/2026. Despido de Elena Prieto Márquez contra Distribuciones Sur S.A.\n\nSe le notifica que se ha señalado audiencia de conciliación y juicio para el ${hearing} (${hearingShort}) a las 10:00 horas, en la sala 4 de este juzgado.\n\nDeberá comparecer con la documentación original que pretenda hacer valer. El plazo para aportar prueba documental adicional vence el ${d(14).split('-').reverse().join('/')}.\n\nEn Sevilla, a ${fmtDateEs(d(-12))}. La Letrada de la Administración de Justicia.`],
    ['2026/0014', 'Resumen de nóminas Elena Prieto.txt', 'nómina', 0,
      `RESUMEN DE NÓMINAS - ELENA PRIETO MÁRQUEZ\n\nSalario base: 1.320 euros. Complementos: 330 euros. Total devengado mensual: 1.650 euros.\nDeducciones: Seguridad Social 105 euros, IRPF 165 euros. Líquido a percibir: 1.380 euros.\n\nAntigüedad reconocida: 6 años. Categoría: administrativa grupo II.\nHoras extraordinarias no abonadas estimadas: 3.960 euros en el último año.`],
    ['2026/0014', 'Hoja de encargo - Despido Elena Prieto.txt', 'hoja de encargo', 1,
      `HOJA DE ENCARGO PROFESIONAL\n\nCliente: Elena Prieto Márquez (DNI 28765432X).\nAsunto: demanda por despido improcedente contra Distribuciones Sur S.A.\n\nHonorarios estimados: 1.200 euros más IVA, con provisión de fondos inicial de 800 euros.\nEl cliente autoriza al despacho a actuar en su nombre ante el Juzgado de lo Social nº 4 de Sevilla.\n\nFirmado en Sevilla, a ${fmtDateEs(d(-46))}.`],
    ['2026/0012', 'Contrato de arrendamiento local Sierpes.txt', 'contrato', 0,
      `CONTRATO DE ARRENDAMIENTO DE LOCAL COMERCIAL\n\nArrendadora: Inversiones Aljarafe S.A. Arrendataria: Moda Paseo S.L.\nLocal en calle Sierpes de Sevilla. Renta mensual: 4.450 euros más IVA.\n\nCLÁUSULA QUINTA. La falta de pago de dos mensualidades faculta a la arrendadora para resolver el contrato y reclamar las rentas debidas, que a fecha de hoy ascienden a 26.700 euros.\n\nEn Sevilla, a ${fmtDateEs(d(-400))}.`],
    ['2026/0009', 'Reclamación previa al banco.txt', 'escrito', 1,
      `RECLAMACIÓN PREVIA - CLÁUSULAS ABUSIVAS\n\nA la atención de Banco Meridional S.A.\n\nDoña Lucía Fernández Cano solicita la nulidad de la cláusula suelo de su préstamo hipotecario y la devolución de 9.200 euros indebidamente cobrados, más los gastos de constitución de 1.150 euros.\n\nSe concede un plazo de respuesta hasta el ${d(10).split('-').reverse().join('/')} antes de acudir a la vía judicial.\n\nEn Alcalá de Guadaíra, a ${fmtDateEs(d(-38))}.`],
    ['2026/0011', 'Propuesta de convenio regulador.txt', 'escrito', 1,
      `PROPUESTA DE MODIFICACIÓN DE MEDIDAS\n\nDoña Carmen Delgado Ortiz propone custodia compartida de los dos menores por semanas alternas, con entrega los lunes a la salida del colegio.\n\nPensión alimenticia propuesta: 180 euros mensuales por menor, actualizable según IPC.\nGastos extraordinarios al 50 % entre ambos progenitores.\n\nEn Mairena del Aljarafe, a ${fmtDateEs(d(-30))}.`],
    ['2026/0005', 'Propuesta de liquidación AEAT.txt', 'notificación', 0,
      `PROPUESTA DE LIQUIDACIÓN - AGENCIA TRIBUTARIA\n\nContribuyente: Mesón El Azahar S.L. (B41665544). Ejercicio 2024, IVA.\n\nSe propone una liquidación de 12.750 euros por cuotas no ingresadas, más intereses de demora de 640 euros.\nEl plazo para presentar alegaciones vence el ${d(20).split('-').reverse().join('/')}.\n\nEn Sevilla, a ${fmtDateEs(d(-64))}.`],
  ];
  const uploadsDir = path.join(dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  for (const [code, name, category, visible, content] of docs) {
    const stored = `${uuid()}.txt`;
    fs.writeFileSync(path.join(uploadsDir, stored), content, 'utf8');
    const analysis = analyzeText(content, { name, mime: 'text/plain', size: Buffer.byteLength(content) });
    await ins('documents', { ...base(), name, stored_name: stored, mime: 'text/plain',
      size: Buffer.byteLength(content), category, visible_client: visible,
      client_id: caseClient[code], case_id: K[code], summary: analysis.summary, extracted_text: content });
  }
  return true;
}
