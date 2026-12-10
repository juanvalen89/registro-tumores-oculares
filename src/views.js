// Pantallas: inicio, ficha del paciente (pestañas), revisión. Los gráficos se dibujan en SVG.
import { $, esc, fmt, pd, today, dec, months, age, norm, P, S, SP, TIPOS, EVT, PERDIDO, NV, DOCS, isAdmin, full, lesion, lesTxt, href, vivos, lastDate, firstTrat, vm, vmAll, comsOf, frCount, melanocitico, evOf, growth, alerts, avNum, imgName, imgFolder, recLabel, P_ } from './state.js';
import { ordenDue, sinPrepaga } from './orden.js';
import { thumbOf } from './db.js';

/* ---------- formularios genéricos ---------- */
const val = (o, k) => o?.[k] ?? '';
export function fld(f, v, idp) {
  const [k, l, t = 'text', o, fl = {}] = f, id = idp + '-' + k, ro = fl.ro ? ' readonly' : '', cl = 'fld' + (fl.full ? ' full' : '') + (t == 'chk' ? ' chk' : '');
  if (t == 'chk') return `<div class="${cl}"><label><input type="checkbox" id="${id}" ${v ? 'checked' : ''}>${esc(l)}</label></div>`;
  let c; if (t == 'sel') { let op = typeof o == 'function' ? o() : o; if (v !== '' && v != null && !op.includes(v)) op = [v, ...op];
    // sin valor guardado: "Elegí…" en blanco, nunca la primera opción (no se inventan datos)
    const ph = (v === '' || v == null) && !op.includes('') ? '<option value="" selected>Elegí…</option>' : '';
    c = `<select id="${id}">${ph}${op.map(x => `<option value="${esc(x)}" ${x == v ? 'selected' : ''}>${esc(x) || 'Sin dato'}</option>`).join('')}</select>` }
  else if (t == 'area') c = `<textarea id="${id}"${ro}>${esc(v)}</textarea>`;
  else c = `<input id="${id}" type="${t == 'num' ? 'text' : t}" ${t == 'num' ? 'inputmode="decimal"' : ''} value="${esc(t == 'num' ? String(v ?? '').replace('.', ',') : v)}"${ro}>`;
  return `<div class="${cl}"><label for="${id}">${esc(l)}${fl.req ? ' *' : ''}${fl.ro ? ' · solo lectura' : ''}</label>${c}</div>`
}
export const form = (sp, o, idp) => `<div class="fg">${sp.map(f => fld(f, val(o, f[0]), idp)).join('')}</div>`;
export function readF(sp, idp) { const o = {}; for (const f of sp) { if (f[4]?.ro) continue; const el = document.getElementById(idp + '-' + f[0]); if (el) o[f[0]] = el.type == 'checkbox' ? el.checked : el.value.trim() } return o }
export const dl = (sp, o) => `<div class="dl">${sp.map(([k, l, t, _, fl = {}]) => { let v = val(o, k); if (t == 'date') v = v ? fmt(v) : ''; if (t == 'chk') v = v ? 'Sí' : 'No'; if (t == 'num') v = v === '' ? '' : dec(v); return `<div class="${fl.full ? 'full' : ''}"><span>${esc(l)}</span>${fl.ro ? `<span class="orig">${esc(v) || '—'}</span>` : `<b>${esc(v) || '—'}</b>`}</div>` }).join('')}</div>`;
export const editBar = (kind, id, extra = '') => `<div class="row"><button class="btn pri" data-act="save" data-k="${kind}" data-id="${id}">Guardar</button><button class="btn" data-act="cancel">Cancelar</button><span class="sp"></span>${extra}</div>`;

/* ---------- imágenes ---------- */
const ISIMG = /^\.(jpe?g|png|gif|webp|bmp|tiff?|heic)$/i;
export function art(im, big) {
  if (im.src) return `<img src="${esc(im.src)}" alt="">`;
  if (im.ext && !ISIMG.test(im.ext)) return `<span class="fileic">${esc(im.ext.slice(1).toUpperCase())}</span>`;
  if (!im.dropboxId) return `<span class="fileic">Archivo</span>`;
  const t = thumbOf(im.dropboxId);
  if (t === null) return `<span class="fileic">Sin vista previa</span>`;
  return `<img ${t ? `src="${t}"` : ''} data-dbx="${esc(im.dropboxId)}" ${big ? 'data-full="1"' : ''} alt="${esc(TIPOS[im.tipo] || 'Imagen')} ${esc(im.ojo || '')} ${fmt(im.fecha)}">`
}
export const thumb = (p, im, small) => `<button class="thumb" data-act="lb" data-p="${p.id}" data-i="${im.id}"><span class="im">${art(im)}</span>${small ? '' : `<span class="cap"><b>${esc(TIPOS[im.tipo] || im.tipo)}</b> ${esc(im.ojo || '')} · ${fmt(im.fecha)}<br><span class="mut">${esc(recLabel(p, im.vinc))}</span></span>`}</button>`;
export const linkOpts = (p, v) => [['', 'Sin vincular'], ...vivos(p.cons).map(c => ['cons:' + c.id, 'Consulta ' + fmt(c.fecha)]), ...vivos(p.ecos).map(e => ['eco:' + e.id, 'Ecografía ' + fmt(e.fecha)]), ...vivos(p.trats).map(t => ['trat:' + t.id, 'Tratamiento ' + fmt(t.fecha)])].map(([k, l]) => `<option value="${k}" ${k == v ? 'selected' : ''}>${esc(l)}</option>`).join('');
export const dbxWarn = () => S.dropbox?.conectado ? '' : `<div class="warn"><b>Dropbox no está conectado.</b> ${esc(S.dropbox?.error || '')} Las fichas funcionan igual, pero no se pueden ver ni subir imágenes hasta conectarlo.${isAdmin() ? ' <button class="btn sm pri" data-act="dbxconnect">Conectar Dropbox</button>' : ''}</div>`;

export function upRows(ctx, p) {
  return ctx.files.map((f, i) => {
    const nm = p && !f.existing ? imgName(p, f) : ''; return `<div class="up"><div class="im">${f.existing ? art({ dropboxId: f.existing.id, ext: f.ext }) : f.src ? `<img src="${esc(f.src)}" alt="">` : esc((f.ext || '.?').slice(1).toUpperCase())}</div><div>
 <p style="margin:0 0 6px"><b>${esc(f.orig)}</b>${f.existing ? ' <span class="chip gr">ya está en Dropbox</span>' : ''}${f.dup ? ` <span class="chip co">ya existe: misma huella que ${esc(f.dup)}</span>` : ''}${f.err ? ` <span class="chip co">${esc(f.err)}</span>` : ''}${f.porNombre ? ' <span class="chip am">encontrado por nombre, sin HC: confirmá que sea este paciente</span>' : ''}${f.fechaArchivo ? ' <span class="chip am">fecha del archivo: verificala con la que figura en la imagen</span>' : ''}</p>
 <div class="fg"><div class="fld"><label for="up-${i}-tipo">Tipo de estudio</label><select id="up-${i}-tipo" data-up="${i}" data-f="tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${k == f.tipo ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
 <div class="fld"><label for="up-${i}-fecha">Fecha del estudio</label><input type="date" id="up-${i}-fecha" data-up="${i}" data-f="fecha" value="${esc(f.fecha)}"></div>
 <div class="fld"><label for="up-${i}-ojo">Ojo</label><select id="up-${i}-ojo" data-up="${i}" data-f="ojo">${['OD', 'OI', 'AO', ''].map(o => `<option value="${o}" ${o == f.ojo ? 'selected' : ''}>${o || 'Sin dato'}</option>`).join('')}</select></div>
 ${p && ctx.link ? `<div class="fld"><label for="up-${i}-vinc">Vincular a</label><select id="up-${i}-vinc" data-up="${i}" data-f="vinc">${linkOpts(p, f.vinc)}</select></div>` : ''}</div>
 ${f.existing ? `<p class="note">Archivo en Dropbox: <code>${esc(f.existing.path)}</code>. Se vincula sin moverlo ni copiarlo.</p>` : nm ? `<p class="note">Se guarda en Dropbox como <code>${esc(imgFolder(f) + '/' + nm)}</code></p>` : ''}<button class="btn sm ghost" data-act="uprm" data-i="${i}">Quitar</button></div></div>`
  }).join('')
}
export function uploader(ctx, p, btnLabel) {
  return `<div class="drop" id="drop"><p style="margin:0 0 10px"><b>Arrastrá fotos, ecografías, OCT o retinografías</b></p><label class="btn" for="upf">Elegir archivos</label><input id="upf" type="file" multiple accept="image/*,.pdf" hidden>
 <p class="note">La app propone fecha, tipo y ojo desde el nombre del archivo (por ejemplo <code>240315 rfg od</code>) y compara la huella de cada archivo para no duplicar.</p></div>
 <div id="uprows">${upRows(ctx, p)}</div>${ctx.msg ? `<div class="${ctx.msgc || 'note'}">${esc(ctx.msg)}</div>` : ''}${ctx.files.length && btnLabel ? `<div class="row" style="margin-top:12px"><button class="btn pri" data-act="upok">${btnLabel}</button></div>` : ''}`
}

