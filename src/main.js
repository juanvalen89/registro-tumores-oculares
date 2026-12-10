// Arranque, inicio de sesión, navegación y acciones.
import './style.css';
import { $, $$, DOCS, esc, fmt, fmtTs, today, tmpId, P, S, SP, TIPOS, EVT, PERDIDO, LABEL, isAdmin, full, lesion, href, P_, imgName, imgFolder, recLabel, parseName, avNum } from './state.js';
import * as db from './db.js';
import { vImp, leerArchivo, importar, deshacer, leerCoberturas, cargarCoberturas, leerCorrecciones, aplicarCorrecciones } from './importar.js';
import { ORD, MEDICOS, ordenForm, ordenPDF, ordenMail } from './orden.js';
import { parseEvo } from './evolucion.js';
import { faltan, avisos } from './validar.js';
import { vHome, vPat, vRev, readF, upRows, art, linkOpts, drawChart, drawLines, ymaxAV, resText } from './views.js';
import { vStat, drawStat, drawKM, xlsxExport } from './stats.js';
import { vNew, dupCheck, nwRead, nwValid, tlRun, nwSave } from './nuevo.js';

const app = $('#app'), dlg = $('#dlg');
const say = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => e.classList.remove('on'), 5000) };

/* ---------- sesión ---------- */
function vLogin(msg = '', mode = 'in') {
  document.body.classList.add('anon');
  app.innerHTML = `<div class="login card"><h1>Registro de tumores oculares</h1><p class="mut">Acceso solo para el equipo médico.</p>${msg ? `<div class="${/enviamos|lista/.test(msg) ? 'warn' : 'err'}">${esc(msg)}</div>` : ''}
  <form id="${mode == 'in' ? 'flogin' : 'freset'}"><div class="fld"><label for="lmail">Mail</label><input id="lmail" type="email" autocomplete="username" required></div>
  ${mode == 'in' ? `<div class="fld"><label for="lpw">Contraseña</label><input id="lpw" type="password" autocomplete="current-password" required></div><div class="row" style="margin-top:14px"><button class="btn pri" type="submit">Entrar</button><span class="sp"></span><button class="btn ghost" type="button" data-act="forgot">Olvidé mi contraseña</button></div>` : `<p class="note">Te mandamos un mail con un enlace para elegir una contraseña nueva.</p><div class="row" style="margin-top:14px"><button class="btn pri" type="submit">Enviar enlace</button><button class="btn ghost" type="button" data-act="backlogin">Volver</button></div>`}</form></div>`
}
function pwDialog(forced) {
  dlg.innerHTML = `<form class="dlg" id="fpw"><h2>${forced ? 'Elegí tu contraseña nueva' : 'Cambiar contraseña'}</h2><div class="fld" style="margin-top:10px"><label for="pw1">Contraseña nueva (10 caracteres o más)</label><input id="pw1" type="password" autocomplete="new-password" minlength="10" required></div><div class="fld" style="margin-top:10px"><label for="pw2">Repetila</label><input id="pw2" type="password" autocomplete="new-password" minlength="10" required></div><div id="pwerr"></div><div class="row" style="margin-top:14px"><span class="sp"></span>${forced ? '' : '<button class="btn" type="button" data-act="lbx">Cancelar</button>'}<button class="btn pri" type="submit">Guardar</button></div></form>`;
  if (!dlg.open) dlg.showModal()
}
async function start() {
  document.body.classList.remove('anon'); app.innerHTML = '<div class="empty">Cargando el registro…</div>';
  try {
    if (!await db.loadAll()) { document.body.classList.add('anon'); app.innerHTML = `<div class="login card"><h1>Usuario sin acceso</h1><p>Tu usuario existe pero no está habilitado en el registro. Pedile al administrador que lo active.</p><button class="btn" data-act="logout">Salir</button></div>`; return }
  } catch (e) { app.innerHTML = `<div class="err">No se pudo cargar el registro: ${esc(e.message)}</div><button class="btn" data-act="reload">Reintentar</button>`; return }
  $('#who').textContent = S.me.nombre + (isAdmin() ? ' · administrador' : '');
  render();
  try { const m = await db.dropboxTerminarConexion(); if (m) say(m) } catch (e) { say('No se pudo conectar Dropbox: ' + e.message) }
  db.dropboxEstado().then(() => { if (isAdmin() && S.dropbox?.conectado) db.backupEstado().then(() => { foot(); if (cur().v == 'inicio' && !S.edit) render() });
    foot(); if (/imagenes|documentacion|nuevo|inicio/.test(location.hash) && !S.edit) render() });
  if (S.recovery) { S.recovery = false; pwDialog(true) }
}
async function boot() {
  if (!db.configurado) { document.body.classList.add('anon'); app.innerHTML = '<div class="login card"><h1>Falta configurar</h1><p>La app no tiene los datos de conexión con la base (VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY).</p></div>'; return }
  db.sb.auth.onAuthStateChange((ev) => { if (ev == 'PASSWORD_RECOVERY') { S.recovery = true; if (S.cargado) pwDialog(true) } if (ev == 'SIGNED_OUT') { S.cargado = false; S.me = null; P.length = 0; vLogin() } });
  const { data: { session } } = await db.sb.auth.getSession();
  if (session) start(); else vLogin()
}
S.render = () => { if (cur().v == 'importar') render() };
const bk = () => { const b = S.backup; if (!isAdmin() || !b) return ''; if (b.error) return ` · Último backup: <b>sin datos</b> (${esc(b.error)})`; if (!b.ultimo) return ' · Último backup: <b>ninguno</b>'; return ` · Último backup: ${b.horas > 36 ? '<b>' : ''}${fmtTs(b.ultimo.fecha)}${b.horas > 36 ? '</b>' : ''}` };
// Aviso al administrador en el inicio si el backup nocturno no corrió (más de 36 horas o ninguno)
const bkWarn = () => { const b = S.backup; if (!isAdmin() || !b || b.error) return ''; if (b.ultimo && b.horas <= 36) return ''; return `<div class="err" role="alert"><b>El backup nocturno no está corriendo.</b> ${b.ultimo ? `El último es del ${esc(fmtTs(b.ultimo.fecha))} (hace ${Math.floor(b.horas / 24)} días).` : 'No hay ninguna copia en Dropbox.'} Revisá en GitHub, pestaña Actions, el flujo "Backup nocturno": si falló, ahí dice por qué.</div>` };
function foot() { $('#importlink').hidden = !isAdmin(); $('#footinfo').innerHTML = S.cargado ? `Datos actualizados ${fmtTs(S.cargadoEn)} · Dropbox ${S.dropbox ? (S.dropbox.conectado ? 'conectado' : '<b>sin conectar</b>' + (isAdmin() ? ' <button class="btn sm" data-act="dbxconnect">Conectar Dropbox</button>' : '')) : '…'}${bk()}` : '' }
async function refresh(silent) {
  if (S.busy) return; if (S.edit) { if (!silent) say('Guardá o cancelá lo que estás editando y después tocá Actualizar.'); return } S.busy = true;
  try { const n = await db.loadChanges(); if (!silent) say(n < 0 ? 'Datos actualizados.' : n ? `Datos actualizados: ${n == 1 ? 'un paciente con cambios' : n + ' pacientes con cambios'}.` : 'No hay cambios nuevos.'); if (!S.edit && !S.nw) render() } catch (e) { if (!silent) say(e.message) } finally { S.busy = false }
}
let lastAct = Date.now();
['click', 'keydown', 'pointermove'].forEach(e => addEventListener(e, () => lastAct = Date.now(), { passive: true }));
setInterval(() => { if (S.me && Date.now() - lastAct > 60 * 60e3) { snapDraft(); const nd = Object.keys(drafts()).length; db.signOut(); vLogin('La sesión se cerró por inactividad.' + (nd ? ' Lo que estabas escribiendo quedó guardado como borrador: aparece al volver a entrar.' : '')) } }, 60e3);
// aviso antes de cerrar o recargar con algo escrito sin guardar
addEventListener('beforeunload', e => { snapDraft(); if ((S.edit && S.dirty) || (S.nw && (S.nw.pac.hc || S.nw.pac.ape || S.nw.files.length))) { e.preventDefault(); e.returnValue = '' } });
let dT = 0;
['input', 'change'].forEach(ev => document.addEventListener(ev, e => { if (S.edit && e.target.closest && e.target.closest('.edit')) { S.dirty = true; clearTimeout(dT); dT = setTimeout(snapDraft, 600) } }));
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.cargado && !S.edit && !S.nw && !dlg.open && Date.now() - S.cargadoEn > 5 * 60e3) refresh(true) });


