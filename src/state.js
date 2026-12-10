// Estado en memoria, utilidades, definición de campos y cálculos derivados.
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad = n => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) };
export const fmt = d => d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—';
export const fmtTs = t => { if (!t) return ''; const d = new Date(t); return isNaN(d) ? String(t) : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}` };
export const pd = d => { const [y, m, dd] = String(d).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, dd) };
export const aammdd = d => d ? d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10) : '';
export const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\./g, '');
export const age = (nac, at) => { if (!nac) return ''; const a = pd(nac), b = at ? pd(at) : new Date(); let y = b.getFullYear() - a.getFullYear(); if (b.getMonth() < a.getMonth() || (b.getMonth() == a.getMonth() && b.getDate() < a.getDate())) y--; return y };
export const dec = v => v === '' || v == null ? '—' : String(v).replace('.', ',');
export const months = (a, b) => Math.floor((pd(b) - pd(a)) / 864e5 / 30.4375);
let uid = 1; export const tmpId = () => 'nuevo' + (uid++);

export const TIPOS = { rfg: 'Retinografía', eco: 'Ecografía', oct: 'OCT', foto: 'Foto clínica', ubm: 'UBM', otro: 'Otro' };
export const SN = ['Sin dato', 'Sí', 'No'];
export const PERDIDO = 'Fin de seguimiento';
export const EVT = ['Recidiva', 'Metástasis', 'Enucleación', 'Retinopatía por radiación', 'Fallecimiento', PERDIDO];
/* Diagnósticos de la lesión. Los cinco últimos se agregaron en 12-2026 (antes no se importaban de Access). */
export const DX = ['Melanoma', 'Nevus', 'Nevus gigante', 'Melanocitoma', 'Hemangioma', 'Hemangioblastoma (VHL)', 'Tumor vasoproliferativo', 'Melanoma (dudoso)', 'Nevus (dudoso)'];
export const NV = '<span class="chip">nuevo</span>';

// P: pacientes con sus registros. S: estado de la interfaz.
export const P = [];
export const S = {
  me: null, users: [], config: {}, dropbox: null, cargado: false,
  page: 0, st: { by: 'dx', pie: 'tr' }, recent: [], edit: null, sort: ['ult', -1], q: '', filt: 'todo',
  gfilt: 'todos', gasc: false, nw: null, cmpA: '', cmpB: '', strip: 'rfg', dupes: [], aud: {}, busy: false
};
export const DOCS = () => S.users.filter(u => u.activo).map(u => u.nombre);
export const userName = id => S.users.find(u => u.id == id)?.nombre || (id ? 'Usuario dado de baja' : 'Importación');
export const isAdmin = () => S.me?.rol == 'admin';

/* Definición de campos: [clave, etiqueta, tipo, opciones, {ro, full, req}].
   Se conservan todos los campos de Access; ro = texto original de Access, solo lectura. */
export const SP = {
  pac: [['hc', 'Número de HC', 'text', 0, { req: 1 }], ['ape', 'Apellido'], ['nom', 'Nombres'], ['dni', 'DNI'], ['nac', 'Fecha de nacimiento', 'date'], ['sexo', 'Sexo', 'sel', ['Femenino', 'Masculino', 'Sin dato']], ['iris', 'Color de iris', 'sel', ['Marrón', 'Verde', 'Celeste', 'Sin dato']], ['mail', 'Mail'], ['cobertura', 'Cobertura'], ['estado', 'Estado de la HC', 'sel', ['Confirmada', 'Pendiente']], ['obs', 'Observaciones generales', 'area', 0, { full: 1 }], ['hcOrig', 'H# C# original (Access)', 'text', 0, { ro: 1 }], ['nomOrig', 'Nombre original (Access)', 'text', 0, { ro: 1 }], ['irisOrig', 'Color original (Access)', 'text', 0, { ro: 1 }]],
  les: [['ojo', 'Ojo afectado', 'sel', ['OD', 'OI', 'AO']], ['dx', 'Diagnóstico', 'sel', DX], ['loc', 'Localización', 'sel', ['Coroides', 'Cuerpo ciliar', 'Iris', 'Retina', 'Nervio óptico']], ['merid', 'Meridiano'], ['fdx', 'Fecha de diagnóstico', 'date'], ['medico', 'Médico tratante', 'sel', DOCS], ['meridOrig', 'Meridiano original (Access)', 'text', 0, { ro: 1 }], ['motivoOrig', 'Motivo de cirugía (texto original)', 'area', 0, { ro: 1, full: 1 }]],
  trat: [['fecha', 'Fecha', 'date'], ['tipo', 'Tipo normalizado', 'sel', ['Placa I125', 'Placa Co60', 'TTT', 'Enucleación', 'PAAF', 'SA (sutura ajustable)', 'Otro']], ['proc', 'Cirugía (texto original)'], ['ojo', 'Ojo', 'sel', ['OD', 'OI', 'AO', 'Sin dato']], ['ojoOrig', 'Ojo original', 'text', 0, { ro: 1 }], ['deriv', 'Derivante (Origen)'], ['edad', 'Edad al tratamiento'], ['avIni', 'AV inicial'], ['avMax', 'AV máxima'], ['ttt', 'Sesiones TTT'], ['paaf', 'PAAF (texto)'], ['paafTipo', 'PAAF tipo celular', 'sel', ['', 'Fusiforme', 'Epitelioide', 'Mixto', 'No concluyente']], ['indEnucl', 'Indic Enucl'], ['result', 'Result'], ['complic', 'Complic', 'area'], ['observ', 'Observ', 'area'], ['idAccess', 'Id Access', 'text', 0, { ro: 1 }]],
  placa: [['isotopo', 'Isótopo', 'sel', ['', 'I-125', 'Co-60', 'Otro']], ['diam', 'Diámetro de placa (mm)', 'num'], ['modelo', 'Modelo de placa'], ['dApex', 'Dosis en ápex (Gy)', 'num'], ['dEsc', 'Dosis en esclera (Gy)', 'num'], ['horas', 'Tiempo de implante (h)', 'num'], ['fRetiro', 'Fecha de retiro', 'date'], ['fisico', 'Físico responsable']],
  med: [['fecha', 'Fecha', 'date'], ['alt', 'Altura (mm)', 'num'], ['bmay', 'Base mayor (mm)', 'num'], ['bmen', 'Base menor (mm)', 'num'], ['dno', 'Distancia al NO (mm)', 'num'], ['fuente', 'Fuente', 'sel', ['Tratamiento · inicial', 'Tratamiento · último control', 'Ecografía (extraída)', 'Carga manual']], ['texto', 'Texto de origen', 'area', 0, { ro: 1, full: 1 }]],
  eco: [['fecha', 'Fecha', 'date'], ['ojo', 'Ojo', 'sel', ['OD', 'OI', 'AO', 'Sin dato']], ['dr', 'Médico o derivante (Dr#)'], ['codOrig', 'Códigos'], ['primera', 'Primera ecografía', 'chk'], ['obs', 'Observaciones'], ['informe', 'Informe completo (Descripción)', 'area', 0, { full: 1 }], ['ojoOrig', 'Ojo original', 'text', 0, { ro: 1 }], ['idAccess', 'Id Access', 'text', 0, { ro: 1 }]],
  fr: [['frPn', 'Pigmento naranja', 'sel', SN], ['frLsr', 'Líquido subretinal', 'sel', SN], ['frGrosor', 'Espesor mayor a 2 mm', 'sel', SN], ['frSint', 'Síntomas', 'sel', SN], ['frNo', 'Margen a 3 mm o menos del nervio óptico', 'sel', SN]],
  sist: [['fecha', 'Fecha', 'date'], ['estudio', 'Estudio', 'sel', ['Ecografía hepática', 'RM de abdomen', 'TC de tórax y abdomen', 'Hepatograma', 'PET-TC', 'Orden hepatograma + ecografía hepática', 'Otro']], ['resultado', 'Resultado', 'sel', ['Sin dato', 'Normal', 'Dudoso', 'Patológico']], ['detalle', 'Detalle'], ['prox', 'Próximo estudio', 'date']],
  hal: [['reflect', 'Reflectividad interna', 'sel', ['Sin dato', 'Baja', 'Media', 'Alta']], ['excav', 'Excavación coroidea', 'sel', SN], ['dr', 'Desprendimiento de retina', 'sel', SN], ['extra', 'Extensión extraescleral', 'sel', SN], ['forma', 'Forma', 'sel', ['Sin dato', 'Domo', 'Hongo', 'Plana o difusa']]],
  ev: [['tipo', 'Evento', 'sel', EVT], ['val', 'Estado', 'sel', SN], ['fecha', 'Fecha', 'date'], ['detalle', 'Detalle (grado, causa, sitio)'], ['orig', 'Texto original (Access)', 'text', 0, { ro: 1 }]],
  cons1: [['fecha', 'Fecha de consulta', 'date'], ['medico', 'Médico', 'sel', DOCS], ['ojo', 'Ojo controlado', 'sel', ['OD', 'OI', 'AO']]],
  eyes: [['av', 'Agudeza visual'], ['pio', 'PIO (mmHg)'], ['bio', 'Biomicroscopía'], ['fo', 'Fondo de ojo'], ['eco', 'Ecografía'], ['oct', 'OCT']],
  cons2: [['trat', 'Tratamientos realizados', 'area'], ['complic', 'Complicaciones', 'area'], ['obs', 'Observaciones', 'area'], ['conducta', 'Conducta médica', 'area'], ['prox', 'Próximo control', 'date']]
};
export const LABEL = k => Object.values(SP).flat().find(f => f[0] == k)?.[1] || SP.eyes.find(f => k == f[0] + 'Od' || k == f[0] + 'Oi')?.[1] || k;

export const P_ = id => P.find(p => p.id == id);
export const full = p => `${p.ape}, ${p.nom}`;
export const lesTxt = l => [l.dx, l.loc ? 'de ' + l.loc.toLowerCase() : '', l.ojo].filter(Boolean).join(' ');
export const lesion = p => p.les.filter(l => !l.anulado)[0] || p.les[0] || {};
export const href = (p, tab) => `#p/${p.id || p}/${tab}`;
export const vivos = a => a.filter(o => !o.anulado && !o._new);
export const lastDate = p => [...vivos(p.cons).map(c => c.fecha), ...vivos(p.ecos).map(e => e.fecha), ...vivos(p.trats).map(t => t.fecha)].filter(Boolean).sort().pop() || '';
export const firstTrat = p => vivos(p.trats).map(t => t.fecha).filter(Boolean).sort()[0];