/* ---------- inicio ---------- */
export function vHome() {
  const q = norm(S.q), qd = q.replace(/\D/g, '');
  // cada palabra buscada tiene que aparecer (en cualquier orden, sin importar comas ni acentos): "diaz ramiro" encuentra "DIAZ, Ramiro Ariel"
  const toks = q.replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter(Boolean);
  let rows = P.filter(p => { if (!q) return true; const h = norm([p.hc, full(p), p.dni, p.nomOrig, p.hcOrig, lesion(p).dx, lesion(p).loc].join(' ')).replace(/[^a-z0-9ñ ]/g, ' '); return toks.every(t => h.includes(t)) || (qd.length > 3 && norm(p.dni).replace(/\D/g, '').includes(qd)) });
  const key = { hc: p => p.hc, nom: full, dni: p => p.dni, dx: p => (lesion(p).dx || '') + (lesion(p).loc || ''), ojo: p => lesion(p).ojo || '', ult: lastDate, med: p => lesion(p).medico || '' }[S.sort[0]];
  rows.sort((a, b) => String(key(a)).localeCompare(String(key(b)), 'es', { numeric: S.sort[0] == 'hc' }) * S.sort[1]);
  const PG = 50, pages = Math.max(1, Math.ceil(rows.length / PG)); if ((S.page || 0) >= pages) S.page = pages - 1; const pgRows = rows.slice((S.page || 0) * PG, ((S.page || 0) + 1) * PG);
  const pager = pages > 1 ? `<div class="row" style="margin-top:12px"><button class="btn sm" data-act="pg" data-d="-1" ${S.page ? '' : 'disabled'}>← Anteriores</button><span class="mut sm-t">${S.page * PG + 1}–${Math.min(rows.length, (S.page + 1) * PG)} de ${rows.length}</span><button class="btn sm" data-act="pg" data-d="1" ${S.page < pages - 1 ? '' : 'disabled'}>Siguientes →</button></div>` : '';
  const th = (k, l) => `<th data-sort="${k}" aria-sort="${S.sort[0] == k ? (S.sort[1] > 0 ? 'ascending' : 'descending') : 'none'}">${l}${S.sort[0] == k ? (S.sort[1] > 0 ? ' ↑' : ' ↓') : ''}</th>`;
  const recCons = P.flatMap(p => vivos(p.cons).filter(c => !c.hist).map(c => ({ p, c }))).sort((a, b) => b.c.fecha.localeCompare(a.c.fecha)).slice(0, 6);
  const prox = P.flatMap(p => vivos(p.cons).filter(c => c.prox && c.prox >= today()).map(c => ({ p, c }))).sort((a, b) => a.c.prox.localeCompare(b.c.prox));
  const al = P.map(p => ({ p, as: alerts(p) })).filter(x => x.as.length).sort((x, y) => (x.as.some(a => a.c == 'co') ? 0 : 1) - (y.as.some(a => a.c == 'co') ? 0 : 1));
  const alN = S.alMore || 8;
  const alCard = `<div class="card"><h2>Alertas de seguimiento ${al.length ? `<span class="chip co">${al.length}</span>` : ''}</h2>${al.slice(0, alN).map(({ p, as }) => `<div class="li" style="display:grid;grid-template-columns:auto minmax(0,1fr)"><span class="d">${esc(p.hc)}</span><span><a href="${href(p, as[0].tab)}" style="color:inherit;text-decoration:none"><b>${esc(full(p))}</b></a>${as.map(a => `<br><a href="${href(p, a.tab)}" class="chip ${a.c}" style="white-space:normal;text-decoration:none">${esc(a.t)}</a>`).join('')}<br><button class="btn sm" style="margin-top:6px" data-act="perdido" data-p="${p.id}" title="Deja de alertar. Se registra como evento y se puede revertir en Diagnóstico › Eventos.">Quitar alertas…</button></span></div>`).join('') || '<p class="mut">Sin alertas.</p>'}${al.length > alN ? `<div class="row" style="margin-top:8px"><span class="mut sm-t">y ${al.length - alN} más</span><button class="btn sm" data-act="almore">Ver más</button></div>` : ''}</div>`;
  const od = P.map(p => ({ p, d: ordenDue(p) })).filter(x => x.d).sort((x, y) => x.d.base.localeCompare(y.d.base)), odN = S.odMore || 6;
  const odCard = `<div class="card"><h2>Órdenes semestrales ${od.length ? `<span class="chip am">${od.length}</span>` : ''}</h2><p class="mut sm-t" style="margin:0 0 6px">Hepatograma y ecografía hepática de los pacientes tratados con placa, cada 6 meses.</p>${od.slice(0, odN).map(({ p, d }) => `<div class="li" style="display:grid;grid-template-columns:auto minmax(0,1fr)"><span class="d">${esc(p.hc)}</span><span><a href="${href(p, 'diagnostico')}" style="color:inherit;text-decoration:none"><b>${esc(full(p))}</b></a><br><span class="mut sm-t">${d.nunca ? 'Sin hepatograma ni eco hepática cargados' : 'Último control sistémico: ' + fmt(d.base)}</span>${sinPrepaga(p) ? ' <span class="chip am">sin prepaga</span>' : ''}<br><button class="btn sm" style="margin-top:6px" data-act="orden" data-p="${p.id}">Armar orden…</button></span></div>`).join('') || '<p class="mut">Ninguna pendiente.</p>'}${od.length > odN ? `<div class="row" style="margin-top:8px"><span class="mut sm-t">y ${od.length - odN} más</span><span class="sp"></span><button class="btn sm" data-act="odmore">Ver más</button></div>` : ''}</div>`;
  const seen = new Set(), proxU = prox.filter(x => !seen.has(x.p.id) && seen.add(x.p.id)).slice(0, 4);
  const dxTxt = l => l.dx ? `${esc(l.dx)}${l.loc ? ' de ' + esc(l.loc.toLowerCase()) : ''}` : '<span class="mut">—</span>';
  return `<div class="row"><h1>Pacientes</h1><span class="sp"></span><a class="btn pri" href="#nuevo">+ Nuevo paciente</a></div>
  <div class="search"><input id="q" type="search" placeholder="Buscar por apellido y nombre, HC, DNI o diagnóstico" value="${esc(S.q)}" aria-label="Buscar pacientes" autocomplete="off"></div>
  <div class="home"><div><div class="card"><div class="sech"><h2>${rows.length} de ${P.length} pacientes</h2><span class="mut sm-t">Clic en un encabezado para ordenar</span></div>
  <div class="scroll"><table class="t stack"><thead><tr>${th('hc', 'HC')}${th('nom', 'Paciente')}${th('dni', 'DNI')}${th('dx', 'Diagnóstico')}${th('ojo', 'Ojo')}${th('ult', 'Último registro')}${th('med', 'Médico tratante')}</tr></thead><tbody>
  ${pgRows.map(p => { const l = lesion(p); return `<tr class="lnk" data-go="${href(p, 'evoluciones').slice(1)}" tabindex="0"><td class="nw" data-l="HC">${esc(p.hc)}${p.estado == 'Pendiente' ? ' <span class="chip am">pendiente</span>' : ''}</td><td data-l="Paciente"><b>${esc(full(p))}</b></td><td class="nw" data-l="DNI">${esc(p.dni) || '<span class="mut">—</span>'}</td><td data-l="Diagnóstico">${dxTxt(l)}</td><td data-l="Ojo">${esc(l.ojo)}</td><td class="nw" data-l="Último registro">${fmt(lastDate(p))}</td><td data-l="Médico">${esc(l.medico)}</td></tr>` }).join('') || `<tr><td colspan="7"><div class="empty">${P.length ? `Sin resultados para "${esc(S.q)}". ¿Es un paciente nuevo?` : 'Todavía no hay pacientes cargados.'} <a href="#nuevo">Darlo de alta</a></div></td></tr>`}
  </tbody></table></div>${pager}</div></div>
  <aside class="side">${alCard}${odCard}<div class="card"><h2>Últimos consultados</h2>${S.recent.map(P_).filter(Boolean).slice(0, 5).map(p => `<a class="li" href="${href(p, 'evoluciones')}"><span class="d">${esc(p.hc)}</span><span><b>${esc(full(p))}</b><br><span class="mut sm-t">${esc(lesion(p).dx)} ${esc(lesion(p).ojo)}</span></span></a>`).join('') || '<p class="mut">Todavía ninguno.</p>'}</div>
  <div class="card"><h2>Evoluciones recientes</h2>${recCons.map(({ p, c }) => `<a class="li" href="${href(p, 'evoluciones')}"><span class="d">${fmt(c.fecha)}</span><span><b>${esc(full(p))}</b><br><span class="mut sm-t">${esc(String(c.medico).split(' ')[0])} · ${esc(c.conducta || 'Consulta')}</span></span></a>`).join('') || '<p class="mut">Sin consultas cargadas.</p>'}</div>
  <div class="card"><h2>Próximos controles</h2>${proxU.map(({ p, c }) => `<a class="li" href="${href(p, 'evoluciones')}"><span class="d">${fmt(c.prox)}</span><span><b>${esc(full(p))}</b><br><span class="mut sm-t">${esc(c.conducta)}</span></span></a>`).join('') || '<p class="mut">Ninguno programado.</p>'}</div></aside></div>`
}

