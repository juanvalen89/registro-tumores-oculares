// Acceso a la base (Supabase) y a Dropbox (por medio de la función del servidor).
import { createClient } from '@supabase/supabase-js';
import { P, S, SP, userName, fmtTs } from './state.js';

const URL_ = import.meta.env.VITE_SUPABASE_URL, KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configurado = !!(URL_ && KEY);
export const sb = configurado ? createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;

const camel = s => s.replace(/_([a-z])/g, (m, c) => c.toUpperCase());
const snake = s => s.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
const T = { pac: 'pacientes', les: 'lesiones', trat: 'tratamientos', med: 'mediciones', ev: 'eventos', cons: 'consultas', eco: 'ecografias', hal: 'ecografias', sist: 'estudios_sistemicos', img: 'imagenes', doc: 'documentos', dup: 'revision_padron' };
const ARR = { les: 'les', trat: 'trats', med: 'meds', ev: 'evs', cons: 'cons', eco: 'ecos', sist: 'sist', img: 'imgs', doc: 'docs' };
export const arrOf = (p, k) => p[ARR[k == 'hal' ? 'eco' : k]];
const FIELDS = { pac: SP.pac, les: [...SP.les, ...SP.fr], trat: [...SP.trat, ...SP.placa], med: SP.med, eco: SP.eco, sist: SP.sist, ev: SP.ev, cons: [...SP.cons1, ...SP.cons2] };
const EYES = SP.eyes.map(f => f[0]), HAL = SP.hal.map(f => f[0]);
const KEEPNUM = new Set(['version', 'tamano']);

function nice(e) {
  const m = e?.message || String(e);
  if (e?.code == '23505') return new Error(/hc/.test(m) ? 'Ya existe un paciente con esa HC.' : /huella|archivo/.test(m) ? 'Ese archivo ya está vinculado.' : 'Ya existe un registro igual.');
  const k = m.match(/^(REGISTRO_ANULADO|CONFLICTO_VERSION|SOLO_ADMIN|FALTA_MOTIVO|ORIGINAL_PROTEGIDO): (.*)/); if (k) return new Error(k[2][0].toUpperCase() + k[2].slice(1) + '.');
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return new Error('No hay conexión con el servidor. Revisá internet y volvé a intentar: no se guardó nada.');
  if (/JWT|expired|not authenticated/i.test(m)) return new Error('La sesión venció. Volvé a iniciar sesión.');
  return new Error(m)
}

/* ---------- conversión fila de la base <-> objeto de la interfaz ---------- */
export function fromDb(kind, row) {
  const o = {};
  for (const k in row) { const v = row[k]; o[camel(k)] = v == null ? '' : typeof v == 'number' && !KEEPNUM.has(k) ? String(v) : v }
  o.anulado = row.anulado_en ? { por: userName(row.anulado_por), cuando: fmtTs(row.anulado_en), motivo: row.anulado_motivo || '' } : null;
  if (kind == 'med') { o.valid = row.validada ? { por: userName(row.valid_por), cuando: fmtTs(row.valid_en) } : null; o.desc = !!row.descartada }
  if (kind == 'cons') { for (const e of EYES) o[e] = { od: row[e + '_od'] ?? '', oi: row[e + '_oi'] ?? '' }; o.revs = [] }
  if (kind == 'eco') { o.hal = {}; for (const h of HAL) o.hal[h] = row['hal_' + h] ?? '' }
  if (kind == 'img' || kind == 'doc') { o.vinc = row.vinc_tipo ? row.vinc_tipo + ':' + row.vinc_id : ''; o.hash = row.content_hash || ''; o.ext = (String(row.nombre || '').match(/\.[^.]+$/) || [''])[0].toLowerCase() }
  return o
}
export function toDb(kind, n, isNew) {
  const out = {};
  for (const [k, l, t = 'text', , fl = {}] of FIELDS[kind] || []) {
    if (fl.ro || !(k in n) || (kind == 'ev' && k == 'tipo' && !isNew)) continue; let v = n[k];
    if (t == 'chk') v = !!v;
    else {
      v = String(v ?? '').trim();
      if (t == 'num') { v = v.replace(',', '.'); if (v !== '' && isNaN(Number(v))) throw new Error(`${l}: tiene que ser un número.`); v = v === '' ? null : Number(v) }
      else if (v === '') v = null
    }
    out[snake(k)] = v
  }
  if (kind == 'cons') for (const e of EYES) if (n[e]) { out[e + '_od'] = n[e].od?.trim() || null; out[e + '_oi'] = n[e].oi?.trim() || null }
  if (n.hal && (kind == 'eco' || kind == 'hal')) for (const h of HAL) out['hal_' + h] = n.hal[h] || null;
  return out
}
const fromRev = r => ({ snap: fromDb('cons', r.snap), por: userName(r.reemplazada_por), cuando: fmtTs(r.reemplazada_en) });