/* ---------- borradores: lo escrito no se pierde ----------
   Mientras se edita, el formulario se copia en el almacenamiento de esta pestaña del navegador
   (se borra al cerrarla y es propio de cada usuario). Al cambiar de pestaña o de paciente, al cerrarse
   la sesión por inactividad o al recargar, el texto queda como borrador y se recupera al volver. */
const BK = () => 'borradores:' + (S.me?.id || '');
const DK = { cons: 'Consulta', pac: 'Datos del paciente', les: 'Lesión', trat: 'Tratamiento', med: 'Medición', ev: 'Evento', hal: 'Hallazgos ecográficos', sist: 'Estudio sistémico' };
const DTAB = { cons: 'evoluciones', pac: 'datos' };
function drafts() { try { return JSON.parse(sessionStorage.getItem(BK()) || '{}') } catch (e) { return {} } }
function putDrafts(d) { try { Object.keys(d).length ? sessionStorage.setItem(BK(), JSON.stringify(d)) : sessionStorage.removeItem(BK()) } catch (e) { } }
function editKey(p) { if (!S.edit || !p) return null; let [k, id] = S.edit.split(':'); const o = findRec(p, k, k == 'pac' ? p.id : id); if (k == 'pac') id = p.id; return { k, id, key: p.id + '|' + k + '|' + (o?._new && !o._virtual ? 'nuevo' : id), o } }
function snapDraft() {
  // usa el paciente cuya ficha está en pantalla (S.curPid), no la dirección nueva: al cambiar de página el formulario viejo sigue en pantalla
  if (!S.edit || !S.dirty || !S.me || !S.curPid) return; const p = P_(S.curPid); if (!p) return;
  const e = editKey(p); if (!e || !$('.edit')) return; let n; try { n = readForm(e.k) } catch (x) { return }
  const d = drafts(); d[e.key] = { pid: p.id, k: e.k, id: e.id, nuevo: !!e.o?._new && !e.o?._virtual, version: e.o?.version ?? null, n, fecha: n.fecha || e.o?.fecha || '', cuando: Date.now() }; putDrafts(d)
}
function dropDraft(p) { const e = editKey(p); if (!e) return; const d = drafts(); delete d[e.key]; putDrafts(d); S.dirty = false }
function setV(id, v) { const el = document.getElementById(id); if (!el || v == null) return; if (el.type == 'checkbox') el.checked = !!v; else { if (el.tagName == 'SELECT' && v !== '' && ![...el.options].some(o => o.value == v)) el.add(new Option(v, v)); el.value = v } }
function fillForm(k, n) {
  if (k == 'cons') { for (const f of [...SP.cons1, ...SP.cons2]) setV('cons-' + f[0], n[f[0]]); for (const [e] of SP.eyes) { setV('cons-' + e + '-od', n[e]?.od); setV('cons-' + e + '-oi', n[e]?.oi) } return }
  if (k == 'hal') { for (const f of SP.hal) setV('hal-' + f[0], n.hal?.[f[0]]); return }
  const sp = k == 'trat' ? [...SP.trat, ...SP.placa] : k == 'les' ? [...SP.les, ...SP.fr] : k == 'ev' ? SP.ev.slice(1) : SP[k] || [];
  for (const f of sp) if (!f[4]?.ro) setV(k + '-' + f[0], n[f[0]])
}
function restoreDraft(p) {
  const e = editKey(p); if (!e || !$('.edit')) return; const d = drafts()[e.key]; if (!d) return;
  fillForm(e.k, d.n); S.dirty = true;
  if (!d.nuevo && d.version != null && e.o && e.o.version != d.version && !S.draftWarned) { S.draftWarned = e.key; say('Ojo: otro médico cambió este registro después de tu borrador. Revisalo antes de guardar: lo que guardes reemplaza su versión (la anterior queda en el historial).') }
}
function draftBanner(pid) {
  const own = Object.entries(drafts()).filter(([key, d]) => (!pid || d.pid == pid) && P_(d.pid) && !(S.edit && editKey(P_(d.pid))?.key == key));
  if (!own.length) return '';
  return `<div class="warn" role="status"><b>${own.length == 1 ? 'Tenés un borrador sin guardar' : `Tenés ${own.length} borradores sin guardar`}</b>${own.map(([key, d]) => { const q = P_(d.pid); return `<div class="row" style="margin-top:6px"><span>${pid ? '' : `<b>${esc(full(q))}</b> · `}${esc(DK[d.k] || d.k)}${d.nuevo ? ' nueva' : ''}${d.fecha ? ' del ' + fmt(d.fecha) : ''} <span class="mut sm-t">(escrito a las ${fmtTs(d.cuando).slice(-5)})</span></span><span class="sp"></span><button class="btn sm pri" data-act="draftgo" data-key="${esc(key)}">Seguir editando</button><button class="btn sm" data-act="draftdrop" data-key="${esc(key)}">Descartar</button></div>` }).join('')}</div>`
}
function draftGo(key) {
  const d = drafts()[key], p = d && P_(d.pid); if (!p) return; if (S.edit) { snapDraft(); cancel(p) }
  if (d.nuevo) {
    const o = { id: tmpId(), _new: 1, revs: [], anulado: null };
    if (d.k == 'cons') { Object.assign(o, { hist: false }); SP.eyes.forEach(([e]) => o[e] = { od: '', oi: '' }) }
    if (d.k == 'med') Object.assign(o, { valid: null, desc: false });
    db.arrOf(p, d.k).push(o);
    // el borrador de un registro nuevo pasa a la clave del nuevo formulario
    const all = drafts(); delete all[key]; putDrafts(all); S.edit = d.k + ':' + o.id; S.dirty = true;
    const nk = editKey(p).key; const a2 = drafts(); a2[nk] = d; putDrafts(a2)
  } else {
    const o = findRec(p, d.k, d.id); if (!o || o.anulado) { say('Ese registro ya no existe o fue anulado: el borrador no se puede aplicar.'); const all = drafts(); delete all[key]; putDrafts(all); render(); return }
    S.edit = d.k == 'pac' ? 'pac' : d.k + ':' + d.id; S.dirty = true
  }
  const tab = DTAB[d.k] || 'diagnostico', h = href(p, tab);
  if (location.hash != h) { S.keepEdit = true; location.hash = h } else render()
}