/* ---------- ficha ---------- */
// La ficha abre en Evoluciones (estado actual + línea de tiempo); los datos administrativos y el historial de cambios van al final.
const TABS = [['evoluciones', 'Evoluciones'], ['diagnostico', 'Diagnóstico y mediciones'], ['imagenes', 'Imágenes'], ['graficos', 'Gráficos'], ['documentacion', 'Documentación'], ['datos', 'Datos del paciente']];
export function vPat(p, tab) {
  const l = lesion(p), ft = firstTrat(p), ld = lastDate(p), evs = vivos(p.evs).filter(e => e.val == 'Sí'), m0 = vm(p)[0];
  const head = `<p class="sm-t noprint"><a href="#inicio">← Pacientes</a></p><div class="ph"><div><h1>${esc(full(p))}</h1>
   <div class="facts"><span>HC <b>${esc(p.hc)}</b></span><span>DNI <b>${esc(p.dni) || '—'}</b></span><span><b>${age(p.nac) === '' ? '—' : age(p.nac)}</b> años</span><span>${esc(p.sexo)}</span>${ft && ld ? `<span>Seguimiento <b>${months(ft, ld)}</b> meses <span class="mut">(calculado)</span></span>` : ''}</div>
   <div class="chips">${l.dx ? `<span class="chip">${esc(lesTxt(l))}</span>` : ''}${vivos(p.trats).map(t => `<span class="chip gr">${esc(t.tipo)} ${fmt(t.fecha)}</span>`).join('')}${evs.map(e => `<span class="chip ${e.tipo == PERDIDO ? 'gr' : e.tipo == 'Retinopatía por radiación' ? 'am' : 'co'}">${esc(e.tipo)}${e.detalle ? ' · ' + esc(e.detalle) : ''}</span>`).join('')}${p.estado == 'Pendiente' ? '<span class="chip am">HC pendiente</span>' : ''}${comsOf(p, m0) ? `<span class="chip gr">COMS inicial: ${esc(comsOf(p, m0).toLowerCase())}</span>` : ''}${alerts(p).map(a => `<a class="chip ${a.c}" style="text-decoration:none" href="${href(p, a.tab)}">${esc(a.t)}</a>`).join('')}</div></div>
   <div class="row"><a class="btn" href="${href(p, 'resumen')}">Resumen</a><a class="btn" href="${href(p, 'imagenes')}">Subir imágenes</a><button class="btn pri" data-act="new" data-k="cons">+ Nueva consulta</button></div></div>
   <nav class="tabs">${TABS.map(([k, n]) => `<a class="tab ${k == tab ? 'on' : ''}" href="${href(p, k)}">${n}</a>`).join('')}</nav>`;
  return head + ({ datos: tDatos, diagnostico: tDx, evoluciones: tEvo, imagenes: tImg, graficos: tGraf, documentacion: tDoc, resumen: tRes }[tab] || tEvo)(p)
}

const TAB_L = { pacientes: 'Datos del paciente', lesiones: 'Lesión', tratamientos: 'Tratamiento', ecografias: 'Ecografía', mediciones: 'Medición', consultas: 'Consulta', eventos: 'Evento', estudios_sistemicos: 'Estudio sistémico', imagenes: 'Imagen', documentos: 'Documento' };
const camel = s => s.replace(/_([a-z])/g, (m, c) => c.toUpperCase());
const TAB_SP = { pacientes: SP.pac, lesiones: [...SP.les, ...SP.fr], tratamientos: [...SP.trat, ...SP.placa], ecografias: SP.eco, mediciones: SP.med, consultas: [...SP.cons1, ...SP.cons2], eventos: SP.ev, estudios_sistemicos: SP.sist };
const COL_L = (k, tabla) => { const c = camel(k), f = (TAB_SP[tabla] || []).find(f => f[0] == c); if (f) return f[1]; const e = k.match(/^(av|pio|bio|fo|eco|oct)_(od|oi)$/); if (e) return SP.eyes.find(f => f[0] == e[1])[1] + ' ' + e[2].toUpperCase(); const h = k.match(/^hal_(\w+)$/); if (h) return SP.hal.find(f => f[0] == h[1])?.[1] || k; return ({ validada: 'Validación', descartada: 'Descarte', vinc_tipo: 'Vínculo', vinc_id: 'Vínculo', fecha: 'Fecha', tipo: 'Tipo', ojo: 'Ojo', nombre: 'Nombre', hist: 'Histórica', eco_id: 'Ecografía de origen', valid_por: 'Validación', valid_en: 'Validación' })[k] || k };
function tDatos(p) {
  const ed = S.edit == 'pac', lg = S.aud[p.id];
  return `<div class="sec"><div class="sech"><h2>Datos del paciente</h2><span class="chip gr">versión ${p.version}</span><span class="sp"></span>${ed ? '' : `<button class="btn sm" data-act="edit" data-e="pac">Editar</button>${isAdmin() ? `<button class="btn sm ghost" data-act="anular" data-k="pac" data-id="${p.id}">Anular paciente</button>` : ''}`}</div>
  ${ed ? `<div class="edit">${form(SP.pac, p, 'pac')}<p class="note">Si otro médico guarda esta ficha mientras la editás, la app te muestra las dos versiones antes de guardar.</p>${editBar('pac', p.id)}</div>` : dl(SP.pac, p)}</div>
  <details class="sec" id="audd" ${S.audOpen ? 'open' : ''}><summary style="cursor:pointer"><h2 style="display:inline">Historial de cambios</h2> <span class="mut sm-t">quién cambió qué y cuándo${lg ? ` · ${lg.length}${lg.length >= 300 ? '+' : ''} registros` : ''}</span></summary><p class="note">Lo guarda la base en cada alta, edición o anulación, con usuario y hora. No se puede modificar.</p>
  ${!lg ? '<div class="empty">Cargando historial…</div>' : lg.length ? `<div class="scroll"><table class="t"><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th></tr></thead><tbody>${lg.slice(0, S.audMore || 30).map(x => `<tr><td class="nw">${esc(x.cuandoF)}</td><td>${esc(x.usuario_nombre)}</td><td>${esc(TAB_L[x.tabla] || x.tabla)}: ${esc(x.accion)}${x.campos?.length ? ' de ' + esc([...new Set(x.campos.map(c => COL_L(c, x.tabla)))].join(', ')) : ''}</td></tr>`).join('')}</tbody></table></div>${lg.length > (S.audMore || 30) ? `<div class="row" style="margin-top:8px"><button class="btn sm" data-act="audmore">Ver más</button></div>` : ''}` : '<div class="empty">Sin cambios registrados.</div>'}</details>`
}