/* ---------- lectura ----------
   La fila completa de Access (access_original) no se muestra en ninguna pantalla: no se descarga.
   Si la base tuviera otras columnas (cambio hecho a mano), se vuelve a pedir todo con '*'. */
const META = 'version,creado_por,creado_en,modificado_por,modificado_en,anulado_por,anulado_en,anulado_motivo,lote_id';
const COLS = {
  tratamientos: 'id,paciente_id,fecha,tipo,proc,ojo,ojo_orig,deriv,edad,av_ini,av_max,ttt,paaf,paaf_tipo,ind_enucl,result,complic,observ,id_access,isotopo,diam,modelo,d_apex,d_esc,horas,f_retiro,fisico,tumoral,' + META,
  ecografias: 'id,paciente_id,fecha,ojo,ojo_orig,dr,cod_orig,primera,obs,informe,id_access,hal_reflect,hal_excav,hal_dr,hal_extra,hal_forma,' + META
};
let colsOk = true;
async function all(table, mod) {
  const out = [];
  for (let i = 0; ; i += 1000) {
    let q = sb.from(table).select(colsOk && COLS[table] || '*'); if (mod) q = mod(q);
    const { data, error } = await q.order(table == 'config' ? 'clave' : 'id').range(i, i + 999);
    if (error && colsOk && COLS[table] && (error.code == '42703' || /column/i.test(error.message))) { colsOk = false; return all(table, mod) }
    if (error) throw nice(error); out.push(...data); if (data.length < 1000) break
  }
  return out
}
// Marca de tiempo del último cambio visto (hora del servidor): la próxima actualización trae solo lo posterior.
function marcar(rows) { for (const r of rows) for (const t of [r.creado_en, r.modificado_en]) { const v = t ? Date.parse(t) : 0; if (v > (S.marca || 0)) S.marca = v } }
function build(pr, kids) {
  const p = fromDb('pac', pr);
  for (const [k, a] of Object.entries(ARR)) p[a] = (kids[k] || []).map(r => fromDb(k, r));
  // cirugías de Access que no son del tumor: antecedentes de solo lectura, aparte de los tratamientos
  p.otras = p.trats.filter(t => t.tumoral === false); p.trats = p.trats.filter(t => t.tumoral !== false);
  for (const c of p.cons) c.revs = (kids.rev || []).filter(r => r.consulta_id == c.id).sort((a, b) => b.version - a.version).map(fromRev);
  return p
}
const KT = { les: 'lesiones', trat: 'tratamientos', med: 'mediciones', ev: 'eventos', cons: 'consultas', eco: 'ecografias', sist: 'estudios_sistemicos', img: 'imagenes', doc: 'documentos' };

export async function loadAll() {
  const [perf, conf] = await Promise.all([all('perfiles'), all('config')]);
  S.users = perf; S.config = Object.fromEntries(conf.map(c => [c.clave, c.valor]));
  const { data: { user } } = await sb.auth.getUser();
  S.me = perf.find(u => u.id == user?.id && u.activo) || null;
  if (!S.me) return false;
  // las versiones anteriores de las consultas se traen al abrir cada ficha, no al entrar
  const [pacs, dups, acc, ...kids] = await Promise.all([all('pacientes'), all('revision_padron'),
  sb.from('accesos').select('paciente_id,cuando').eq('usuario_id', S.me.id).order('cuando', { ascending: false }).limit(60).then(r => r.data || []),
  ...Object.values(KT).map(t => all(t))]);
  const by = {}; Object.keys(KT).forEach((k, i) => { by[k] = new Map(); for (const r of kids[i]) { if (!by[k].has(r.paciente_id)) by[k].set(r.paciente_id, []); by[k].get(r.paciente_id).push(r) } });
  const prev = new Map(P.map(p => [p.id, p]));
  P.length = 0; S.marca = 0; marcar(pacs); kids.forEach(marcar);
  for (const pr of pacs) { if (pr.anulado_en) continue; const k = {}; for (const x in KT) k[x] = by[x].get(pr.id); const p = build(pr, k); const o = prev.get(p.id); if (o) for (const c of p.cons) c.revs = o.cons.find(x => x.id == c.id)?.revs || []; P.push(p) }
  S.dupes = dups.map(d => fromDb('dup', d));
  S.recent = [...new Set(acc.map(a => a.paciente_id))].filter(id => P.some(p => p.id == id));
  S.cargado = true; S.cargadoEn = Date.now();
  return true
}
/* Actualización: trae solo los pacientes con algo nuevo o modificado desde la última carga.
   Si cambió mucho (por ejemplo una importación), recarga todo. Devuelve cuántos pacientes cambiaron. */