/* ---------- render y navegación ---------- */
let ro = null, audBusy = false;
function cur() { const h = location.hash.slice(1) || 'inicio', m = h.match(/^p\/([\w-]+)\/(\w+)$/); return m ? { v: 'pat', id: m[1], p: P_(m[1]), tab: m[2] } : { v: h } }
function render() {
  if (!S.cargado) return; snapDraft(); const c = cur(); if (ro) { ro.disconnect(); ro = null }
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r == (c.v == 'pat' ? 'inicio' : c.v)));
  document.title = 'Registro de tumores oculares';
  if (c.v == 'pat') {
    if (!c.p) { app.innerHTML = '<div class="empty">Paciente no encontrado. <a href="#inicio">Volver al listado</a></div>'; return }
    S.recent = [c.p.id, ...S.recent.filter(x => x != c.p.id)]; app.innerHTML = vPat(c.p, c.tab); document.title = full(c.p) + ' · Registro de tumores';
    if (S.curPid != c.p.id) { S.curPid = c.p.id; openPatient(c.p.id) }
    if (c.tab == 'datos' && !S.aud[c.p.id] && !audBusy) { audBusy = true; const id = c.p.id; db.loadAudit(id).then(a => { S.aud[id] = a.map(x => ({ ...x, cuandoF: fmtTs(x.cuando) })) }, () => { S.aud[id] = [] }).finally(() => { audBusy = false; if (cur().id == id && cur().tab == 'datos' && !S.edit) render() }) }
    const p = c.p, dr = () => { drawChart(p); drawChart(p, 'chart2'); drawChart(p, 'chart3'); drawLines('chav', p, 'av', avNum, ymaxAV(p)); drawLines('chpio', p, 'pio', v => v && !isNaN(parseFloat(String(v).replace(',', '.'))) ? parseFloat(String(v).replace(',', '.')) : null) };
    const figs = ['#fig', '#fig2', '#fig3', '#figav', '#figpio'].map(x => $(x)).filter(Boolean); if (figs.length) { ro = new ResizeObserver(dr); figs.forEach(f => ro.observe(f)) }
  }
  else { S.curPid = null; if (c.v == 'nuevo') app.innerHTML = vNew(); else if (c.v == 'revision') app.innerHTML = vRev(); else if (c.v == 'importar') app.innerHTML = vImp(); else if (c.v == 'estadistica') { app.innerHTML = vStat(); if ($('#stfig')) { ro = new ResizeObserver(() => { drawStat(); drawKM() }); ro.observe($('#stfig')); $('#kmfig') && ro.observe($('#kmfig')) } } else app.innerHTML = vHome() }
  if (c.v == 'pat' && S.edit) { const e = $('.edit'); e && e.scrollIntoView({ block: 'nearest' }) }
  if (c.v == 'pat' && c.p) { restoreDraft(c.p); const b = draftBanner(c.p.id); if (b) $('.ph').insertAdjacentHTML('beforebegin', b) }
  else if (c.v == 'inicio' || !c.v) { const b = bkWarn() + draftBanner(); if (b) app.insertAdjacentHTML('afterbegin', b) }
  foot(); hydrate()
}
async function openPatient(id) {
  db.logAccess(id);
  // trae la última versión de la ficha por si otro médico la cambió
  try { const before = JSON.stringify(P_(id)); await db.loadPatient(id); if (cur().id == id && !S.edit && !dlg.open && !S.upctx?.files.length && JSON.stringify(P_(id)) != before) render() } catch (e) { }
}
async function hydrate() {
  if (!S.dropbox?.conectado) return;
  const need = $$('img[data-dbx]').filter(e => !e.getAttribute('src')).map(e => e.dataset.dbx);
  if (need.length) {
    try { await db.loadThumbs(need) } catch (e) { return }
    for (const e of $$('img[data-dbx]')) { const t = db.thumbOf(e.dataset.dbx); if (t && !e.getAttribute('src')) e.src = t; else if (t === null) e.outerHTML = '<span class="fileic">Sin vista previa</span>' }
  }
  for (const e of $$('img[data-full]')) if (!e.dataset.done) { e.dataset.done = 1; db.tempLink(e.dataset.dbx).then(l => { const i = new Image(); i.onload = () => { e.src = l }; i.src = l }, () => { }) }
}
let lastH = location.hash;
addEventListener('hashchange', () => { snapDraft(); const base = h => h.replace(/\/\w+$/, ''), keep = base(lastH) == base(location.hash) || S.keepEdit; S.keepEdit = false; lastH = location.hash; if (!keep) { dropNew(); S.edit = null } S.open = null; render(); if (!keep) scrollTo(0, 0) });
function dropNew() { for (const p of P) for (const k of ['trats', 'meds', 'cons', 'sist']) { const i = p[k].findIndex(o => o._new); if (i >= 0) p[k].splice(i, 1) } }