function tDx(p) {
  const sec = (h, btn, body) => `<div class="sec"><div class="sech"><h2>${h}</h2><span class="sp"></span>${btn || ''}</div>${body}</div>`;
  const vms = vm(p), m0 = vms[0], gw = growth(p), mel = melanocitico(lesion(p));
  const les = p.les.filter(l => !l.anulado).map(l => S.edit == 'les:' + l.id ? `<div class="edit">${form(SP.les, l, 'les')}${melanocitico(l) ? `<h3 style="margin:16px 0 8px">Factores de riesgo ${NV}</h3>${form(SP.fr, l, 'les')}` : ''}${editBar('les', l.id)}</div>` : `<div class="card"><div class="sech"><h3>Lesión ${esc(l.ojo)}</h3><span class="sp"></span><button class="btn sm" data-act="edit" data-e="les:${l.id}">Editar</button></div>${dl(SP.les, l)}${melanocitico(l) ? `<h3 style="margin:16px 0 8px">Factores de riesgo ${NV}</h3>${dl(SP.fr, l)}` : ''}<p class="note">${melanocitico(l) ? `${frCount(l)} de 5 presentes. Casilleros nuevos, no existen en Access; la búsqueda por características de Estadística los usa tal cual.` : ''}${m0 ? ` Medición inicial: altura ${dec(m0.alt)} mm${m0.dno ? `, distancia al NO ${dec(m0.dno)} mm` : ''}.` : ''}</p></div>`).join('') || '<div class="empty">Sin lesión cargada.</div>';
  const ms = p.meds.filter(m => !m.anulado).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const dlt = m => { const i = vms.indexOf(m); if (i < 1) return '—'; const d = +m.alt - +vms[i - 1].alt; return `<span style="${d >= .5 ? 'color:var(--co);font-weight:600' : ''}">${d > 0 ? '+' : ''}${dec(d.toFixed(1))} mm</span>` };
  const mtab = `${gw ? `<div class="err"><b>Altura en aumento:</b> subió ${dec(gw.d.toFixed(1))} mm entre ${fmt(gw.a.fecha)} y ${fmt(gw.b.fecha)}. Revisar posible recidiva o crecimiento comparando ecografías e imágenes.</div>` : ''}${ms.length ? `<div class="scroll"><table class="t stack"><thead><tr><th>Fecha</th><th class="num">Altura</th><th class="num">Base mayor</th><th class="num">Base menor</th><th class="num">Dist. NO</th><th class="num">Cambio de altura</th>${mel ? '<th>COMS</th>' : ''}<th>Fuente</th><th>Estado</th><th></th></tr></thead><tbody>${ms.map(m => S.edit == 'med:' + m.id ? `<tr><td colspan="${mel ? 10 : 9}"><div class="edit">${form(SP.med, m, 'med')}${editBar('med', m.id)}</div></td></tr>` : `<tr><td class="nw" data-l="Fecha">${fmt(m.fecha)}${m == m0 ? ' <span class="chip">inicial</span>' : ''}</td>${[['alt', 'Altura'], ['bmay', 'Base mayor'], ['bmen', 'Base menor'], ['dno', 'Dist. NO']].map(([k, l]) => `<td class="num" data-l="${l}">${m[k] !== '' ? dec(m[k]) + ' mm' : '—'}</td>`).join('')}<td class="num" data-l="Cambio">${dlt(m)}</td>${mel ? `<td data-l="COMS">${esc(comsOf(p, m)) || '—'}</td>` : ''}<td data-l="Fuente">${esc(m.fuente)}</td><td data-l="Estado">${m.desc ? '<span class="chip gr">descartada</span>' : m.valid ? `<span class="chip">validada</span> <span class="mut sm-t">${esc(m.valid.por.split(' ')[0])}</span>` : '<span class="chip am">sin validar</span>'}</td><td><button class="btn sm ghost" data-act="edit" data-e="med:${m.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Sin mediciones.</div>'}<p class="note">Solo las mediciones validadas entran a los gráficos. Las extraídas de informes de ecografía se validan en Revisión.</p>${mel ? `<p class="note"><b>Tamaño COMS</b> (calculado, no se guarda; solo melanoma de coroides y cuerpo ciliar): pequeño, 1 a 3 mm de altura con base de 5 mm o más; mediano, más de 3 y hasta 10 mm con base de hasta 16 mm; grande, más de 10 mm de altura o más de 16 mm de base, o más de 8 mm si está a menos de 2 mm del nervio óptico. Entre 2,5 y 3 mm las categorías pequeño y mediano se superponen. <b>Aviso de crecimiento:</b> salta cuando la altura sube 0,5 mm o más respecto de la medición validada anterior.</p>` : ''}`;
  const tr = p.trats.map(t => {
    const pl = /^Placa/.test(t.tipo); return S.edit == 'trat:' + t.id ? `<div class="edit"><h3>Tratamiento</h3>${form(SP.trat, t, 'trat')}<h3 style="margin-top:16px">Dosimetría de placa ${NV}</h3><p class="note">Campos nuevos que no existen en Access; se completan solo si el tipo es placa.</p>${form(SP.placa, t, 'trat')}${editBar('trat', t.id, t._new ? '' : `<button class="btn" data-act="anular" data-k="trat" data-id="${t.id}" ${isAdmin() ? '' : 'disabled title="Solo el administrador anula"'}>Anular</button>`)}</div>`
      : `<div class="card ${t.anulado ? 'anu' : ''}"><div class="sech"><h3>${esc(t.tipo)} · ${fmt(t.fecha)} · ${esc(t.ojo)}</h3>${t.anulado ? `<span class="chip co">anulado: ${esc(t.anulado.motivo)}</span>` : ''}<span class="sp"></span>${t.anulado ? '' : `<button class="btn sm" data-act="edit" data-e="trat:${t.id}">Editar</button>`}</div>${dl(SP.trat, t)}${pl ? `<h3 style="margin:16px 0 8px">Dosimetría de placa ${NV}</h3>${dl(SP.placa, t)}` : ''}</div>`
  }).join('') || '<div class="empty">Sin tratamientos registrados.</div>';
  const ecs = vivos(p.ecos), e0 = ecs.find(e => e.primera) || [...ecs].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))[0];
  const hal = e0 ? (S.edit == 'hal:' + e0.id ? `<div class="edit">${form(SP.hal, e0.hal, 'hal')}${editBar('hal', e0.id)}</div>` : `<div class="card"><div class="sech"><span class="mut sm-t">De la ecografía del ${fmt(e0.fecha)}. Campo estructurado nuevo; el informe original manda.</span><span class="sp"></span><button class="btn sm" data-act="edit" data-e="hal:${e0.id}">Editar</button></div>${dl(SP.hal, e0.hal)}${e0.informe ? `<p class="orig" style="margin-top:10px">"${esc(e0.informe)}"</p>` : ''}</div>`) : '<div class="empty">Sin ecografía inicial.</div>';
  const ss = p.sist.filter(x => !x.anulado);
  const sis = `${ss.length ? `<div class="scroll"><table class="t stack"><thead><tr><th>Fecha</th><th>Estudio</th><th>Resultado</th><th>Detalle</th><th>Próximo estudio</th><th></th></tr></thead><tbody>${[...ss].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).map(x => S.edit == 'sist:' + x.id ? `<tr><td colspan="6"><div class="edit">${form(SP.sist, x, 'sist')}${editBar('sist', x.id)}</div></td></tr>` : `<tr><td class="nw" data-l="Fecha">${fmt(x.fecha)}</td><td data-l="Estudio"><b>${esc(x.estudio)}</b></td><td data-l="Resultado">${x.resultado == 'Patológico' ? '<span class="chip co">Patológico</span>' : esc(x.resultado)}</td><td data-l="Detalle">${esc(x.detalle) || '—'}</td><td class="nw" data-l="Próximo">${fmt(x.prox)}${x.prox && x.prox < today() && !ss.some(y => y.fecha >= x.prox) ? ' <span class="chip am">vencido</span>' : ''}</td><td><button class="btn sm ghost" data-act="edit" data-e="sist:${x.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Sin estudios sistémicos cargados.</div>'}<p class="note">Campos nuevos, no existen en Access. Registran la pesquisa de metástasis (ecografía hepática, RM, TC, hepatograma) y avisan en Inicio cuando vence el próximo estudio.</p>`;
  const evRows = EVT.filter(t => mel || t != 'Metástasis' || evOf(p, t)).map(t => evOf(p, t) || { id: 'v-' + EVT.indexOf(t), tipo: t, val: 'Sin dato', fecha: '', detalle: '', orig: '' });
  const ev = `<div class="scroll"><table class="t stack"><thead><tr><th>Evento</th><th>Estado</th><th>Fecha</th><th>Detalle</th><th>Texto original</th><th></th></tr></thead><tbody>${evRows.map(e => S.edit == 'ev:' + e.id ? `<tr><td colspan="6"><div class="edit"><h3 style="margin-bottom:10px">${esc(e.tipo)}</h3>${form(SP.ev.slice(1), e, 'ev')}${editBar('ev', e.id)}</div></td></tr>` : `<tr><td data-l="Evento"><b>${esc(e.tipo)}</b></td><td data-l="Estado">${e.val == 'Sí' ? `<span class="chip co">Sí</span>` : esc(e.val)}</td><td class="nw" data-l="Fecha">${fmt(e.fecha)}</td><td data-l="Detalle">${esc(e.detalle) || '—'}</td><td class="orig" data-l="Original">${esc(e.orig) || '—'}</td><td><button class="btn sm ghost" data-act="edit" data-e="ev:${e.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>`;
  return sec('Lesión y diagnóstico', '', les) + sec('Mediciones tumorales', `<button class="btn sm" data-act="new" data-k="med">+ Nueva medición</button>`, mtab) + (mel ? sec('Hallazgos ecográficos iniciales', '', hal) : '') + sec('Tratamientos', `<button class="btn sm" data-act="new" data-k="trat">+ Nuevo tratamiento</button>`, tr) + (p.otras?.length ? sec('Otras cirugías (antecedentes de Access, solo lectura)', '', otr(p)) : '') + sec('Eventos', '', ev) + (mel || ss.length ? sec(`Vigilancia sistémica ${NV}`, `${vivos(p.trats).some(t => /^Placa/.test(t.tipo)) ? `<button class="btn sm" data-act="orden" data-p="${p.id}">Orden hepatograma + eco…</button> ` : ''}<button class="btn sm" data-act="new" data-k="sist">+ Nuevo estudio</button>`, sis) : '')
}

function consForm(c) {
  return `<div class="edit"><h3>${c._new ? 'Nueva consulta' : 'Editar consulta (la versión anterior queda guardada como revisión)'}</h3>${c._new ? `<details class="card" style="margin:8px 0 14px" ${S.evp ? '' : 'open'}><summary style="cursor:pointer;font-weight:600">Pegar evolución de Treelan</summary><p class="note" style="margin:6px 0 8px">Copiá la evolución de la historia clínica (desde la línea "Intervino el Dr." hasta la PIO) y pegala acá. Se completan los campos que se reconocen; revisalos antes de guardar.</p><textarea id="tlev" rows="5" placeholder="03-12-2026 13:19:24 - Intervino el Dr. ..."></textarea><div class="row" style="margin-top:8px"><button class="btn sm pri" type="button" data-act="evpaste">Completar desde el texto</button></div><div id="evres"></div></details>` : ''}${form(SP.cons1, c, 'cons')}
  <div class="scroll"><table class="eyes"><thead><tr><th></th><th>OD</th><th>OI</th></tr></thead><tbody>${SP.eyes.map(([k, l]) => `<tr><td><label for="cons-${k}-od">${l}</label></td>${['od', 'oi'].map(o => `<td class="fld">${k == 'av' || k == 'pio' ? `<input id="cons-${k}-${o}" value="${esc(c[k]?.[o])}" ${k == 'pio' ? 'inputmode="numeric"' : ''} aria-label="${l} ${o.toUpperCase()}">` : `<textarea id="cons-${k}-${o}" aria-label="${l} ${o.toUpperCase()}">${esc(c[k]?.[o])}</textarea>`}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <div style="margin-top:12px">${form(SP.cons2, c, 'cons')}</div><p class="note">AV tal cual se escribe hoy ("0,4-2", "cd", "mm", "bpl"); la base guarda además el decimal, las letras faltantes y el logMAR.</p>${editBar('cons', c.id)}</div>`
}

/* Estado actual del paciente, arriba de la evolución: lo que se mira antes de decidir. */
function estado(p) {
  const v = vm(p), u = v[v.length - 1], a = v[v.length - 2];
  const cs = vivos(p.cons).filter(c => c.fecha).sort((x, y) => y.fecha.localeCompare(x.fecha));
  const avc = cs.find(c => c.av?.od || c.av?.oi), cp = cs.find(c => c.prox), ld = lastDate(p);
  const ss = vivos(p.sist).filter(x => x.fecha).sort((x, y) => y.fecha.localeCompare(x.fecha))[0];
  const d = u && a ? +u.alt - +a.alt : null, venc = cp && cp.prox < today() && ld < cp.prox;
  const it = (l, v, s, red) => `<div><span>${l}</span><b${red ? ' style="color:var(--co);font-weight:600"' : ''}>${v}</b>${s ? `<span>${s}</span>` : ''}</div>`;
  const items = [
    it('Última altura', u ? dec(u.alt) + ' mm' : '—', u ? `${fmt(u.fecha)}${d != null ? ` · ${d > 0 ? '+' : ''}${dec(d.toFixed(1))} mm vs. ${fmt(a.fecha)}` : ''}${comsOf(p, u) ? ' · COMS ' + esc(comsOf(p, u).toLowerCase()) : ''}` : 'sin mediciones validadas'),
    it('Agudeza visual', avc ? `OD ${esc(avc.av.od || '—')} · OI ${esc(avc.av.oi || '—')}` : '—', avc ? fmt(avc.fecha) : ''),
    it('Último registro', ld ? fmt(ld) : '—', ''),
    it('Próximo control', cp ? fmt(cp.prox) : '—', cp ? (venc ? 'vencido · pedido el ' : 'pedido el ') + fmt(cp.fecha) : '', venc),
    melanocitico(lesion(p)) || ss ? it('Vigilancia sistémica', ss ? esc(ss.estudio) : '—', ss ? `${fmt(ss.fecha)} · ${esc(ss.resultado || 'sin resultado')}${ss.prox ? ' · próximo ' + fmt(ss.prox) : ''}` : 'sin estudios cargados') : '',
  ];
  return `<div class="card estado" style="margin-bottom:18px"><h2 style="margin:0 0 10px">Estado actual</h2><div class="dl">${items.filter(Boolean).join('')}</div></div>`
}
function tEvo(p) {
  const items = [...p.cons.map(o => ({ k: 'cons', o })), ...vivos(p.ecos).map(o => ({ k: 'eco', o })), ...p.trats.map(o => ({ k: 'trat', o })), ...vivos(p.evs).filter(e => e.val == 'Sí' && e.fecha).map(o => ({ k: 'ev', o }))].filter(x => !x.o._new && (S.filt == 'todo' || S.filt == x.k)).sort((a, b) => String(b.o.fecha).localeCompare(String(a.o.fecha)));
  const nw = S.edit && S.edit.startsWith('cons:') && p.cons.find(c => 'cons:' + c.id == S.edit && c._new);
  const ims = (k, id) => { const l = vivos(p.imgs).filter(i => i.vinc == k + ':' + id); return l.length ? `<div class="mini">${l.map(i => thumb(p, i, 1)).join('')}</div>` : '' };
  const eyeTable = c => { const r = SP.eyes.filter(([k]) => c[k]?.od || c[k]?.oi); return r.length ? `<div class="scroll"><table class="eyes"><thead><tr><th></th><th>OD</th><th>OI</th></tr></thead><tbody>${r.map(([k, l]) => `<tr><td>${l}</td><td>${esc(c[k].od) || '—'}</td><td>${esc(c[k].oi) || '—'}</td></tr>`).join('')}</tbody></table></div>` : '' };
  const body = ({ k, o }) => {
    if (k == 'cons') {
      if (S.edit == 'cons:' + o.id && !o._new) return consForm(o);
      const rv = S.open == 'rev:' + o.id;
      return `<h3><span class="chip">Consulta</span> ${esc(o.medico)} · ${esc(o.ojo)} ${o.hist ? '<span class="chip gr">histórica de Access</span>' : ''}${o.revs.length ? `<span class="chip am">editada ${o.revs.length} ${o.revs.length > 1 ? 'veces' : 'vez'}</span>` : ''}${o.anulado ? `<span class="chip co">anulada</span>` : ''}</h3>
      ${eyeTable(o)}${['trat', 'complic', 'obs', 'conducta'].filter(x => o[x]).map(x => `<p style="margin:6px 0"><span class="mut">${SP.cons2.find(f => f[0] == x)[1]}:</span> ${esc(o[x])}</p>`).join('')}${o.prox ? `<p style="margin:6px 0"><span class="mut">Próximo control:</span> <b>${fmt(o.prox)}</b></p>` : ''}
      ${o.anulado ? `<p class="orig">Anulada por ${esc(o.anulado.por)} el ${esc(o.anulado.cuando)}: ${esc(o.anulado.motivo)}</p>` : ''}${ims('cons', o.id)}
      <div class="row" style="margin-top:8px">${o.anulado ? '' : `<button class="btn sm" data-act="edit" data-e="cons:${o.id}">Editar</button>`}${o.revs.length ? `<button class="btn sm ghost" data-act="rev" data-id="${o.id}">${rv ? 'Ocultar' : 'Ver'} revisiones</button>` : ''}${o.anulado ? '' : `<button class="btn sm ghost" data-act="anular" data-k="cons" data-id="${o.id}" ${isAdmin() ? '' : 'disabled title="Solo el administrador anula"'}>Anular</button>`}</div>
      ${rv ? o.revs.map(r => `<div class="card" style="margin-top:8px"><p class="sm-t mut">Versión anterior (${fmt(r.snap.fecha)} · ${esc(r.snap.medico)}), reemplazada por ${esc(r.por)} el ${esc(r.cuando)}</p>${eyeTable(r.snap)}${['trat', 'complic', 'obs', 'conducta'].filter(x => r.snap[x]).map(x => `<p class="sm-t" style="margin:4px 0">${SP.cons2.find(f => f[0] == x)[1]}: ${esc(r.snap[x])}</p>`).join('')}${r.snap.prox ? `<p class="sm-t" style="margin:4px 0">Próximo control: ${fmt(r.snap.prox)}</p>` : ''}</div>`).join('') : ''}`
    }
    if (k == 'eco') return S.edit == 'eco:' + o.id ? `<div class="edit">${form(SP.eco, o, 'eco')}${editBar('eco', o.id)}</div>` : `<h3><span class="chip">Ecografía</span> ${esc(o.ojo)} · ${esc(o.dr)} ${o.codOrig ? `· <code>${esc(o.codOrig)}</code>` : ''}${o.primera ? '<span class="chip gr">primera</span>' : ''}</h3><p style="margin:6px 0;white-space:pre-wrap">${esc(o.informe)}</p>${o.obs ? `<p class="mut">${esc(o.obs)}</p>` : ''}${ims('eco', o.id)}<div class="row" style="margin-top:6px"><button class="btn sm" data-act="edit" data-e="eco:${o.id}">Editar</button></div>`;
    if (k == 'trat') return `<h3><span class="chip">Tratamiento</span> ${esc(o.tipo)} · ${esc(o.ojo)}${o.anulado ? ' <span class="chip co">anulado</span>' : ''}</h3><p style="margin:6px 0">${esc(o.proc)}${o.isotopo ? ` · ${esc(o.isotopo)} ${o.diam ? dec(o.diam) + ' mm' : ''} ${o.dApex ? '· ápex ' + dec(o.dApex) + ' Gy' : ''}` : ''}${o.result ? ' · resultado: ' + esc(o.result) : ''}</p>${ims('trat', o.id)}<a class="btn sm" href="${href(p, 'diagnostico')}">Ver ficha del tratamiento</a>`;
    return `<h3><span class="chip co">${esc(o.tipo)}</span> ${esc(o.detalle)}</h3>${o.orig ? `<p class="orig">Texto original: ${esc(o.orig)}</p>` : ''}`
  };
  const hasM = vmAll(p).length > 0;
  const ago = f => { if (!f || f > today()) return ''; const m = months(f, today()); return m >= 24 ? 'hace ' + Math.floor(m / 12) + ' años' : m >= 12 ? 'hace 1 año' : m > 1 ? 'hace ' + m + ' meses' : m == 1 ? 'hace 1 mes' : 'este mes' };
  return `${estado(p)}${hasM ? `<div class="card" style="margin-bottom:18px"><div class="sech"><h2>Evolución de las medidas</h2><div class="legend" style="margin:0"><span><i style="background:var(--pe)"></i>Altura</span><span><i style="background:#c9822b"></i>Base mayor</span><span><i style="background:#7a8b94"></i>Base menor</span></div><span class="sp"></span><a class="btn sm" href="${href(p, 'graficos')}">Ver gráficos completos</a></div><div class="fig" id="fig2" style="height:220px"><svg id="chart2"></svg></div></div>` : ''}<div class="row" style="margin-bottom:8px"><h2>Línea de tiempo</h2><span class="sp"></span>${[['todo', 'Todo'], ['cons', 'Consultas'], ['eco', 'Ecografías'], ['trat', 'Tratamientos'], ['ev', 'Eventos']].map(([k, l]) => `<button class="btn sm ${S.filt == k ? 'pri' : ''}" data-act="filt" data-f="${k}">${l}</button>`).join('')}</div>
  ${nw ? consForm(nw) : ''}<div class="tl">${items.map(x => `<div class="ev ${x.o.anulado ? 'anu' : ''}"><div class="dt">${fmt(x.o.fecha)}<small>${ago(x.o.fecha)}</small></div><div class="body">${body(x)}</div></div>`).join('') || '<div class="empty">Nada para mostrar con este filtro.</div>'}</div>`
}

function tImg(p) {
  S.upctx = S.upctx && S.upctx.pid == p.id ? S.upctx : { pid: p.id, files: [], link: true };
  const imgs = vivos(p.imgs);
  let l = imgs.filter(i => S.gfilt == 'todos' || i.tipo == S.gfilt).sort((a, b) => (S.gasc ? 1 : -1) * String(a.fecha).localeCompare(String(b.fecha)));
  const days = [...new Set(l.map(i => i.fecha))];
  const si = [...imgs].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))); let cmp = '';
  if (si.length > 1) {
    if (!S.ci || S.ci.pid != p.id || !si.find(i => i.id == S.ci.a) || !si.find(i => i.id == S.ci.b)) { const t = ['rfg', 'foto', 'eco', 'oct', 'ubm'].find(k => si.filter(i => i.tipo == k).length > 1), g = t ? si.filter(i => i.tipo == t) : si; S.ci = { pid: p.id, a: g[0].id, b: g[g.length - 1].id } }
    const side = (id, k) => { const im = si.find(i => i.id == id); return `<div><div class="fld"><label for="ci${k}">${k == 'a' ? 'Izquierda' : 'Derecha'}</label><select id="ci${k}" data-act-ch="ci">${si.map(i => `<option value="${i.id}" ${i.id == id ? 'selected' : ''}>${fmt(i.fecha)} · ${esc(TIPOS[i.tipo] || i.tipo)} ${esc(i.ojo || '')}</option>`).join('')}</select></div><div class="cmpim" style="margin-top:8px">${art(im, 1)}</div><p class="note">${esc(TIPOS[im.tipo] || im.tipo)} ${esc(im.ojo || '')} · ${fmt(im.fecha)} · ${esc(recLabel(p, im.vinc))}</p></div>` };
    const A = si.find(i => i.id == S.ci.a), B = si.find(i => i.id == S.ci.b);
    cmp = `<div class="sec"><h2 style="margin-bottom:4px">Comparar dos fechas</h2><p class="note" style="margin-top:0">${A.fecha && B.fecha ? Math.abs(months(A.fecha, B.fecha)) + ' meses entre una imagen y la otra.' : ''}${A.tipo != B.tipo ? ' Son estudios de distinto tipo.' : ''}</p><div class="two">${side(S.ci.a, 'a')}${side(S.ci.b, 'b')}</div></div>`
  }
  return `${dbxWarn()}<div class="sec"><div class="sech"><h2>Subir imágenes</h2><span class="sp"></span><button class="btn sm" data-act="dbxfind" ${S.dropbox?.conectado ? '' : 'disabled'}>Buscar en Dropbox archivos de la HC ${esc(p.hc)}</button></div>${uploader(S.upctx, p, 'Confirmar y vincular')}</div>
  ${cmp}<div class="row"><h2>Galería · ${imgs.length} archivos</h2><span class="sp"></span>${[['todos', 'Todas'], ...Object.entries(TIPOS).filter(([k]) => imgs.some(i => i.tipo == k))].map(([k, v]) => `<button class="btn sm ${S.gfilt == k ? 'pri' : ''}" data-act="gfilt" data-f="${k}">${v}</button>`).join('')}<button class="btn sm" data-act="gsort">${S.gasc ? 'Más antiguas primero' : 'Más recientes primero'}</button></div>
  <p class="note">Las imágenes viven en Dropbox; la app guarda el identificador de cada archivo, así que renombrarlo o moverlo en Finder no rompe el vínculo.</p>
  ${days.map(d => { const ii = l.filter(i => i.fecha == d); const rl = [...new Set(ii.map(i => recLabel(p, i.vinc)))].join(' · '); return `<div class="gday"><h3>${fmt(d)}</h3><span class="mut sm-t">${esc(rl)}</span></div><div class="gal">${ii.map(i => thumb(p, i)).join('')}</div>` }).join('') || '<div class="empty">Sin imágenes vinculadas.</div>'}`
}