export async function loadChanges() {
  if (!S.marca) { await loadAll(); return -1 }
  const since = new Date(S.marca - 120e3).toISOString(), tabs = ['pacientes', ...Object.values(KT)], pids = new Set(), rows = [];
  const res = await Promise.all(tabs.flatMap(t => ['creado_en', 'modificado_en'].map(c => sb.from(t).select((t == 'pacientes' ? 'id' : 'paciente_id') + ',creado_en,modificado_en').gt(c, since).limit(500).then(r => ({ t, r })))));
  for (const { t, r } of res) { if (r.error) throw nice(r.error); if (r.data.length >= 500) { await loadAll(); return -1 } for (const x of r.data) { pids.add(t == 'pacientes' ? x.id : x.paciente_id); rows.push(x) } }
  if (pids.size > 40) { await loadAll(); return -1 }
  for (const id of pids) await loadPatient(id);
  marcar(rows); S.dupes = (await all('revision_padron')).map(d => fromDb('dup', d)); S.cargadoEn = Date.now();
  return pids.size
}
export async function loadPatient(id) {
  const [pr, ...kids] = await Promise.all([sb.from('pacientes').select('*').eq('id', id).then(r => r.data?.[0]), ...Object.values(KT).map(t => all(t, q => q.eq('paciente_id', id)))]);
  if (!pr) return null;
  const k = {}; Object.keys(KT).forEach((x, i) => k[x] = kids[i]);
  const ids = k.cons.map(c => c.id);
  k.rev = ids.length ? (await sb.from('consulta_revisiones').select('*').in('consulta_id', ids)).data || [] : [];
  const p = build(pr, k), i = P.findIndex(x => x.id == id);
  // un registro nuevo que se está escribiendo (todavía sin guardar) no se pierde al recargar la ficha
  if (i >= 0) for (const arr of ['trats', 'meds', 'cons', 'sist']) for (const x of P[i][arr] || []) if (x._new) p[arr].push(x);
  if (pr.anulado_en) { if (i >= 0) P.splice(i, 1); return null }
  if (i >= 0) P[i] = p; else P.push(p);
  return p
}
export async function loadAudit(pid) {
  const { data, error } = await sb.from('auditoria').select('id,tabla,accion,usuario_nombre,cuando,campos').eq('paciente_id', pid).order('cuando', { ascending: false }).limit(300);
  if (error) throw nice(error); return data
}
export const logAccess = pid => sb.from('accesos').insert({ paciente_id: pid }).then(() => { }, () => { });

/* ---------- escritura ---------- */
export async function insertRec(kind, p, n, extra = {}) {
  const row = { ...toDb(kind, n, true), ...extra, paciente_id: p.id };
  const { data, error } = await sb.from(T[kind]).insert(row).select();
  if (error) throw nice(error);
  const o = fromDb(kind, data[0]); arrOf(p, kind).push(o); return o
}
/* Actualiza solo si nadie cambió el registro desde que lo leímos (versión). */
export async function updateRaw(kind, o, patch) {
  const { data, error } = await sb.from(T[kind]).update(patch).eq('id', o.id).eq('version', o.version).select();
  if (error) throw nice(error);
  if (!data.length) {
    const cur = (await sb.from(T[kind]).select('*').eq('id', o.id)).data?.[0];
    throw Object.assign(new Error('Otro usuario modificó este registro mientras lo editabas.'), { conflict: true, current: cur })
  }
  const revs = o.revs, f = fromDb(kind == 'hal' ? 'eco' : kind, data[0]);
  for (const k in o) if (!(k in f) && !Array.isArray(o[k])) delete o[k];
  Object.assign(o, f);
  if (kind == 'cons') { const r = await sb.from('consulta_revisiones').select('*').eq('consulta_id', o.id).order('version', { ascending: false }); o.revs = r.data ? r.data.map(fromRev) : revs }
  return o
}
export const updateRec = (kind, o, n) => updateRaw(kind, o, toDb(kind, n, false));
export const anular = (kind, o, motivo) => updateRaw(kind, o, { anulado_motivo: motivo });
export async function altaPaciente(args) {
  const { data, error } = await sb.rpc('alta_paciente', args);
  if (error) throw nice(error); return data
}
export async function resolveDup(d, v) {
  const { data, error } = await sb.from('revision_padron').update({ resuelto: v, resuelto_por: S.me.id, resuelto_en: new Date().toISOString() }).eq('id', d.id).eq('version', d.version).select();
  if (error) throw nice(error); if (data[0]) Object.assign(d, fromDb('dup', data[0]))
}

/* ---------- sesión ---------- */
export const signIn = async (email, password) => { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw new Error(/Invalid login/i.test(error.message) ? 'Mail o contraseña incorrectos.' : nice(error).message) };
export const signOut = () => sb.auth.signOut();
export const setPassword = async password => { const { error } = await sb.auth.updateUser({ password }); if (error) throw nice(error) };
export const sendReset = async email => { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (error) throw nice(error) };