/* ---------- guardar ---------- */
const KL = { pac: 'Datos del paciente', les: 'Lesión', trat: 'Tratamiento', med: 'Medición', ev: 'Evento', cons: 'Consulta', eco: 'Ecografía', hal: 'Hallazgos ecográficos', sist: 'Estudio sistémico', img: 'Imagen' };
function findRec(p, k, id) {
  if (k == 'pac') return p;
  if (k == 'ev' && String(id).startsWith('v-')) return { id, tipo: EVT[+id.slice(2)], _new: 1, _virtual: 1 };
  return db.arrOf(p, k).find(o => o.id == id)
}
function alertIn(t) { const e = $('.edit') || $('.edit-host'); if (!e) { say(t); return } let b = $('.err', e); if (!b) { b = document.createElement('div'); b.className = 'err'; e.prepend(b) } b.textContent = t; b.scrollIntoView({ block: 'nearest' }) }
function warnIn(w, k, id, wk) {
  const e = $('.edit') || $('.edit-host'); if (!e) { say(w.join(' ')); return }
  for (const x of $$('.err, .chk-w', e)) x.parentNode.removeChild(x);
  const b = document.createElement('div'); b.className = 'warn chk-w'; b.setAttribute('role', 'alert');
  b.innerHTML = `<b>Revisá antes de guardar:</b><ul style="margin:6px 0 8px;padding-left:20px">${w.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="row"><button class="btn sm" data-act="saveok" data-k="${esc(k)}" data-id="${esc(id)}" data-w="${esc(wk)}">Está bien, guardar igual</button><span class="mut sm-t">o corregí y tocá Guardar.</span></div>`;
  e.prepend(b); b.scrollIntoView({ block: 'nearest' })
}
function readForm(k) {
  if (k == 'cons') { const n = { ...readF(SP.cons1, 'cons'), ...readF(SP.cons2, 'cons') }; SP.eyes.forEach(([e]) => n[e] = { od: $('#cons-' + e + '-od').value.trim(), oi: $('#cons-' + e + '-oi').value.trim() }); return n }
  if (k == 'hal') return { hal: readF(SP.hal, 'hal') };
  if (k == 'trat') return { ...readF(SP.trat, 'trat'), ...readF(SP.placa, 'trat') };
  if (k == 'les') return { ...readF(SP.les, 'les'), ...readF(SP.fr, 'les') };
  if (k == 'ev') return readF(SP.ev.slice(1), 'ev');
  return readF(SP[k], k)
}
async function save(p, k, id, btn, forceN) {
  const o = findRec(p, k, id); if (!o) return; const n = forceN || readForm(k), dk = editKey(p)?.key;
  const fa = faltan(k, n, !!o._new); if (fa) { alertIn(fa); return }
  // valores improbables: se avisa una vez; "Guardar igual" guarda sin volver a preguntar lo mismo
  const w = avisos(k, n, p), wk = k + ':' + id + ':' + w.join('|');
  if (w.length && S.warnOk != wk) { warnIn(w, k, id, wk); return }
  S.warnOk = null;
  if (btn) btn.disabled = true;
  try {
    if (o._new) {
      const extra = k == 'med' && n.fuente == 'Carga manual' ? { validada: true } : {};
      if (k == 'ev') n.tipo = o.tipo;
      const evS = k == 'cons' && S.evp?.sist?.length && document.getElementById('evsist')?.checked ? S.evp.sist : [];
      await db.insertRec(k, p, n, extra);
      for (const x of evS) await db.insertRec('sist', p, { fecha: n.fecha, estudio: x.estudio, resultado: x.resultado, detalle: x.detalle, prox: '' });
      if (k == 'cons') S.evp = null;
      if (!o._virtual) { const a = db.arrOf(p, k), i = a.indexOf(o); if (i >= 0) a.splice(i, 1) }
    } else {
      const patch = db.toDb(k, n, false); if (k == 'med' && !o.valid && n.fuente == 'Carga manual') patch.validada = true;
      await db.updateRaw(k, o, patch)
    }
  } catch (e) { if (btn) btn.disabled = false; if (e.conflict) return conflict(p, k, o, n, e.current); alertIn(e.message); return }
  if (dk) { const d = drafts(); delete d[dk]; putDrafts(d) } S.dirty = false; S.edit = null; delete S.aud[p.id];
  render(); say('Guardado.')
}
/* Otro médico guardó el mismo registro: mostrar las dos versiones y dejar elegir. */
function conflict(p, k, o, n, current) {
  if (!current) { alertIn('El registro ya no existe.'); return }
  const kk = k == 'hal' ? 'eco' : k, mine = db.toDb(k, n, false), theirs = current, was = db.toDb(k, k == 'hal' ? { hal: o.hal } : o, false);
  const keys = Object.keys(mine).filter(c => JSON.stringify(mine[c] ?? null) != JSON.stringify(theirs[c] ?? null));
  const lab = c => { const cc = c.replace(/_([a-z])/g, (m, x) => x.toUpperCase()), e = c.match(/^(\w+)_(od|oi)$/); return e && SP.eyes.find(f => f[0] == e[1]) ? SP.eyes.find(f => f[0] == e[1])[1] + ' ' + e[2].toUpperCase() : LABEL(cc.replace(/^hal([A-Z])/, (m, x) => x.toLowerCase())) };
  const show = v => v == null || v === '' ? '—' : v === true ? 'Sí' : v === false ? 'No' : /^\d{4}-\d\d-\d\d$/.test(v) ? fmt(v) : String(v);
  S.cf = { p, k, o, n, current, kk };
  dlg.innerHTML = `<div class="dlg"><h2>Otro médico modificó este registro</h2><p class="mut">${esc(S.users.find(u => u.id == current.modificado_por)?.nombre || 'Otro usuario')} lo guardó el ${esc(fmtTs(current.modificado_en))}, mientras lo editabas. No se guardó nada tuyo todavía.</p>
  ${current.anulado_en ? '<div class="err">El registro fue anulado: tu cambio no se puede guardar.</div>' : keys.length ? `<div class="scroll"><table class="t"><thead><tr><th>Campo</th><th>Tu versión</th><th>Versión guardada</th></tr></thead><tbody>${keys.map(c => `<tr><td>${esc(lab(c))}${JSON.stringify(was[c] ?? null) == JSON.stringify(mine[c] ?? null) ? ' <span class="mut sm-t">(no lo tocaste)</span>' : ''}</td><td>${esc(show(mine[c]))}</td><td>${esc(show(theirs[c]))}</td></tr>`).join('')}</tbody></table></div>` : '<p>Las dos versiones quedaron iguales.</p>'}
  <div class="row" style="margin-top:14px"><span class="sp"></span><button class="btn" data-act="cfdrop">Quedarme con la versión guardada</button>${current.anulado_en ? '' : '<button class="btn pri" data-act="cfmine">Guardar mis cambios encima</button>'}</div>
  <p class="note">Si guardás encima, solo se pisan los campos que vos cambiaste; el resto queda como lo dejó el otro médico. Las dos versiones quedan en el historial.</p></div>`;
  dlg.showModal()
}
async function cfResolve(mine) {
  const { p, k, o, n, current, kk } = S.cf; dlg.close();
  const was = db.toDb(k, k == 'hal' ? { hal: o.hal } : o, false), my = db.toDb(k, n, false);
  const revs = o.revs, f = db.fromDb(kk, current); for (const x in o) if (!(x in f) && !Array.isArray(o[x])) delete o[x]; Object.assign(o, f); if (kk == 'cons') o.revs = revs || [];
  if (!mine) { dropDraft(p); S.edit = null; render(); say('Quedó la versión guardada.'); return }
  const patch = {}; for (const c in my) if (JSON.stringify(my[c] ?? null) != JSON.stringify(was[c] ?? null)) patch[c] = my[c];
  try { if (Object.keys(patch).length) await db.updateRaw(k, o, patch); dropDraft(p); S.edit = null; render(); say('Cambios guardados.') }
  catch (e) { if (e.conflict) return conflict(p, k, o, n, e.current); render(); say(e.message) }
}
function cancel(p) { S.evp = null; if (p && S.edit) { const [k, id] = S.edit.split(':'), arr = { trat: p.trats, med: p.meds, cons: p.cons, sist: p.sist }[k]; if (arr) { const i = arr.findIndex(o => o.id == id && o._new); if (i >= 0) arr.splice(i, 1) } } S.edit = null; render() }

