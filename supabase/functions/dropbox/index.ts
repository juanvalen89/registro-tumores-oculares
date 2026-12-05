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

let tok = { v: "", exp: 0 };
async function token(): Promise<string> {
  if (tok.v && tok.exp > Date.now() + 60_000) return tok.v;
  const key = Deno.env.get("DROPBOX_APP_KEY"), sec = Deno.env.get("DROPBOX_APP_SECRET"), ref = Deno.env.get("DROPBOX_REFRESH_TOKEN");
  if (!key || !sec || !ref) throw new Error("Dropbox todavía no está configurado en el servidor.");
  const r = await fetch("https://api.dropboxapi.com/oauth2/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: ref, client_id: key, client_secret: sec }),
  });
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    // Solo usuarios activos del registro.
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: ok } = await sb.rpc("es_usuario");
    if (ok !== true) return fail("No autorizado.", 401);

    const xa = req.headers.get("x-args");
    const a = xa ? JSON.parse(decodeURIComponent(xa)) : await req.json();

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
      return json({ archivos: out });
    }
    return fail("Acción desconocida.");
  } catch (e) {
    return fail((e as Error).message || "Error", 500);
  }
});
