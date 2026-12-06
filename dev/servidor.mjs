// Servidor SOLO para pruebas locales: imita lo mínimo de Supabase (login, tablas, funciones)
// y de la función de Dropbox, contra un PostgreSQL local. No se usa en producción.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';

const pool = new pg.Pool({ host: process.env.PGHOST || '/tmp', port: +(process.env.PGPORT || 5433), user: 'postgres', database: process.env.PGDATABASE || 'registro' });
pg.types.setTypeParser(1082, v => v); // date como texto
pg.types.setTypeParser(1700, v => Number(v)); // numeric como número, igual que PostgREST
pg.types.setTypeParser(20, v => Number(v));
const DBX = path.resolve('dev/dropbox_falso'); fs.mkdirSync(DBX, { recursive: true });
const idx = () => { try { return JSON.parse(fs.readFileSync(DBX + '/_indice.json', 'utf8')) } catch { return {} } };
const ident = s => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error('identificador inválido: ' + s), { status: 400 }); return '"' + s + '"' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = u => `${b64({ alg: 'none' })}.${b64({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.x`;
const claims = req => { const t = (req.headers.authorization || '').replace(/^Bearer /, ''); try { const c = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()); return c.sub ? c : { role: 'anon' } } catch { return { role: 'anon' } } };
const session = u => ({ access_token: token(u), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });

async function asUser(c, fn) {
  const cl = await pool.connect();
  try {
    await cl.query('begin'); await cl.query(`set local role ${c.role == 'authenticated' ? 'authenticated' : 'anon'}`);
    await cl.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(c)]);
    const r = await fn(cl); await cl.query('commit'); return r
  } catch (e) { await cl.query('rollback'); throw e } finally { cl.release() }
}
function where(q, params) {
  const w = [];
  for (const [k, v] of q) {
    if (['select', 'order', 'offset', 'limit', 'columns'].includes(k)) continue;
    const m = v.match(/^(eq|in|gt)\.(.*)$/s); if (!m) throw Object.assign(new Error('filtro no soportado: ' + v), { status: 400 });
    if (m[1] == 'eq') { params.push(m[2]); w.push(`${ident(k)}::text = $${params.length}`) }
    else if (m[1] == 'gt') { params.push(m[2]); w.push(`${ident(k)} > $${params.length}`) }
    else { params.push(m[2].replace(/^\(|\)$/g, '').split(',').map(s => s.replace(/^"|"$/g, ''))); w.push(`${ident(k)}::text = any($${params.length})`) }
  }
  return w.length ? ' where ' + w.join(' and ') : ''
}
async function rest(req, url, body, c) {
  const seg = url.pathname.split('/').filter(Boolean).slice(2), q = url.searchParams;
  if (seg[0] == 'rpc') {
    const args = body || {}, ks = Object.keys(args);
    return asUser(c, async cl => (await cl.query(`select ${ident(seg[1])}(${ks.map((k, i) => `${ident(k)} => $${i + 1}`).join(',')}) as r`, ks.map(k => args[k] === null ? null : typeof args[k] == 'object' ? JSON.stringify(args[k]) : args[k]))).rows[0].r)
  }
  const t = ident(seg[0]), params = [];
  if (req.method == 'GET') {
    const sel = q.get('select') && q.get('select') != '*' ? q.get('select').split(',').map(ident).join(',') : '*';
    const w = where(q, params), ord = q.get('order') ? ' order by ' + q.get('order').split(',').map(o => { const [col, dir] = o.split('.'); return ident(col) + (dir == 'desc' ? ' desc' : '') }).join(',') : '';
    const lim = q.get('limit') ? ` limit ${+q.get('limit')}` : '', off = q.get('offset') ? ` offset ${+q.get('offset')}` : '';
    return asUser(c, async cl => (await cl.query(`select ${sel} from ${t}${w}${ord}${lim}${off}`, params)).rows)
  }
  if (req.method == 'POST') {
    const rows = Array.isArray(body) ? body : [body], cols = [...new Set(rows.flatMap(Object.keys))].map(ident).join(',');
    return asUser(c, async cl => (await cl.query(`insert into ${t} (${cols}) select ${cols} from jsonb_populate_recordset(null::${t}, $1::jsonb) returning *`, [JSON.stringify(rows)])).rows)
  }
  if (req.method == 'PATCH') {
    const cols = Object.keys(body).map(ident).join(','); params.push(JSON.stringify(body)); const w = where(q, params);
    return asUser(c, async cl => (await cl.query(`update ${t} set (${cols}) = (select ${cols} from jsonb_populate_record(null::${t}, $1::jsonb))${w} returning *`, params)).rows)
  }
  throw Object.assign(new Error('método no soportado'), { status: 405 })
}
async function auth(req, url, body, c) {
  const p = url.pathname;
  if (p.endsWith('/token')) {
    if (url.searchParams.get('grant_type') == 'password') { const u = (await pool.query('select id,email from auth.users where email=$1 and clave=$2', [body.email, body.password])).rows[0]; if (!u) throw Object.assign(new Error('Invalid login credentials'), { status: 400 }); return session(u) }
    const u = (await pool.query('select id,email from auth.users where id=$1', [String(body.refresh_token || '').slice(2)])).rows[0]; if (!u) throw Object.assign(new Error('Invalid Refresh Token'), { status: 400 }); return session(u)
  }
  if (p.endsWith('/user')) {
    if (!c.sub) throw Object.assign(new Error('not authenticated'), { status: 401 });
    if (req.method == 'PUT' && body?.password) await pool.query('update auth.users set clave=$1 where id=$2', [body.password, c.sub]);
    return session({ id: c.sub, email: c.email }).user
  }
  if (p.endsWith('/logout')) return null;
  if (p.endsWith('/recover')) return {};
  throw Object.assign(new Error('auth no soportado'), { status: 404 })
}
function dbxHash(buf) { const B = 4 * 1024 * 1024, parts = []; for (let i = 0; i < buf.length; i += B) parts.push(crypto.createHash('sha256').update(buf.subarray(i, i + B)).digest()); return crypto.createHash('sha256').update(Buffer.concat(parts)).digest('hex') }
async function dropbox(req, raw, c) {
  const ok = await asUser(c, async cl => (await cl.query('select es_usuario() ok')).rows[0].ok); if (!ok) throw Object.assign(new Error('No autorizado'), { status: 403 });
  const a = req.headers['x-args'] ? JSON.parse(decodeURIComponent(req.headers['x-args'])) : JSON.parse(raw.toString() || '{}'), I = idx();
  const meta = id => ({ id, name: path.basename(I[id].path), path: I[id].path, content_hash: I[id].hash, size: I[id].size, client_modified: I[id].mod });
  if (a.accion == 'estado') return { conectado: true, cuenta: 'Dropbox de prueba (local)' };
  if (a.accion == 'ultimo_backup') { const h = +(process.env.BACKUP_HORAS || 5); return { ultimo: { nombre: 'registro-tumores-prueba.dump.gpg', fecha: new Date(Date.now() - h * 3600e3).toISOString(), tamano: 1 }, cantidad: 1 } }
  if (a.accion == 'subir') {
    let p = a.path; const taken = () => Object.values(I).some(x => x.path.toLowerCase() == p.toLowerCase()); let n = 1; const ext = path.extname(a.path), base = a.path.slice(0, a.path.length - ext.length);
    while (taken()) p = `${base} (${n++})${ext}`;
    const id = 'id:' + crypto.randomBytes(8).toString('hex'); fs.writeFileSync(path.join(DBX, id.slice(3)), raw);
    I[id] = { path: p, hash: dbxHash(raw), size: raw.length, mod: new Date().toISOString() }; fs.writeFileSync(DBX + '/_indice.json', JSON.stringify(I)); return meta(id)
  }
  if (a.accion == 'miniaturas') return { miniaturas: a.ids.map(id => { if (!I[id]) return { id, data: null }; const e = path.extname(I[id].path).toLowerCase(), mime = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }[e]; return mime ? { id, mime, data: fs.readFileSync(path.join(DBX, id.slice(3))).toString('base64') } : { id, data: null } }) };
  if (a.accion == 'enlace') { if (!I[a.id]) throw Object.assign(new Error('El archivo ya no está en Dropbox.'), { status: 404 }); return { link: `http://localhost:${PORT}/archivo/${a.id.slice(3)}/${encodeURIComponent(path.basename(I[a.id].path))}` } }
  if (a.accion == 'buscar') return { archivos: Object.keys(I).filter(id => new RegExp('^' + a.hc + '\\s*-').test(path.basename(I[id].path))).map(meta) };
  throw Object.assign(new Error('acción desconocida'), { status: 400 })
}
const PORT = +(process.env.PORT || 8787);
http.createServer(async (req, res) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  if (req.method == 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  const url = new URL(req.url, 'http://x'), chunks = []; for await (const ch of req) chunks.push(ch); const raw = Buffer.concat(chunks);
  try {
    if (url.pathname.startsWith('/archivo/')) { const id = url.pathname.split('/')[2], f = path.join(DBX, path.basename(id)), e = path.extname(decodeURIComponent(url.pathname)).toLowerCase(); res.writeHead(200, { ...cors, 'content-type': { '.svg': 'image/svg+xml', '.png': 'image/png', '.pdf': 'application/pdf' }[e] || 'image/jpeg' }); return res.end(fs.readFileSync(f)) }
    const c = claims(req); let out;
    if (url.pathname.startsWith('/functions/v1/dropbox')) out = await dropbox(req, raw, c);
    else { const body = raw.length ? JSON.parse(raw.toString()) : null; out = url.pathname.startsWith('/auth/v1') ? await auth(req, url, body, c) : await rest(req, url, body, c) }
    res.writeHead(out == null ? 204 : 200, { ...cors, 'content-type': 'application/json' }); res.end(out == null ? '' : JSON.stringify(out))
  } catch (e) {
    const st = e.status || (e.code == '42501' ? 403 : e.code == '23505' ? 409 : 400);
    res.writeHead(st, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify({ message: e.message, code: e.code || String(st), error: e.message, error_description: e.message, msg: e.message }))
  }
}).listen(PORT, () => console.log('Servidor de pruebas en http://localhost:' + PORT));