/* ---------- imágenes y documentos ---------- */
function curCtx() { return cur().v == 'nuevo' ? S.nw : S.upctx }
async function addFiles(ctx, files) {
  for (const file of files) {
    let hash = ''; try { hash = await db.contentHash(file) } catch (e) { }
    const pn = parseName(file.name, file.lastModified), ext = pn.ext || '.jpg';
    let dup = ''; for (const p of P) { const x = p.imgs.find(i => i.hash && i.hash == hash && !i.anulado); if (x) { dup = `${full(p)} ${fmt(x.fecha)}`; break } }
    if (!dup && ctx.files.some(f => f.hash == hash)) dup = 'otro archivo de esta carga';
    const pid = ctx.pid && P_(ctx.pid); let vinc = ''; if (pid) { const c = pid.cons.find(c => c.fecha == pn.fecha && !c.anulado), e = pid.ecos.find(e => e.fecha == pn.fecha); vinc = pn.tipo == 'eco' && e ? 'eco:' + e.id : c ? 'cons:' + c.id : e ? 'eco:' + e.id : '' }
    ctx.files.push({ file, orig: file.name, ext, hash, fecha: pn.fecha || today(), tipo: pn.tipo, ojo: pn.ojo, vinc, dup, src: file.type.startsWith('image/') ? URL.createObjectURL(file) : '' })
  }
  ctx.msg = ''; render()
}
async function saveImage(p, f) {
  let m = f.existing;
  if (!m) { const r = await db.dbx('subir', { path: imgFolder(f) + '/' + imgName(p, f) }, f.file); m = { id: r.id, path: r.path, hash: r.content_hash, size: r.size, name: r.name } }
  const [vt, vid] = (f.vinc || '').split(':');
  await db.insertRec('img', p, {}, { fecha: f.fecha || null, tipo: f.tipo, ojo: f.ojo || null, vinc_tipo: vt || null, vinc_id: vid || null, dropbox_id: m.id, dropbox_path: m.path, content_hash: m.hash || null, nombre: m.name, tamano: m.size ?? null })
}
async function uploadAll(p, ctx, btn) {
  const todo = ctx.files.filter(f => !f.dup); let ok = 0; if (btn) btn.disabled = true;
  for (const f of todo) { if (btn) btn.textContent = `Guardando ${ok + 1} de ${todo.length}…`; try { await saveImage(p, f); f.done = 1; ok++ } catch (e) { f.err = e.message } }
  const skipped = ctx.files.filter(f => f.dup).length, bad = ctx.files.filter(f => f.err && !f.done);
  ctx.files = bad; ctx.msg = `${ok} ${ok == 1 ? 'imagen vinculada' : 'imágenes vinculadas'}${skipped ? `, ${skipped} duplicadas omitidas` : ''}${bad.length ? `. ${bad.length} con error: quedan abajo para reintentar` : ''}.`; ctx.msgc = bad.length ? 'err' : 'note';
  return ok
}
async function dbxFind(p, btn) {
  btn.disabled = true; btn.textContent = 'Buscando…'; const ctx = S.upctx;
  try {
    const r = await db.dbx('buscar', { hc: p.hc, ape: p.ape, nom: p.nom }), linked = new Set(P.flatMap(q => [...q.imgs, ...q.docs]).filter(i => !i.anulado).map(i => i.dropboxId));
    const nu = r.archivos.filter(a => !linked.has(a.id) && !ctx.files.some(f => f.existing?.id == a.id));
    for (const a of nu) { const pn = parseName(a.name, a.client_modified); const c = p.cons.find(c => c.fecha == pn.fecha && !c.anulado), e = p.ecos.find(e => e.fecha == pn.fecha); ctx.files.push({ existing: { id: a.id, path: a.path, hash: a.content_hash, size: a.size, name: a.name }, orig: a.name, ext: pn.ext, hash: a.content_hash, fecha: pn.fecha, tipo: pn.tipo, ojo: pn.ojo, porNombre: !!a.por_nombre, fechaArchivo: pn.fechaArchivo, vinc: pn.tipo == 'eco' && e ? 'eco:' + e.id : c ? 'cons:' + c.id : e ? 'eco:' + e.id : '', dup: '' }) }
    ctx.msg = nu.length ? `${nu.length} archivos de la HC ${p.hc} (o con el nombre del paciente) encontrados en Dropbox y todavía sin vincular. Revisá tipo, fecha y ojo, quitá los que no correspondan y confirmá.` : `No hay archivos nuevos de la HC ${p.hc} en Dropbox (${r.archivos.length} ya vinculados o ninguno encontrado).`; ctx.msgc = 'note'
  } catch (e) { ctx.msg = e.message; ctx.msgc = 'err' }
  render()
}
function openLB(p, iid) {
  const l = p.imgs.filter(i => !i.anulado).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))), i = l.findIndex(x => x.id == iid), im = l[i]; if (!im) return; S.lb = { pid: p.id, iid };
  dlg.innerHTML = `<div class="lb"><div class="big">${art(im, 1)}</div><div class="meta"><div class="row"><h2>${esc(TIPOS[im.tipo] || im.tipo)} ${esc(im.ojo || '')}</h2><span class="sp"></span><button class="btn sm" data-act="lbx" aria-label="Cerrar">Cerrar</button></div>
  <div class="fg" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr);margin-top:10px"><div class="fld"><label for="lbfecha">Fecha del estudio</label><input type="date" id="lbfecha" data-act-ch="lbf" data-f="fecha" value="${esc(im.fecha)}"></div><div class="fld"><label for="lbojo">Ojo</label><select id="lbojo" data-act-ch="lbf" data-f="ojo">${['OD', 'OI', 'AO', ''].map(o => `<option value="${o}" ${o == im.ojo ? 'selected' : ''}>${o || 'Sin dato'}</option>`).join('')}</select></div>
  <div class="fld"><label for="lbtipo">Tipo</label><select id="lbtipo" data-act-ch="lbf" data-f="tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${k == im.tipo ? 'selected' : ''}>${v}</option>`).join('')}</select></div><div class="fld"><label for="lbv">Vinculada a</label><select id="lbv" data-act-ch="lbv">${linkOpts(p, im.vinc)}</select></div></div>
  <div class="dl" style="grid-template-columns:minmax(0,1fr);margin-top:12px"><div><span>Archivo en Dropbox</span><code>${esc(im.dropboxPath || im.nombre)}</code></div></div>
  <p class="note">Se abre con un enlace temporal de Dropbox que vence a las 4 horas. Nunca se crean enlaces públicos.</p>
  <div class="row" style="margin-top:12px"><button class="btn sm" data-act="imgopen">Abrir original</button>${isAdmin() ? '<button class="btn sm ghost" data-act="anular" data-k="img" data-id="' + im.id + '">Quitar vínculo</button>' : ''}</div>
  <div class="row" style="margin-top:12px"><button class="btn" data-act="lbn" data-d="-1" ${i ? '' : 'disabled'}>← Anterior</button><span class="mut sm-t">${i + 1} de ${l.length}</span><button class="btn" data-act="lbn" data-d="1" ${i < l.length - 1 ? '' : 'disabled'}>Siguiente →</button></div></div></div>`;
  if (!dlg.open) dlg.showModal(); hydrate()
}
function askAnular(k, id) { S.an = { k, id }; dlg.innerHTML = `<div class="dlg"><h2>${k == 'img' ? 'Quitar vínculo de la imagen' : k == 'pac' ? 'Anular paciente' : 'Anular registro'}</h2><p class="mut">${k == 'img' ? 'La imagen deja de mostrarse en la ficha. El archivo sigue en Dropbox, no se borra.' : k == 'pac' ? 'El paciente deja de aparecer en el registro. Sus datos quedan guardados en la base, no se borran.' : 'El registro queda en la base marcado como anulado, con tu nombre, la fecha y el motivo. No se borra.'}</p><div class="fld"><label for="anm">Motivo</label><input id="anm" placeholder="Por ejemplo: cargado en el paciente equivocado"></div><div id="anerr"></div><div class="row" style="margin-top:14px"><span class="sp"></span><button class="btn" data-act="lbx">Cancelar</button><button class="btn pri" data-act="anok">Anular</button></div></div>`; if (!dlg.open) dlg.showModal() }

/* ---------- eventos ---------- */
const act = {
  edit(b, p) { if (S.edit) { snapDraft(); cancel(p) } S.edit = b.dataset.e; S.dirty = false; render() },
  cancel(b, p) { dropDraft(p); cancel(p) },
  draftgo(b) { draftGo(b.dataset.key) },
  draftdrop(b) { const d = drafts(); delete d[b.dataset.key]; putDrafts(d); render(); say('Borrador descartado.') },
  save(b, p) { save(p, b.dataset.k, b.dataset.id, b) },
  saveok(b, p) { S.warnOk = b.dataset.w; save(p, b.dataset.k, b.dataset.id, b) },
  new(b, p, c) {
    if (S.edit) { snapDraft(); cancel(p) } S.dirty = false; const k = b.dataset.k, o = { id: tmpId(), _new: 1 }, ojo = lesion(p).ojo || 'OD';
    if (k == 'cons') { Object.assign(o, { fecha: today(), medico: S.me.nombre, ojo, trat: '', complic: '', obs: '', conducta: '', prox: '', revs: [], anulado: null, hist: false }); SP.eyes.forEach(([e]) => o[e] = { od: '', oi: '' }); p.cons.push(o); S.filt = 'todo'; S.edit = 'cons:' + o.id; if (c.tab != 'evoluciones') { location.hash = href(p, 'evoluciones'); return } }
    if (k == 'med') { Object.assign(o, { fecha: '', fuente: 'Carga manual', alt: '', bmay: '', bmen: '', dno: '', texto: '', valid: null, desc: false }); p.meds.push(o); S.edit = 'med:' + o.id }
    if (k == 'trat') { Object.assign(o, { fecha: '', tipo: '', ojo: '', proc: '' }); p.trats.push(o); S.edit = 'trat:' + o.id }
    if (k == 'sist') { Object.assign(o, { fecha: '', estudio: '', resultado: 'Sin dato', detalle: '', prox: '' }); p.sist.push(o); S.edit = 'sist:' + o.id }
    render()
  },
  rev(b) { S.open = S.open == 'rev:' + b.dataset.id ? null : 'rev:' + b.dataset.id; render() },
  anular(b) { askAnular(b.dataset.k, b.dataset.id) },
  async anok(b, p0) {
    const m = $('#anm').value.trim(); if (!m) { $('#anm').focus(); return } const p = p0 || P_(S.lb?.pid), o = findRec(p, S.an.k, S.an.id); b.disabled = true;
    try { await db.anular(S.an.k, o, m) } catch (e) { b.disabled = false; $('#anerr').innerHTML = `<div class="err">${esc(e.conflict ? 'Otro usuario modificó el registro. Cerrá, actualizá y volvé a intentar.' : e.message)}</div>`; return }
    dlg.close(); S.edit = null; delete S.aud[p.id];
    if (S.an.k == 'pac') { P.splice(P.indexOf(p), 1); location.hash = 'inicio'; say('Paciente anulado.'); return }
    render(); say('Anulado.')
  },
  filt(b) { S.filt = b.dataset.f; render() }, gfilt(b) { S.gfilt = b.dataset.f; render() }, gsort() { S.gasc = !S.gasc; render() }, strip(b) { S.strip = b.dataset.f; render() },
  lb(b) { openLB(P_(b.dataset.p), b.dataset.i) }, lbx() { dlg.close() },
  lbn(b) { const q = P_(S.lb.pid), l = q.imgs.filter(i => !i.anulado).sort((x, y) => String(x.fecha).localeCompare(String(y.fecha))), i = l.findIndex(x => x.id == S.lb.iid) + +b.dataset.d; if (l[i]) openLB(q, l[i].id) },
  async imgopen(b) { const q = P_(S.lb.pid), im = q.imgs.find(i => i.id == S.lb.iid), w = window.open('', '_blank'); try { w.location = await db.tempLink(im.dropboxId) } catch (e) { w.close(); say(e.message) } },
  uprm(b) { curCtx().files.splice(+b.dataset.i, 1); render() },
  async upok(b, p) { await uploadAll(p, S.upctx, b); render() },
  dbxfind(b, p) { dbxFind(p, b) },
  async docok(b, p) {
    const d = S.docNew, nombre = $('#doc-nombre').value.trim() || d.nombre, tipo = $('#doc-tipo').value, fecha = $('#doc-fecha').value || today(); b.disabled = true; b.textContent = 'Subiendo…';
    try {
      const fn = `${p.hc} - ${p.ape}, ${p.nom.split(' ')[0]} ${fecha.slice(2, 4) + fecha.slice(5, 7) + fecha.slice(8, 10)} ${tipo.toLowerCase()} ${nombre}`.replace(/[\\/:*?"<>|]/g, ' ') + d.ext;
      const r = await db.dbx('subir', { path: S.config.carpeta_documentos + '/' + fn }, d.file);
      await db.insertRec('doc', p, {}, { nombre, tipo, fecha, dropbox_id: r.id, dropbox_path: r.path, content_hash: r.content_hash || null, tamano: r.size ?? null });
      S.docNew = null; render(); say('Documento guardado.')
    } catch (e) { d.err = e.message; d.nombre = nombre; render() }
  },
  docx() { S.docNew = null; render() },
  async docopen(b, p) { const d = p.docs.find(x => x.id == b.dataset.id), w = window.open('', '_blank'); try { w.location = await db.tempLink(d.dropboxId) } catch (e) { w.close(); say(e.message) } },
  async valid(b) { const q = P_(b.dataset.p), m = q.meds.find(x => x.id == b.dataset.id); b.disabled = true; try { await db.updateRaw('med', m, { ...db.toDb('med', readF(SP.med.slice(1, 5), 'rv-' + m.id)), validada: true }); render() } catch (e) { say(e.conflict ? 'Otro médico ya revisó esta medición. Actualizá los datos.' : e.message); b.disabled = false } },
  async desc(b) { const q = P_(b.dataset.p), m = q.meds.find(x => x.id == b.dataset.id); b.disabled = true; try { await db.updateRaw('med', m, { descartada: true }); render() } catch (e) { say(e.conflict ? 'Otro médico ya revisó esta medición. Actualizá los datos.' : e.message); b.disabled = false } },
  async dup(b) { const d = S.dupes.find(x => x.id == b.dataset.id); try { await db.resolveDup(d, b.dataset.v); render() } catch (e) { say(e.message) } },
  nwn() { nwRead(); if (nwValid()) S.nw.step++; render(); scrollTo(0, 0) },
  nwforce() { S.nw.ack = S.nw.pend; act.nwn() },
  nwb() { nwRead(); S.nw.step--; S.nw.err = ''; render() },
  nwx() { S.nw = null; location.hash = 'inicio' },
  async nwok(b) {
    const n = S.nw; b.disabled = true; b.textContent = 'Guardando…';
    try {
      const p = await nwSave(); let msg = 'Paciente guardado.';
      if (n.files.length) { if (S.dropbox?.conectado) { const ctx = { pid: p.id, files: n.files, link: true }; const ok = await uploadAll(p, ctx, b); msg += ` ${ctx.msg}`; if (ctx.files.length) S.upctx = ctx } else msg += ' Las imágenes no se subieron porque Dropbox no está conectado.' }
      S.nw = null; location.hash = href(p, n.files.length ? 'imagenes' : 'evoluciones'); say(msg)
    } catch (e) { n.err = e.message; render() }
  },
  tlgo() { tlRun(render) },
  async xlsx(b) { b.disabled = true; try { const k = await xlsxExport(); $('#csvmsg').textContent = `Descargadas ${k} filas: solo la selección actual, sin nombre, HC ni DNI.` } catch (e) { $('#csvmsg').textContent = 'No se pudo generar el Excel: ' + e.message } b.disabled = false },
  rescopy(b, p) { const m = $('#resmsg'); navigator.clipboard.writeText(resText(p)).then(() => m.textContent = 'Resumen copiado como texto: pegalo en un mail o en la historia clínica.', () => m.textContent = 'El navegador no permitió copiar.') },
  print() { window.print() },
  streset() { S.st = { by: S.st.by, pie: S.st.pie }; render() },
  feat(b) { const f = b.dataset.f, l = (S.st.q || '').split(/[,;]/).map(x => x.trim()).filter(Boolean), n_ = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''), i = l.findIndex(x => n_(x) == n_(f)); i >= 0 ? l.splice(i, 1) : l.push(f); S.st.q = l.join(', '); render() },
  fmode(b) { S.st.mode = b.dataset.f; render() },
  stmore() { S.stMore = (S.stMore || 20) + 20; render() }, revmore() { S.revMore = (S.revMore || 20) + 20; render() }, almore() { S.alMore = (S.alMore || 8) + 20; render() }, audmore() { S.audMore = (S.audMore || 30) + 50; render() },
  pg(b) { S.page = (S.page || 0) + +b.dataset.d; render(); scrollTo(0, 0) },
  cfmine() { cfResolve(true) }, cfdrop() { cfResolve(false) },
  logout() { snapDraft(); const nd = Object.keys(drafts()).length; if (nd && !confirm(`Tenés ${nd == 1 ? 'un borrador' : nd + ' borradores'} sin guardar. Si salís se pierden. ¿Salir igual?`)) return; putDrafts({}); db.signOut() }, reload() { start() }, refresh() { refresh() }, pw() { pwDialog() },
  perdido(b) {
    const p = P_(b.dataset.p); if (!p) return; S.fin = { pid: p.id };
    const ops = [['no', 'No vuelve: se atiende en otro lado'], ['fall', 'Falleció'], ['met', 'Metástasis: sigue con oncología'], ['otro', 'Otro motivo']];
    dlg.innerHTML = `<div class="dlg"><h2>Quitar alertas de ${esc(full(p))}</h2><p class="mut">Deja de aparecer en las alertas. Queda registrado como evento, con tu nombre y la fecha, y se puede revertir desde Diagnóstico › Eventos.</p>
    <div class="fld"><label>Motivo</label><div>${ops.map(([v, l], i) => `<label style="display:flex;align-items:center;gap:8px;font-weight:400;margin:6px 0;color:inherit;font-size:inherit"><input type="radio" name="finm" value="${v}" ${i ? '' : 'checked'} style="width:auto;margin:0;flex:none"> ${l}</label>`).join('')}</div></div>
    <div class="fld"><label for="finf">Fecha del fallecimiento o de la metástasis (si la sabés)</label><input type="date" id="finf"></div>
    <div class="fld"><label for="finn">Nota (opcional)</label><input id="finn" placeholder="Por ejemplo: se atiende en el Hospital X"></div><div id="finerr"></div>
    <div class="row" style="margin-top:14px"><span class="sp"></span><button class="btn" data-act="lbx">Cancelar</button><button class="btn pri" data-act="finok">Quitar alertas</button></div></div>`;
    if (!dlg.open) dlg.showModal()
  },
  async finok(b) {
    const p = P_(S.fin?.pid); if (!p) return; const m = $('input[name=finm]:checked', dlg).value, f = $('#finf').value, nota = $('#finn').value.trim();
    const L = { no: 'No vuelve: se atiende en otro lado', fall: 'Falleció', met: 'Metástasis: sigue con oncología', otro: 'Otro motivo' }[m];
    const put = async (tipo, n) => { const e = p.evs.find(x => x.tipo == tipo && !x.anulado); if (e) await db.updateRec('ev', e, { ...e, ...n }); else await db.insertRec('ev', p, { tipo, ...n }) };
    b.disabled = true;
    try {
      if (m == 'fall') await put('Fallecimiento', { val: 'Sí', fecha: f || '', detalle: nota });
      if (m == 'met') { const e = p.evs.find(x => x.tipo == 'Metástasis' && !x.anulado); await put('Metástasis', { val: 'Sí', fecha: f || e?.fecha || '', detalle: nota || e?.detalle || '' }) }
      await put(PERDIDO, { val: 'Sí', fecha: today(), detalle: L + (nota ? '. ' + nota : '') });
      dlg.close(); say('Listo: ya no aparece en las alertas.')
    } catch (err) { b.disabled = false; $('#finerr').innerHTML = `<div class="err">${esc(err.conflict ? 'Otro usuario cambió este paciente. Cerrá, actualizá y volvé a intentar.' : err.message)}</div>`; return }
    render()
  },
  odmore() { S.odMore = (S.odMore || 6) + 20; render() },
  orden(b) { const p = P_(b.dataset.p); if (!p) return; dlg.innerHTML = ordenForm(p); if (!dlg.open) dlg.showModal() },
  async ordpdf(b) {
    const p = P_(b.dataset.p); if (!p) return;
    const v = { firm: $('#orf').value, fecha: $('#ord').value || today(), items: $('#ori').value.trim(), dx: $('#orx').value.trim() };
    if (!v.items) { $('#orerr').innerHTML = '<div class="err">Escribí al menos un estudio.</div>'; return }
    b.disabled = true;
    try {
      const r = await ordenPDF(p, v), a = document.createElement('a'); a.href = URL.createObjectURL(r.blob); a.download = r.nombre; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
      await db.insertRec('sist', p, { fecha: v.fecha, estudio: ORD, resultado: 'Sin dato', detalle: `Orden emitida, firma ${MEDICOS[v.firm].nombre}: ${v.items.split('\n').filter(Boolean).join(' + ')}`, prox: '' });
      const mail = String(p.mail || '').includes('@');
      dlg.innerHTML = `<div class="dlg" style="max-width:520px"><h2>Orden lista</h2><p>Se descargó <b>${esc(r.nombre)}</b>. Revisala antes de mandarla.${r.sinFirma ? ' <span class="chip am">sin firma</span> Todavía no se cargó la firma del médico en la base.' : ''}</p>
      <p class="mut">Quedó registrada en Diagnóstico › Vigilancia sistémica, y el aviso vuelve en 6 meses.</p>
      ${mail ? `<p class="mut">El botón abre un mail para ${esc(p.mail)} con el texto listo: adjuntá el PDF que se descargó y envialo.</p>` : '<p class="note">El paciente no tiene mail cargado: cargalo en Datos del paciente para enviarle la orden.</p>'}
      <div class="row" style="margin-top:14px"><span class="sp"></span><button class="btn" data-act="lbx">Cerrar</button>${mail ? `<a class="btn pri" href="${esc(ordenMail(p, v))}" data-act="lbx">Abrir mail al paciente</a>` : ''}</div></div>`
    } catch (err) { b.disabled = false; $('#orerr').innerHTML = `<div class="err">${esc(err.message)}</div>`; return }
    render()
  },
  evpaste() {
    const r = parseEvo($('#tlev').value, DOCS()); const box = $('#evres');
    if (!r || !r.ok.length && !r.sist.length) { box.innerHTML = '<div class="err">No reconocí ningún dato. Fijate que el texto empiece con la línea "dd-mm-aaaa hh:mm - Intervino el Dr. ...".</div>'; return }
    const setv = (id, v) => { const el = document.getElementById(id); if (el && v) el.value = v };
    setv('cons-fecha', r.fecha); if (r.medico) setv('cons-medico', r.medico);
    for (const [k, v] of Object.entries(r.eyes)) for (const o of ['od', 'oi']) setv(`cons-${k}-${o}`, v[o]);
    const ob = document.getElementById('cons-obs'); if (ob && r.texto && !ob.value.includes(r.texto)) ob.value = (ob.value ? ob.value + '\n\n' : '') + 'Evolución copiada de Treelan:\n' + r.texto;
    S.evp = { sist: r.sist };
    box.innerHTML = `<p class="sm-t" style="margin:10px 0 4px">Completé: <b>${esc(r.ok.join(', ') || 'nada de la consulta')}</b>. El texto completo quedó en Observaciones.</p>${r.sist.length ? `<label style="display:flex;gap:8px;align-items:flex-start;font-weight:400;color:inherit;font-size:inherit;margin-top:6px"><input type="checkbox" id="evsist" checked style="width:auto;margin:3px 0 0;flex:none"><span>Al guardar, cargar también en Vigilancia sistémica:<br>${r.sist.map(x => `<b>${esc(x.estudio)}</b> (${esc(x.resultado)}): ${esc(x.detalle)}`).join('<br>')}</span></label>` : ''}`
  },
  async dbxconnect() { try { await db.dropboxIrAConectar() } catch (e) { say(e.message) } },
  impgo() { importar() }, async impver() { location.hash = 'inicio'; await start() }, impundo(b) { deshacer(b.dataset.id) }, cobgo() { cargarCoberturas() }, corrgo() { aplicarCorrecciones() },
  forgot() { vLogin('', 'reset') }, backlogin() { vLogin() }
};
document.addEventListener('click', e => {
  const tr = e.target.closest('tr[data-go]'); if (tr) { location.hash = tr.dataset.go; return }
  const th = e.target.closest('th[data-sort]'); if (th) { const k = th.dataset.sort; S.sort = [k, S.sort[0] == k ? -S.sort[1] : 1]; render(); return }
  const b = e.target.closest('[data-act]'); if (!b || b.tagName == 'SELECT' || b.disabled) return; const c = cur();
  act[b.dataset.act]?.(b, c.p, c)
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, btn = $('button[type=submit]', f); btn.disabled = true;
  if (f.id == 'flogin') { try { await db.signIn($('#lmail').value.trim(), $('#lpw').value); await start() } catch (err) { vLogin(err.message) } }
  if (f.id == 'freset') { try { await db.sendReset($('#lmail').value.trim()); vLogin('Si el mail pertenece a un usuario, te enviamos un enlace para elegir una contraseña nueva.') } catch (err) { vLogin(err.message, 'reset') } }
  if (f.id == 'fpw') { const a = $('#pw1').value; if (a != $('#pw2').value) { $('#pwerr').innerHTML = '<div class="err">Las dos contraseñas no coinciden.</div>'; btn.disabled = false; return } try { await db.setPassword(a); dlg.close(); say('Contraseña cambiada.') } catch (err) { $('#pwerr').innerHTML = `<div class="err">${esc(err.message)}</div>`; btn.disabled = false } }
});
document.addEventListener('keydown', e => {
  const tr = e.target.closest && e.target.closest('tr[data-go]'); if (tr && e.key == 'Enter') location.hash = tr.dataset.go;
  if (dlg.open && S.lb && $('.lb', dlg) && !/INPUT|SELECT/.test(e.target.tagName) && (e.key == 'ArrowLeft' || e.key == 'ArrowRight')) { const btn = $$('[data-act=lbn]', dlg)[e.key == 'ArrowLeft' ? 0 : 1]; if (btn && !btn.disabled) btn.click() }
});
document.addEventListener('toggle', e => { if (e.target.id == 'audd') S.audOpen = e.target.open }, true);
document.addEventListener('input', e => {
  if (e.target.id == 'stq') { S.st.q = e.target.value; const pos = e.target.selectionStart; render(); const q = $('#stq'); q.focus(); q.setSelectionRange(pos, pos) }
  if (e.target.id == 'q') { S.q = e.target.value; S.page = 0; const pos = e.target.selectionStart; render(); const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos) }
  if (e.target.closest && e.target.closest('[id^=np-]') && S.nw) { Object.assign(S.nw.pac, readF(SP.pac, 'np')); $('#dupbox').innerHTML = dupCheck(S.nw.pac) }
});
document.addEventListener('change', async e => {
  const t = e.target, c = cur();
  if (t.id == 'upf') { addFiles(curCtx(), [...t.files]); return }
  if (t.id == 'impf' && t.files[0]) { leerArchivo(t.files[0]); return }
  if (t.id == 'cobf' && t.files[0]) { leerCoberturas(t.files[0]); return }
  if (t.id == 'corrf' && t.files[0]) { leerCorrecciones(t.files[0]); return }
  if (t.id == 'tl' && S.nw) S.nw.tl = t.value;
  if (t.id == 'docf' && t.files[0] && c.p) { const f = t.files[0]; S.docNew = { pid: c.p.id, file: f, nombre: f.name.replace(/\.[^.]+$/, ''), ext: (f.name.match(/\.[^.]+$/) || [''])[0].toLowerCase() }; render(); return }
  if (t.id == 'ntc') { nwRead(); S.nw.conTrat = t.checked; render(); return }
  if (t.dataset.up != null) { const ctx = curCtx(), f = ctx.files[+t.dataset.up]; f[t.dataset.f] = t.value; const y = scrollY; $('#uprows').innerHTML = upRows(ctx, c.v == 'pat' ? c.p : { hc: S.nw.pac.hc || '000000', ape: (S.nw.pac.ape || 'APELLIDO').toUpperCase(), nom: S.nw.pac.nom || 'Nombre' }); scrollTo(0, y); hydrate(); return }
  if (t.dataset.actCh == 'cmp') { S[t.id] = t.value; render() }
  if (t.dataset.actCh == 'ci') { S.ci[t.id.slice(2)] = t.value; render() }
  if (t.dataset.actCh == 'st') { S.st[t.id.slice(3)] = t.value; S.stMore = 20; render() }
  if (t.dataset.actCh == 'lbv' || t.dataset.actCh == 'lbf') {
    const q = P_(S.lb.pid), im = q.imgs.find(i => i.id == S.lb.iid); let patch;
    if (t.dataset.actCh == 'lbv') { const [vt, vid] = t.value.split(':'); patch = { vinc_tipo: vt || null, vinc_id: vid || null } } else patch = { [t.dataset.f]: t.value || null };
    try { await db.updateRaw('img', im, patch); say('Imagen actualizada.') } catch (err) { say(err.conflict ? 'Otro usuario cambió esta imagen. Actualizá los datos.' : err.message) }
    render(); openLB(q, im.id)
  }
});
document.addEventListener('paste', e => { if (e.target.id == 'tl') setTimeout(() => tlRun(render), 0) });
document.addEventListener('dragover', e => { const d = e.target.closest && e.target.closest('#drop'); if (d) { e.preventDefault(); d.classList.add('over') } });
document.addEventListener('dragleave', e => { const d = e.target.closest && e.target.closest('#drop'); if (d) d.classList.remove('over') });
document.addEventListener('drop', e => { const d = e.target.closest && e.target.closest('#drop'); if (d) { e.preventDefault(); addFiles(curCtx(), [...e.dataTransfer.files]) } });
dlg.addEventListener('close', () => { S.lb = null });
addEventListener('beforeunload', e => { if (S.edit || S.nw) { e.preventDefault(); e.returnValue = '' } });
boot();