function tGraf(p) {
  const ms = vmAll(p), pend = p.meds.filter(m => !m.valid && !m.desc && !m.anulado && !m._new).length;
  if (!S.cmpA || !ms.find(m => m.id == S.cmpA)) S.cmpA = ms[0]?.id || ''; if (!S.cmpB || !ms.find(m => m.id == S.cmpB)) S.cmpB = ms[ms.length - 1]?.id || '';
  const A = ms.find(m => m.id == S.cmpA), B = ms.find(m => m.id == S.cmpB);
  const sel = (id, v) => `<select id="${id}" data-act-ch="cmp">${ms.map(m => `<option value="${m.id}" ${m.id == v ? 'selected' : ''}>${fmt(m.fecha)}</option>`).join('')}</select>`;
  const rows = [['alt', 'Altura'], ['bmay', 'Base mayor'], ['bmen', 'Base menor'], ['dno', 'Distancia al NO']];
  const imgs = vivos(p.imgs), strip = imgs.filter(i => i.tipo == S.strip).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const va = vm(p), t0 = va[0], tl = va[va.length - 1];
  return `<div class="sec"><h2 style="margin-bottom:4px">${va.length > 1 ? `Altura ${+t0.alt > +tl.alt ? 'bajó' : +t0.alt < +tl.alt ? 'subió' : 'se mantuvo'} de ${dec(t0.alt)} a ${dec(tl.alt)} mm entre ${fmt(t0.fecha)} y ${fmt(tl.fecha)}` : 'Evolución de las mediciones tumorales'}</h2>
  <div class="legend"><span><i style="background:var(--pe)"></i>Altura</span><span><i style="background:#c9822b"></i>Base mayor</span><span><i style="background:#7a8b94"></i>Base menor</span><span><i style="background:var(--co);height:10px;width:2px"></i>Tratamiento</span></div>
  ${ms.length ? `<div class="fig" id="fig"><svg id="chart"></svg></div>` : '<div class="empty">Sin mediciones validadas.</div>'}
  <p class="note">${ms.length} mediciones validadas.${pend ? ` ${pend} sin validar no se grafican (<a href="#revision">revisar</a>).` : ''}</p></div>
  ${ms.length > 1 ? `<div class="sec"><div class="sech"><h2>Comparar dos fechas</h2><span class="sp"></span><label class="fld row">De ${sel('cmpA', S.cmpA)}</label><label class="fld row">a ${sel('cmpB', S.cmpB)}</label></div>
  <div class="scroll"><table class="t" style="max-width:640px"><thead><tr><th>Medida</th><th class="num">${fmt(A.fecha)}</th><th class="num">${fmt(B.fecha)}</th><th class="num">Cambio</th><th class="num">%</th></tr></thead><tbody>
  ${rows.map(([k, l]) => { const a = parseFloat(A[k]), b = parseFloat(B[k]), x = isNaN(a) || isNaN(b) ? null : b - a; return `<tr><td>${l}</td><td class="num">${isNaN(a) ? '—' : dec(a.toFixed(1)) + ' mm'}</td><td class="num">${isNaN(b) ? '—' : dec(b.toFixed(1)) + ' mm'}</td><td class="num">${x == null ? '—' : (x > 0 ? '+' : '') + dec(x.toFixed(1)) + ' mm'}</td><td class="num">${x == null || !a ? '—' : (x > 0 ? '+' : '') + Math.round(x / a * 100) + '%'}</td></tr>` }).join('')}</tbody></table></div></div>` : ''}
  ${avpio(p)}<div class="sec"><div class="sech"><h2>Imágenes en orden cronológico</h2><span class="sp"></span>${Object.entries(TIPOS).filter(([k]) => imgs.some(i => i.tipo == k)).map(([k, v]) => `<button class="btn sm ${S.strip == k ? 'pri' : ''}" data-act="strip" data-f="${k}">${v}</button>`).join('')}</div>
  ${strip.length ? `<div class="strip">${strip.map(i => thumb(p, i)).join('')}</div>` : '<div class="empty">No hay imágenes de este tipo.</div>'}</div>`
}