/* ---------- derivados: COMS, crecimiento, alertas ---------- */
export const vm = p => p.meds.filter(m => m.valid && !m.desc && !m.anulado && !m._new && m.alt !== '' && m.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha));
export const vmAll = p => p.meds.filter(m => m.valid && !m.desc && !m.anulado && !m._new && m.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha));
export function coms(m) {
  const a = parseFloat(m?.alt), b = parseFloat(m?.bmay), d = parseFloat(m?.dno); if (isNaN(a)) return '';
  if (a > 10 || b > 16 || (a > 8 && d < 2)) return 'Grande'; if (a > 3) return 'Mediano'; if (a >= 2.5) return 'Pequeño o mediano';
  if (a >= 1 && (isNaN(b) || b >= 5)) return 'Pequeño'; return 'Menor a pequeño'
}
export const comsOf = (p, m) => m && lesion(p).dx == 'Melanoma' && lesion(p).loc != 'Iris' ? coms(m) : '';
/* Lesión melanocítica (melanoma o nevus, también dudosos y nevus gigante) o sin diagnóstico todavía.
   En los otros tumores (hemangioma, hemangioblastoma, vasoproliferativo, melanocitoma) no se muestran
   COMS, factores de riesgo, hallazgos ecográficos de melanoma ni vigilancia de metástasis. */