/* ---------- Dropbox (siempre por medio del servidor; el navegador nunca ve la clave) ---------- */
export async function dbx(accion, args = {}, file) {
  const opt = file ? { body: file, headers: { 'x-args': encodeURIComponent(JSON.stringify({ accion, ...args })), 'content-type': 'application/octet-stream' } } : { body: { accion, ...args } };
  const { data, error } = await sb.functions.invoke('dropbox', opt);
  if (error) { let m = error.message; try { const j = await error.context.json(); m = j.error || m } catch (e) { } throw new Error(m) }
  return data
}
/* Último backup nocturno (solo lo consulta el administrador). */
export async function backupEstado() {
  try { const r = await dbx('ultimo_backup'); S.backup = { ...r, horas: r.ultimo ? (Date.now() - Date.parse(r.ultimo.fecha)) / 3600e3 : null } }
  catch (e) { S.backup = { error: /desconocida/i.test(e.message) ? 'falta actualizar la función de Dropbox' : e.message } }
  return S.backup
}
export async function dropboxEstado() {
  try { S.dropbox = await dbx('estado') } catch (e) { S.dropbox = { conectado: false, error: /non-2xx|404|Failed to send/i.test(e.message) ? 'La conexión con Dropbox todavía no está instalada.' : e.message } }
  return S.dropbox
}
/* Conectar Dropbox (administrador): autorización oficial de Dropbox con PKCE, sin secreto en ningún lado.
   Dropbox vuelve a la página con ?code=…; el servidor canjea el código y guarda la credencial donde nadie la ve. */
export const DROPBOX_APP_KEY = import.meta.env.VITE_DROPBOX_APP_KEY || '';
const b64u = a => btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const volver = () => location.origin + '/';
export async function dropboxIrAConectar() {
  if (!DROPBOX_APP_KEY) throw new Error('Falta la clave de la app de Dropbox en la configuración.');
  const verifier = b64u(crypto.getRandomValues(new Uint8Array(48))), state = b64u(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sessionStorage.setItem('dbx_pkce', JSON.stringify({ verifier, state }));
  location.href = 'https://www.dropbox.com/oauth2/authorize?' + new URLSearchParams({ client_id: DROPBOX_APP_KEY, response_type: 'code', token_access_type: 'offline', code_challenge: challenge, code_challenge_method: 'S256', redirect_uri: volver(), state });
}
/* Si la página volvió de Dropbox, termina la conexión. Devuelve un mensaje o null. */
export async function dropboxTerminarConexion() {
  const q = new URLSearchParams(location.search); if (!q.has('code') && !q.has('error')) return null;
  const guardado = JSON.parse(sessionStorage.getItem('dbx_pkce') || 'null'); sessionStorage.removeItem('dbx_pkce');
  history.replaceState(null, '', location.pathname + '#inicio');
  if (q.has('error')) return 'No se conectó Dropbox: ' + (q.get('error_description') || q.get('error'));
  if (!guardado || guardado.state != q.get('state')) return 'No se pudo verificar la respuesta de Dropbox. Probá conectar de nuevo.';
  const r = await dbx('conectar', { code: q.get('code'), verifier: guardado.verifier, redirect_uri: volver(), app_key: DROPBOX_APP_KEY });
  return 'Dropbox conectado con la cuenta ' + r.cuenta + '.';
}
/* Huella de contenido de Dropbox: SHA-256 de los SHA-256 de cada bloque de 4 MB. */
export async function contentHash(file) {
  const B = 4 * 1024 * 1024, parts = [];
  for (let i = 0; i < file.size || i == 0; i += B) { parts.push(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.slice(i, i + B).arrayBuffer()))); if (!file.size) break }
  const all_ = new Uint8Array(parts.length * 32); parts.forEach((x, i) => all_.set(x, i * 32));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', all_))].map(b => b.toString(16).padStart(2, '0')).join('')
}
const thumbs = new Map(), links = new Map();
export const thumbOf = id => thumbs.get(id);
export async function loadThumbs(ids) {
  ids = [...new Set(ids)].filter(i => !thumbs.has(i));
  for (let i = 0; i < ids.length; i += 25) {
    const r = await dbx('miniaturas', { ids: ids.slice(i, i + 25) });
    for (const t of r.miniaturas) thumbs.set(t.id, t.data ? 'data:' + (t.mime || 'image/jpeg') + ';base64,' + t.data : null)
  }
}
export async function tempLink(id) {
  const c = links.get(id); if (c && c.t > Date.now()) return c.link;
  const r = await dbx('enlace', { id }); links.set(id, { link: r.link, t: Date.now() + 3.5 * 3600e3 }); return r.link
}