export const ymaxAV = p => Math.max(1, ...p.cons.flatMap(c => ['od', 'oi'].map(o => avNum(c.av?.[o]) || 0))) > 1 ? 1.5 : 1;
function avpio(p) {
  const cs = vivos(p.cons); const nn = cs.filter(c => ['od', 'oi'].some(o => c.av?.[o] && avNum(c.av[o]) == null && c.av[o] != '—'));
  return `<div class="sec"><h2>Agudeza visual y presión intraocular</h2><div class="legend"><span><i style="background:var(--pe)"></i>OD</span><span><i style="background:#c9822b"></i>OI</span></div>
  <div class="two"><div><h3 style="margin-bottom:6px">Agudeza visual (decimal)</h3><div class="fig" id="figav" style="height:220px"><svg id="chav"></svg></div></div><div><h3 style="margin-bottom:6px">PIO (mmHg)</h3><div class="fig" id="figpio" style="height:220px"><svg id="chpio"></svg></div></div></div>
  <p class="note">De las consultas no anuladas. "0,4-2" se grafica como 0,4.${nn.length ? ` Sin valor numérico, no se grafican: ${esc(nn.map(c => fmt(c.fecha) + ' ' + ['od', 'oi'].filter(o => c.av[o] && avNum(c.av[o]) == null && c.av[o] != '—').map(o => o.toUpperCase() + ' ' + c.av[o]).join(', ')).join('; '))}.` : ''}</p></div>`
}
export function drawLines(id, p, key, conv, ymax) {
  const s = $('#' + id); if (!s) return; const W = s.clientWidth, H = s.clientHeight; if (!W) return;
  const cs = vivos(p.cons).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const ser = [['od', 'var(--pe)', 'OD'], ['oi', '#c9822b', 'OI']].map(([o, c, l]) => ({ c, l, pts: cs.map(x => [x.fecha, conv(x[key]?.[o])]).filter(q => q[1] != null) })).filter(x => x.pts.length);
  if (!ser.length) { s.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">Sin datos</text>`; return }
  const ds = ser.flatMap(x => x.pts.map(q => +pd(q[0]))); let x0 = Math.min(...ds), x1 = Math.max(...ds); if (x1 - x0 < 864e5 * 60) { x0 -= 864e5 * 90; x1 += 864e5 * 90 }
  ymax = ymax || Math.ceil(Math.max(...ser.flatMap(x => x.pts.map(q => q[1]))) * 1.2 / 5) * 5 || 5;
  const ml = 38, mr = W < 520 ? 30 : 40, mt = 14, mb = 26, X = d => ml + (pd(d) - x0) / (x1 - x0) * (W - ml - mr), Y = v => mt + (1 - v / ymax) * (H - mt - mb); let g = '';
  const step = ymax <= 2 ? 0.5 : ymax > 40 ? 10 : 5; for (let v = 0; v <= ymax + 1e-9; v += step)g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${dec(+v.toFixed(1))}</text>`;
  const y0 = new Date(x0).getFullYear(), y1 = new Date(x1).getFullYear(), ys = Math.max(1, Math.ceil((y1 - y0) / (W < 420 ? 4 : 8)));
  for (let y = y0 + 1; y <= y1; y += ys) { const x = X(y + '-01-01'); if (x > ml + 10 && x < W - mr) g += `<text x="${x}" y="${H - 6}" text-anchor="middle">${y}</text>` }
  ser.forEach(({ c, l, pts }) => { g += `<polyline points="${pts.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="2.5"/>` + pts.map(q => `<circle cx="${X(q[0])}" cy="${Y(q[1])}" r="3.5" fill="var(--bg)" stroke="${c}" stroke-width="2"><title>${l} ${fmt(q[0])}: ${dec(q[1])}</title></circle>`).join('') });
  s.innerHTML = g
}
export function drawChart(p, id = 'chart') {
  const s = $('#' + id); if (!s) return; const W = s.clientWidth, H = s.clientHeight; if (!W) return;
  const ms = vmAll(p), tr = vivos(p.trats).filter(t => t.fecha);
  if (!ms.length) return;
  const ser = [['alt', 'var(--pe)', 'Altura'], ['bmay', '#c9822b', 'Base mayor'], ['bmen', '#7a8b94', 'Base menor']];
  const ds = [...ms.map(m => pd(m.fecha)), ...tr.map(t => pd(t.fecha))]; let x0 = Math.min(...ds), x1 = Math.max(...ds); if (x1 - x0 < 864e5 * 60) { x0 -= 864e5 * 90; x1 += 864e5 * 90 }
  const ymax = Math.ceil(Math.max(...ms.flatMap(m => ser.map(([k]) => +m[k] || 0))) * 1.15) || 10;
  const ml = 40, mr = W < 520 ? 60 : 130, mt = 24, mb = 30, X = d => ml + (pd(d) - x0) / (x1 - x0) * (W - ml - mr), Y = v => mt + (1 - v / ymax) * (H - mt - mb);
  let g = ''; const st = ymax > 12 ? 4 : 2;
  for (let v = 0; v <= ymax; v += st)g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text x="${ml - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  g += `<text x="${ml - 8}" y="${mt - 10}" text-anchor="end">mm</text>`;
  const y0 = new Date(x0).getFullYear(), y1 = new Date(x1).getFullYear(), step = Math.max(1, Math.ceil((y1 - y0) / (W < 520 ? 4 : 10)));
  for (let y = y0 + 1; y <= y1; y += step) { const d = y + '-01-01', x = X(d); if (x > ml && x < W - mr) g += `<line x1="${x}" x2="${x}" y1="${mt}" y2="${H - mb}" stroke="var(--ln)" stroke-dasharray="2 4"/><text x="${x}" y="${H - 10}" text-anchor="middle">${y}</text>` }
  tr.forEach(t => { const x = X(t.fecha); g += `<line x1="${x}" x2="${x}" y1="${mt}" y2="${H - mb}" stroke="var(--co)" stroke-width="1.5"/><text class="cl" x="${x + 5}" y="${mt + 10}" style="fill:var(--co)">${esc(W < 520 ? String(t.tipo).split(' ')[0] : t.tipo)}</text>` });
  const ends = [];
  ser.forEach(([k, c, l]) => {
    const pts = ms.filter(m => m[k] !== '').map(m => [X(m.fecha), Y(+m[k]), m[k]]); if (!pts.length) return;
    g += `<polyline points="${pts.map(q => q[0] + ',' + q[1]).join(' ')}" fill="none" stroke="${c}" stroke-width="${k == 'alt' ? 3 : 2}"/>` + pts.map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="${k == 'alt' ? 4.5 : 3.5}" fill="var(--bg)" stroke="${c}" stroke-width="2"><title>${l}: ${dec(q[2])} mm</title></circle>`).join('');
    const e = pts[pts.length - 1]; ends.push([e[1], c, `${W < 520 ? '' : l + ' '}${dec(e[2])}`, e[0]])
  });
  ends.sort((a, b) => a[0] - b[0]); for (let i = 1; i < ends.length; i++)if (ends[i][0] - ends[i - 1][0] < 16) ends[i][0] = ends[i - 1][0] + 16;
  ends.forEach(([y, c, t, x]) => g += `<text class="cl" x="${x + 8}" y="${y + 4}" style="fill:${c}">${esc(t)}</text>`);
  s.innerHTML = g
}

/* ---------- resumen de una página ---------- */
const lastCons = p => vivos(p.cons).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
export function resText(p) {
  const l = lesion(p), v = vm(p), lc = lastCons(p), u = v[v.length - 1];
  return [`RESUMEN DE HISTORIA TUMORAL · ${fmt(today())}`, `${full(p)} · HC ${p.hc} · DNI ${p.dni || '—'} · ${age(p.nac) === '' ? '—' : age(p.nac)} años`,
  l.dx ? `Diagnóstico: ${lesTxt(l)}${l.fdx ? ', ' + fmt(l.fdx) : ''}.${l.medico ? ' Médico tratante: ' + l.medico + '.' : ''}` : '',
  v[0] ? `Medición inicial (${fmt(v[0].fecha)}): altura ${dec(v[0].alt)} mm, base ${dec(v[0].bmay)} mm${comsOf(p, v[0]) ? ', COMS ' + comsOf(p, v[0]).toLowerCase() : ''}.` : '',
  v.length > 1 ? `Última medición (${fmt(u.fecha)}): altura ${dec(u.alt)} mm, base ${dec(u.bmay)} mm.` : '',
  melanocitico(l) && frCount(l) ? `Factores de riesgo: ${SP.fr.filter(f => l[f[0]] == 'Sí').map(f => f[1].toLowerCase()).join(', ')}.` : '',
  ...vivos(p.trats).map(t => `Tratamiento: ${t.tipo} ${fmt(t.fecha)}${t.dApex ? `, ápex ${dec(t.dApex)} Gy` : ''}.`),
  ...vivos(p.evs).filter(e => e.val == 'Sí').map(e => `${e.tipo}: sí${e.fecha ? ' (' + fmt(e.fecha) + ')' : ''}${e.detalle ? ', ' + e.detalle : ''}.`),
  lc ? `Última consulta ${fmt(lc.fecha)}: AV OD ${lc.av.od || '—'}, OI ${lc.av.oi || '—'}; PIO OD ${lc.pio.od || '—'}, OI ${lc.pio.oi || '—'}. ${lc.conducta || ''}` : '',
  ...alerts(p).map(a => 'Alerta: ' + a.t + '.')].filter(Boolean).join('\n')
}
function tRes(p) {
  const l = lesion(p), v = vm(p), lc = lastCons(p), ls = vivos(p.sist).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0], al = alerts(p), kv = (k, x) => `<div><span>${k}</span><b>${x || '—'}</b></div>`;
  return `<div class="row noprint" style="margin-bottom:6px"><h2>Resumen de una página</h2><span class="sp"></span><button class="btn" data-act="rescopy">Copiar como texto</button><button class="btn pri" data-act="print">Imprimir o guardar como PDF</button></div>
  <p class="note noprint" id="resmsg">El botón abre el diálogo de impresión: elegí "Guardar como PDF" para tener el archivo.</p>
  <div class="sheet"><div class="row"><b>Registro de tumores oculares</b><span class="sp"></span><span class="mut sm-t">Resumen de historia tumoral · ${fmt(today())}</span></div>
  <h2 style="margin:12px 0 2px;font-size:22px">${esc(full(p))}</h2><p class="mut" style="margin:0 0 12px">HC ${esc(p.hc)} · DNI ${esc(p.dni) || '—'} · ${age(p.nac) === '' ? '—' : age(p.nac)} años · ${esc(p.sexo)}${p.cobertura ? ' · ' + esc(p.cobertura) : ''}</p>
  ${al.length ? `<div class="warn">${al.map(a => esc(a.t)).join(' · ')}</div>` : ''}
  <div class="dl">${kv('Diagnóstico', l.dx ? esc(lesTxt(l)) : '')}${kv('Fecha de diagnóstico', fmt(l.fdx))}${kv('Médico tratante', esc(l.medico))}${kv('Meridiano', esc(l.merid))}${melanocitico(l) ? kv('Tamaño COMS inicial', esc(comsOf(p, v[0]))) : ''}${melanocitico(l) ? kv('Factores de riesgo', SP.fr.filter(f => l[f[0]] == 'Sí').map(f => esc(f[1])).join(', ')) : ''}</div>
  <h3>Tratamientos</h3>${vivos(p.trats).map(t => `<p><b>${esc(t.tipo)}</b> · ${fmt(t.fecha)} · ${esc(t.ojo)}${t.isotopo ? ` · ${esc(t.isotopo)}${t.diam ? ', placa de ' + dec(t.diam) + ' mm' : ''}${t.dApex ? ', ápex ' + dec(t.dApex) + ' Gy' : ''}${t.horas ? ', ' + dec(t.horas) + ' h' : ''}` : ''}${t.complic ? ` · Complicaciones: ${esc(t.complic)}` : ''}</p>`).join('') || '<p class="mut">Sin tratamientos.</p>'}
  <h3>Eventos</h3>${vivos(p.evs).filter(e => e.val == 'Sí').map(e => `<p><b>${esc(e.tipo)}</b>${e.fecha ? ' · ' + fmt(e.fecha) : ''}${e.detalle ? ' · ' + esc(e.detalle) : ''}</p>`).join('') || '<p class="mut">Sin recidiva, metástasis, enucleación, retinopatía por radiación ni fallecimiento registrados.</p>'}
  <h3>Evolución de las medidas</h3>${v.length ? `<div class="fig" id="fig3" style="height:210px"><svg id="chart3"></svg></div>
  <div class="scroll" style="margin-top:8px"><table class="t"><thead><tr><th>Fecha</th><th class="num">Altura</th><th class="num">Base mayor</th><th class="num">Base menor</th>${melanocitico(l) ? '<th>COMS</th>' : ''}</tr></thead><tbody>${v.map(m => `<tr><td class="nw">${fmt(m.fecha)}</td>${['alt', 'bmay', 'bmen'].map(k => `<td class="num">${m[k] !== '' ? dec(m[k]) + ' mm' : '—'}</td>`).join('')}${melanocitico(l) ? `<td>${esc(comsOf(p, m)) || '—'}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="mut">Sin mediciones validadas.</p>'}
  <h3>Última consulta</h3>${lc ? `<p>${fmt(lc.fecha)} · ${esc(lc.medico)} · AV OD ${esc(lc.av.od) || '—'}, OI ${esc(lc.av.oi) || '—'} · PIO OD ${esc(lc.pio.od) || '—'}, OI ${esc(lc.pio.oi) || '—'}</p>${lc.conducta ? `<p>Conducta: ${esc(lc.conducta)}</p>` : ''}${lc.prox ? `<p>Próximo control: <b>${fmt(lc.prox)}</b></p>` : ''}` : '<p class="mut">Sin consultas.</p>'}
  ${melanocitico(l) || ls ? `<h3>Vigilancia sistémica</h3>${ls ? `<p>${fmt(ls.fecha)} · ${esc(ls.estudio)} · ${esc(ls.resultado)}${ls.detalle ? ' · ' + esc(ls.detalle) : ''}${ls.prox ? ` · próximo: <b>${fmt(ls.prox)}</b>` : ''}</p>` : '<p class="mut">Sin estudios cargados.</p>'}` : ''}</div>`
}
const DOCT = ['Consentimiento', 'Informe', 'Anatomía patológica', 'Dosimetría', 'Estudio sistémico', 'Otro'];
function tDoc(p) {
  const d = S.docNew && S.docNew.pid == p.id ? S.docNew : null, docs = vivos(p.docs);
  return `${dbxWarn()}<div class="sec"><div class="sech"><h2>Documentación</h2><span class="sp"></span><label class="btn ${S.dropbox?.conectado ? '' : 'off'}" for="docf">+ Agregar documento</label><input id="docf" type="file" hidden ${S.dropbox?.conectado ? '' : 'disabled'}></div>
  <p class="note">Consentimientos, informes de dosimetría, anatomía patológica y estudios sistémicos. Se guardan en Dropbox junto a las imágenes.</p>
  ${d ? `<div class="edit" style="margin-bottom:14px"><h3>Nuevo documento: ${esc(d.file.name)}</h3><div class="fg" style="margin-top:10px"><div class="fld"><label for="doc-nombre">Nombre</label><input id="doc-nombre" value="${esc(d.nombre)}"></div><div class="fld"><label for="doc-tipo">Tipo</label><select id="doc-tipo">${DOCT.map(t => `<option>${t}</option>`).join('')}</select></div><div class="fld"><label for="doc-fecha">Fecha</label><input type="date" id="doc-fecha" value="${today()}"></div></div>${d.err ? `<div class="err">${esc(d.err)}</div>` : ''}<div class="row"><button class="btn pri" data-act="docok">Subir a Dropbox</button><button class="btn" data-act="docx">Cancelar</button></div></div>` : ''}
  ${docs.length ? `<div class="scroll"><table class="t stack"><thead><tr><th>Documento</th><th>Tipo</th><th>Fecha</th><th>Archivo en Dropbox</th><th></th></tr></thead><tbody>${[...docs].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).map(d => `<tr><td data-l="Documento"><b>${esc(d.nombre)}</b></td><td data-l="Tipo">${esc(d.tipo)}</td><td class="nw" data-l="Fecha">${fmt(d.fecha)}</td><td data-l="Archivo"><code>${esc(d.dropboxPath)}</code></td><td><button class="btn sm" data-act="docopen" data-id="${d.id}">Abrir</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Sin documentos.</div>'}</div>`
}

/* ---------- revisión de la importación ---------- */
function otr(p) {
  const l = [...p.otras].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  return `<p class="note">Cirugías del paciente que no son del tumor. Se muestran tal como estaban en Access.</p><div class="scroll"><table class="t stack"><thead><tr><th>Fecha</th><th>Cirugía</th><th>Ojo</th><th>Motivo</th><th>Observaciones</th></tr></thead><tbody>${l.map(t => `<tr><td data-l="Fecha" class="nw">${fmt(t.fecha)}</td><td data-l="Cirugía">${esc(t.proc)}</td><td data-l="Ojo">${esc(t.ojo)}</td><td data-l="Motivo">${esc(t.accessOriginal?.['Motivo de cirugía'] || '')}</td><td data-l="Observaciones">${esc(t.observ)}</td></tr>`).join('')}</tbody></table></div>`
}
export function vRev() {
  const pend = P.flatMap(p => p.meds.filter(m => !m.valid && !m.desc && !m.anulado && !m._new).map(m => ({ p, m }))), N = S.revMore || 20;
  const hlt = t => esc(t).replace(/(\d+[,.]\d+)/g, '<span class="hl">$1</span>');
  const dp = S.dupes.filter(d => !d.anulado);
  return `<p class="sm-t"><a href="#inicio">← Pacientes</a></p><h1>Revisión de la importación</h1><p class="mut">Herramienta aparte, para la migración desde Access. Lo que la importación no puede resolver sola queda acá para que un médico lo confirme.</p>
  <div class="sec card"><h2>Mediciones extraídas de informes de ecografía · ${pend.length} sin validar</h2><p class="note">Revisá los números propuestos contra el texto. Al validar, la medición entra a los gráficos con tu nombre y la fecha.</p>
  ${pend.slice(0, N).map(({ p, m }) => `<div class="up" style="grid-template-columns:minmax(0,1fr)"><div><p style="margin:0"><a href="${href(p, 'graficos')}"><b>${esc(full(p))}</b></a> · HC ${esc(p.hc)} · ${esc(m.fuente || 'medición')} ${fmt(m.fecha)}</p>${m.texto ? `<p class="orig" style="font-style:normal">"${hlt(m.texto)}"</p>` : ''}
   <div class="fg">${SP.med.slice(1, 5).map(f => fld(f, m[f[0]], 'rv-' + m.id)).join('')}</div><div class="row" style="margin-top:8px"><button class="btn pri sm" data-act="valid" data-p="${p.id}" data-id="${m.id}">Validar</button><button class="btn sm" data-act="desc" data-p="${p.id}" data-id="${m.id}">Descartar</button></div></div></div>`).join('') || '<div class="empty">No quedan mediciones por validar.</div>'}${pend.length > N ? `<div class="row" style="margin-top:10px"><span class="mut sm-t">Mostrando ${N} de ${pend.length}</span><button class="btn sm" data-act="revmore">Mostrar 20 más</button></div>` : ''}</div>
  <div class="sec card"><h2>Padrón de pacientes</h2><p class="note">HC con más de un nombre, ecografías sin HC y HC que no están en Treelan. Se completa con la migración.</p>
  ${dp.map(d => `<div class="up" style="grid-template-columns:minmax(0,1fr)"><div><p style="margin:0"><b>${esc(d.txt)}</b></p><div class="dl" style="margin:8px 0"><div><span>Registro A</span><b>${esc(d.a)}</b></div><div><span>Registro B o propuesta</span><b>${esc(d.b)}</b></div></div>
   ${d.resuelto ? `<span class="chip">${esc(d.resuelto)}</span> <span class="mut sm-t">por ${esc(S.users.find(u => u.id == d.resueltoPor)?.nombre || '')}</span>` : `<div class="row"><button class="btn pri sm" data-act="dup" data-id="${d.id}" data-v="Es el mismo paciente">Es el mismo paciente</button><button class="btn sm" data-act="dup" data-id="${d.id}" data-v="Son distintos">Son distintos</button></div>`}</div></div>`).join('') || '<div class="empty">Sin casos pendientes.</div>'}</div>`
}