export const melanocitico = l => !l?.dx || /^(Melanoma|Nevus)/.test(l.dx);
export const frCount = l => SP.fr.filter(f => l[f[0]] == 'Sí').length;
export const evOf = (p, t) => p.evs.find(e => e.tipo == t && !e.anulado);
export const isYes = (p, t) => evOf(p, t)?.val == 'Sí';
/* Crecimiento: la última altura validada supera a la anterior en 0,5 mm o más.
   No alerta en los primeros 6 meses después de una placa (aumento esperable post braquiterapia). */
export function growth(p) {
  if (isYes(p, 'Enucleación')) return null; const v = vm(p); if (v.length < 2) return null;
  const a = v[v.length - 2], b = v[v.length - 1], d = +b.alt - +a.alt; if (d < .5) return null;
  const t = vivos(p.trats).filter(t => /^Placa/.test(t.tipo)).map(t => t.fecha).filter(f => f && f <= b.fecha).sort().pop();
  if (t && months(t, b.fecha) < 6) return null;
  return { a, b, d }
}
export function alerts(p) {
  // solo pacientes en seguimiento: con algún registro en los últimos 3 años (los históricos de Access no alertan)
  const out = [], ld0 = lastDate(p); if (isYes(p, 'Fallecimiento') || isYes(p, PERDIDO) || isYes(p, 'Pérdida de seguimiento') || !ld0 || months(ld0, today()) >= 36) return out; const g = growth(p);
  if (g) out.push({ c: 'co', tab: 'graficos', t: `Altura subió ${dec(g.d.toFixed(1))} mm entre ${fmt(g.a.fecha)} y ${fmt(g.b.fecha)}` });
  const ld = lastDate(p), cp = vivos(p.cons).filter(c => c.prox).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  if (cp && cp.prox < today() && ld < cp.prox) out.push({ c: 'am', tab: 'evoluciones', t: `Control vencido el ${fmt(cp.prox)}` });
  else if (ld && months(ld, today()) >= 12) out.push({ c: 'am', tab: 'evoluciones', t: `Sin registros desde ${fmt(ld)}` });
  const ss = vivos(p.sist), sp = ss.filter(x => x.prox).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
  if (sp && sp.prox < today() && !ss.some(x => x.fecha >= sp.prox)) out.push({ c: 'am', tab: 'diagnostico', t: `Estudio sistémico vencido el ${fmt(sp.prox)}` });
  return out
}
export const avNum = t => { t = String(t || '').trim(); let m = t.match(/^(\d+)\s*\/\s*(\d+)/); if (m) return +m[2] ? +m[1] / +m[2] : null; m = t.match(/^(\d+(?:[.,]\d+)?)/); if (!m) return null; const v = +m[1].replace(',', '.'); return v <= 2 ? v : null };
export const med_ = a => { a = a.filter(x => x !== '' && x != null && !isNaN(x)).map(Number).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 };

