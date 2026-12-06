// Función del servidor: único puente entre la app y Dropbox.
// La clave de Dropbox vive acá (secretos de Supabase) y nunca llega al navegador.
// Solo usa la API oficial; abre archivos con enlaces temporales (4 h) y jamás crea enlaces compartidos.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-args",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, "content-type": "application/json" } });
const fail = (m: string, status = 400) => json({ error: m }, status);

// Clave con permisos de servidor (nunca sale de acá): para leer la conexión guardada.
function admin() {
  let k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  try { k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default ?? k; } catch (_) { /* clave antigua */ }
  return createClient(Deno.env.get("SUPABASE_URL")!, k, { auth: { persistSession: false } });
}
let tok = { v: "", exp: 0 };
async function token(): Promise<string> {
  if (tok.v && tok.exp > Date.now() + 60_000) return tok.v;
  // 1) conexión hecha con el botón "Conectar Dropbox" (sin secreto de app: PKCE)
  const { data: c } = await admin().from("dropbox_conexion").select("app_key,refresh_token").eq("id", 1).maybeSingle();
  let body: URLSearchParams;
  if (c) body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: c.refresh_token, client_id: c.app_key });
  else {
    // 2) o credenciales cargadas como secretos del servidor
    const key = Deno.env.get("DROPBOX_APP_KEY"), sec = Deno.env.get("DROPBOX_APP_SECRET"), ref = Deno.env.get("DROPBOX_REFRESH_TOKEN");
    if (!key || !sec || !ref) throw new Error("Dropbox todavía no está conectado.");
    body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: ref, client_id: key, client_secret: sec });
  }
  const r = await fetch("https://api.dropboxapi.com/oauth2/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
  if (!r.ok) throw new Error("Dropbox rechazó la autorización. Hay que volver a conectar la cuenta.");
  const j = await r.json(); tok = { v: j.access_token, exp: Date.now() + j.expires_in * 1000 }; return tok.v;
}
// Los encabezados HTTP solo admiten ASCII: Dropbox pide escapar el resto como \uXXXX.
const arg = (o: unknown) => JSON.stringify(o).replace(/[\u007f-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
function base(t: string): Record<string, string> {
  const h: Record<string, string> = { authorization: "Bearer " + t };
  const ns = Deno.env.get("DROPBOX_ROOT_NAMESPACE");
  if (ns) h["Dropbox-API-Path-Root"] = JSON.stringify({ ".tag": "root", root: ns });
  return h;
}
async function rpc(path: string, body: unknown) {
  const r = await fetch("https://api.dropboxapi.com/2/" + path, { method: "POST", headers: { ...base(await token()), "content-type": "application/json" }, body: body === null ? "null" : JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(/not_found/.test(t) ? "El archivo ya no está en Dropbox." : "Dropbox respondió con un error: " + t.slice(0, 200));
  return JSON.parse(t);
}
const meta = (m: any) => ({ id: m.id, name: m.name, path: m.path_display, content_hash: m.content_hash, size: m.size, client_modified: m.client_modified });

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function guardarBackup(req: Request, a: any) {
  const pass = Deno.env.get("BACKUP_PASSPHRASE") ?? "";
  if (pass.length < 12) return fail("Falta configurar BACKUP_PASSPHRASE en los secretos de las funciones.", 500);
  const esperado = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pass)));
  if ((req.headers.get("x-backup-auth") ?? "") !== esperado) return fail("No autorizado.", 401);
  const nombre = String(a.nombre ?? "");
  if (!/^registro-tumores-\d{4}-\d{2}-\d{2}\.dump\.gpg$/.test(nombre)) return fail("Nombre de copia inválido.");
  const dir = Deno.env.get("BACKUP_DROPBOX_FOLDER") ?? "/AI/Backups registro tumores";
  const r = await fetch("https://content.dropboxapi.com/2/files/upload", {
    method: "POST",
    headers: { ...base(await token()), "content-type": "application/octet-stream", "Dropbox-API-Arg": arg({ path: dir + "/" + nombre, mode: "overwrite", mute: true }) },
    body: req.body,
  });
  const t = await r.text();
  if (!r.ok) return fail("Dropbox no aceptó la copia: " + t.slice(0, 200), 502);
  const subido = JSON.parse(t);
  // Se guardan las copias de los últimos 35 días y la del día 1 de cada mes, sin límite.
  const borradas: string[] = [];
  try {
    let j = await rpc("files/list_folder", { path: dir });
    const todos: any[] = [...j.entries];
    while (j.has_more) { j = await rpc("files/list_folder/continue", { cursor: j.cursor }); todos.push(...j.entries); }
    const limite = new Date(Date.now() - 35 * 864e5).toISOString().slice(0, 10);
    for (const e of todos) {
      const m = /^registro-tumores-(\d{4}-\d{2}-(\d{2}))\.dump\.gpg$/.exec(e.name);
      if (e[".tag"] === "file" && m && m[1] < limite && m[2] !== "01") { await rpc("files/delete_v2", { path: e.path_lower }); borradas.push(e.name); }
    }
  } catch (_) { /* la limpieza puede esperar a mañana */ }
  return json({ ok: true, nombre: subido.name, tamano: subido.size, borradas });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    // Copia de seguridad nocturna (GitHub Actions): sube el volcado ya cifrado a la carpeta de copias.
    // No hay usuario: se autoriza con la huella SHA-256 de la contraseña de las copias (secreto BACKUP_PASSPHRASE).
    const xa0 = req.headers.get("x-args");
    if (xa0 && JSON.parse(decodeURIComponent(xa0)).accion === "guardar_backup") return await guardarBackup(req, JSON.parse(decodeURIComponent(xa0)));
    // Solo usuarios activos del registro.
    const pub = req.headers.get("apikey") || Deno.env.get("SUPABASE_ANON_KEY") || "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, pub, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: ok } = await sb.rpc("es_usuario");
    if (ok !== true) return fail("No autorizado.", 401);

    const xa = req.headers.get("x-args");
    const a = xa ? JSON.parse(decodeURIComponent(xa)) : await req.json();

    if (a.accion === "conectar") {
      const { data: adm } = await sb.rpc("es_admin");
      if (adm !== true) return fail("Solo el administrador puede conectar Dropbox.", 403);
      const r = await fetch("https://api.dropboxapi.com/oauth2/token", {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code: String(a.code), client_id: String(a.app_key), code_verifier: String(a.verifier), redirect_uri: String(a.redirect_uri) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.refresh_token) return fail("Dropbox no aceptó la conexión: " + (j.error_description || j.error || r.status), 400);
      const { data: u } = await sb.auth.getUser();
      const { error } = await admin().from("dropbox_conexion").upsert({ id: 1, app_key: String(a.app_key), refresh_token: j.refresh_token, conectado_por: u.user?.id ?? null, conectado_en: new Date().toISOString() });
      if (error) return fail("No se pudo guardar la conexión: " + error.message, 500);
      tok = { v: "", exp: 0 };
      const acc = await rpc("users/get_current_account", null);
      await admin().from("dropbox_conexion").update({ cuenta: acc.email }).eq("id", 1);
      return json({ conectado: true, cuenta: acc.email });
    }
    // Último backup nocturno guardado en Dropbox (para mostrarlo en la app y avisar si no corrió).
    if (a.accion === "ultimo_backup") {
      const dir = Deno.env.get("BACKUP_DROPBOX_FOLDER") ?? "/AI/Backups registro tumores";
      let j: any;
      try { j = await rpc("files/list_folder", { path: dir }); } catch (e) { return json({ ultimo: null, cantidad: 0, error: (e as Error).message }); }
      const todos: any[] = [...j.entries];
      while (j.has_more) { j = await rpc("files/list_folder/continue", { cursor: j.cursor }); todos.push(...j.entries); }
      const copias = todos.filter((e) => e[".tag"] === "file" && /^registro-tumores-\d{4}-\d{2}-\d{2}\.dump\.gpg$/.test(e.name))
        .sort((x, y) => String(y.server_modified).localeCompare(String(x.server_modified)));
      const u = copias[0];
      return json({ ultimo: u ? { nombre: u.name, fecha: u.server_modified, tamano: u.size } : null, cantidad: copias.length });
    }
    if (a.accion === "estado") {
      try { const acc = await rpc("users/get_current_account", null); return json({ conectado: true, cuenta: acc.email }); }
      catch (e) { return json({ conectado: false, error: (e as Error).message }); }
    }
    if (a.accion === "subir") {
      const { data: conf } = await sb.from("config").select("clave,valor");
      const dirs = (conf ?? []).filter((c: any) => /^carpeta_/.test(c.clave)).map((c: any) => String(c.valor).toLowerCase() + "/");
      const p = String(a.path || "");
      if (!p.startsWith("/") || p.includes("/../") || !dirs.some((d: string) => p.toLowerCase().startsWith(d))) return fail("Carpeta de destino no permitida.");
      const r = await fetch("https://content.dropboxapi.com/2/files/upload", {
        method: "POST",
        headers: { ...base(await token()), "content-type": "application/octet-stream", "Dropbox-API-Arg": arg({ path: p, mode: "add", autorename: true, mute: true, strict_conflict: false }) },
        body: req.body,
      });
      const t = await r.text();
      if (!r.ok) return fail("Dropbox no aceptó el archivo: " + t.slice(0, 200), 502);
      return json(meta(JSON.parse(t)));
    }
    if (a.accion === "miniaturas") {
      const ids: string[] = (a.ids || []).slice(0, 25).filter((i: string) => /^id:[\w-]+$/.test(i));
      if (!ids.length) return json({ miniaturas: [] });
      const r = await fetch("https://content.dropboxapi.com/2/files/get_thumbnail_batch", {
        method: "POST", headers: { ...base(await token()), "content-type": "application/json" },
        body: JSON.stringify({ entries: ids.map((path) => ({ path, format: "jpeg", size: "w640h480", mode: "fitone_bestfit" })) }),
      });
      if (!r.ok) return fail("Dropbox no devolvió las miniaturas.", 502);
      const j = await r.json();
      return json({ miniaturas: j.entries.map((e: any, i: number) => e[".tag"] === "success" ? { id: ids[i], mime: "image/jpeg", data: e.thumbnail } : { id: ids[i], data: null }) });
    }
    if (a.accion === "enlace") {
      if (!/^id:[\w-]+$/.test(a.id || "")) return fail("Identificador inválido.");
      const j = await rpc("files/get_temporary_link", { path: a.id });
      return json({ link: j.link });
    }
    if (a.accion === "buscar") {
      const hc = String(a.hc || "").trim();
      if (!/^[\w.-]{2,20}$/.test(hc)) return fail("HC inválida.");
      const { data: conf } = await sb.from("config").select("clave,valor").eq("clave", "carpetas_busqueda");
      const roots = String(conf?.[0]?.valor || "").split(";").map((s) => s.trim()).filter(Boolean);
      const re = new RegExp("^" + hc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*[-–_ ]", "i");
      const out: any[] = [];
      for (const root of roots) {
        let j = await rpc("files/search_v2", { query: hc, options: { path: root, max_results: 200, filename_only: true, file_status: "active" } });
        for (let n = 0; n < 5; n++) {
          for (const m of j.matches) { const md = m.metadata?.metadata; if (md?.[".tag"] === "file" && re.test(md.name)) out.push(meta(md)); }
          if (!j.has_more) break;
          j = await rpc("files/search/continue_v2", { cursor: j.cursor });
        }
      }
      // Ecografías exportadas por el ecógrafo sin HC: "Apellido_Nombre_Right (2).jpg" (Right = OD, Left = OI).
      const sinAcento = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const ape = sinAcento(String(a.ape || "")).replace(/[^a-z ]/g, " ").trim(), nom = sinAcento(String(a.nom || "")).replace(/[^a-z ]/g, " ").trim().split(/\s+/)[0] || "";
      if (ape.length >= 2 && nom.length >= 2) {
        const pat = new RegExp("^" + ape.split(/\s+/).join("[ _-]+") + "[ _-]+" + nom + "[ _-]+(right|left)\\b|^" + ape.split(/\s+/).join("[ _-]+") + "[ _-]+" + nom + "[ _-]+(right|left)[_ (.]", "i");
        const vistos = new Set(out.map((o) => o.id));
        for (const root of roots) {
          let j = await rpc("files/search_v2", { query: ape.split(/\s+/)[0] + " " + nom, options: { path: root, max_results: 200, filename_only: true, file_status: "active" } });
          for (let n = 0; n < 5; n++) {
            for (const m of j.matches) { const md = m.metadata?.metadata; if (md?.[".tag"] === "file" && pat.test(sinAcento(md.name)) && !vistos.has(md.id)) { vistos.add(md.id); out.push({ ...meta(md), por_nombre: true }); } }
            if (!j.has_more) break;
            j = await rpc("files/search/continue_v2", { cursor: j.cursor });
          }
        }
      }
      return json({ archivos: out });
    }
    return fail("Acción desconocida.");
  } catch (e) {
    return fail((e as Error).message || "Error", 500);
  }
});