/* ---------- nombres de archivo ---------- */
export const imgName = (p, im) => `${p.hc} - ${p.ape}, ${p.nom.split(' ')[0]} ${aammdd(im.fecha)} ml ${im.tipo} ${String(im.ojo || '').toLowerCase()}`.trim().replace(/[\\/:*?"<>|]/g, ' ') + (im.ext || '.jpg');
export const imgFolder = im => im.tipo == 'oct' ? S.config.carpeta_oct : S.config.carpeta_imagenes;
export const recLabel = (p, v) => { if (!v) return 'Sin vincular'; const [k, id] = v.split(':'); const o = (k == 'cons' ? p.cons : k == 'eco' ? p.ecos : p.trats).find(x => x.id == id); return o ? ({ cons: 'Consulta', eco: 'Ecografía', trat: 'Tratamiento' }[k]) + ' ' + fmt(o.fecha) : 'Sin vincular' };

/* Propone fecha, tipo y ojo a partir del nombre del archivo ("240315 rfg od"). */
export function parseName(name, lastModified) {
  const nm = name.toLowerCase(), ext = (nm.match(/\.[^.]+$/) || [''])[0];
  const m = nm.match(/(?:^|\D)(\d{2})(\d{2})(\d{2})(?:\D|$)/); let fecha = '', fechaArchivo = false;
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) fecha = (+m[1] >= 90 ? '19' : '20') + m[1] + '-' + m[2] + '-' + m[3];
  if (!fecha && lastModified) { const d = new Date(lastModified); if (!isNaN(d)) { fecha = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); fechaArchivo = true } }
  const eco = /(^|[^a-z])(right|left)([^a-z]|$)/.test(nm); // exportación del ecógrafo: Apellido_Nombre_Right (2).jpg
  const tipo = Object.keys(TIPOS).find(k => new RegExp('\\b' + k + '\\b').test(nm)) || (eco || /b.?scan|ecograf/.test(nm) ? 'eco' : /retino|fondo/.test(nm) ? 'rfg' : 'foto');
  const ojo = /\bod\b/.test(nm) || /(^|[^a-z])right([^a-z]|$)/.test(nm) ? 'OD' : /\boi\b/.test(nm) || /(^|[^a-z])left([^a-z]|$)/.test(nm) ? 'OI' : /\bao\b/.test(nm) ? 'AO' : '';
  return { ext, fecha, fechaArchivo, tipo, ojo }
}
