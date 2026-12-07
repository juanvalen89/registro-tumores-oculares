/* Pantalla de importación (solo administrador): carga el archivo que arma importacion/importar.py. */
import { S, P, esc, full, isAdmin } from './state.js';
import { sb, updateRaw } from './db.js';

const ORDEN = ['pacientes', 'lesiones', 'tratamientos', 'ecografias', 'mediciones', 'consultas', 'eventos', 'revision_padron'];
const NOMBRE = { pacientes: 'Pacientes', lesiones: 'Lesiones', tratamientos: 'Tratamientos y cirugías', ecografias: 'Ecografías', mediciones: 'Mediciones', consultas: 'Consultas históricas', eventos: 'Eventos', revision_padron: 'Casos para revisar' };
const TANDA = 150;

export function vImp() {
  if (!isAdmin()) return '<div class="empty">Solo el administrador puede importar datos.</div>';
  const I = S.imp || {};
  const d = I.doc, lotes = I.lotes;
  if (!lotes && !I.cargandoLotes) cargarLotes();
  const res = d ? Object.entries(d.resumen || {}).filter(([, v]) => typeof v != 'object') : [];
  return `<p class="sm-t"><a href="#inicio">← Pacientes</a></p><h1>Importar la base de Access</h1>
  <p class="mut">Carga el archivo que se arma a partir de la base Access y de Treelan. La base Access no se modifica. Cada carga queda registrada como un lote, y un lote se puede deshacer mientras nadie haya modificado nada de lo que trajo.</p>
  <div class="sec card"><h2>1. Elegir el archivo</h2>
   <div class="fld"><label for="impf">Archivo de importación (.json)</label><input type="file" id="impf" accept=".json,application/json" ${I.corriendo ? 'disabled' : ''}></div>
   ${I.err ? `<div class="err">${esc(I.err)}</div>` : ''}
   ${d ? `<p class="note">Armado el ${esc(d.generado || '')} desde ${esc(d.fuente || '')}.</p>
   <div class="scroll"><table class="t"><thead><tr><th>Tabla</th><th class="num">Filas</th><th class="num">Cargadas</th></tr></thead><tbody>
   ${ORDEN.map(t => `<tr><td>${NOMBRE[t]}</td><td class="num">${(d.tablas[t] || []).length.toLocaleString('es-AR')}</td><td class="num">${I.hechas?.[t] != null ? I.hechas[t].toLocaleString('es-AR') : '—'}</td></tr>`).join('')}</tbody></table></div>
   <h3 style="margin-top:14px">Resumen</h3><div class="dl">${res.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(String(v))}</b></div>`).join('')}</div>` : ''}
  </div>
  ${d ? `<div class="sec card"><h2>2. Importar</h2>
   ${I.fin ? `<div class="ok">${esc(I.fin)}</div><div class="row" style="margin-top:10px"><button class="btn pri" data-act="impver">Ver los pacientes</button></div>`
      : `<p class="note">Tarda unos minutos. No cierres la página hasta que termine.</p><div class="row"><button class="btn pri" data-act="impgo" ${I.corriendo ? 'disabled' : ''}>${I.corriendo ? 'Importando… ' + esc(I.prog || '') : 'Importar ' + (d.tablas.pacientes || []).length + ' pacientes'}</button></div>`}
  </div>` : ''}
  ${vCob()}
  <div class="sec card"><h2>Lotes importados</h2>
   ${!lotes ? '<div class="empty">Cargando…</div>' : lotes.length ? `<div class="scroll"><table class="t"><thead><tr><th>Fecha</th><th>Nombre</th><th>Archivo</th><th>Estado</th><th></th></tr></thead><tbody>
   ${lotes.map(l => `<tr><td class="nw">${esc(new Date(l.creado_en).toLocaleString('es-AR'))}</td><td>${esc(l.nombre)}</td><td>${esc(l.archivo || '')}</td><td>${l.resumen?.deshecho_en ? 'Deshecho' : 'Importado'}</td>
   <td>${l.resumen?.deshecho_en ? '' : `<button class="btn sm" data-act="impundo" data-id="${l.id}" ${I.corriendo ? 'disabled' : ''}>Deshacer</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Todavía no se importó nada.</div>'}
  </div>`
}

async function cargarLotes() {
  S.imp = S.imp || {}; S.imp.cargandoLotes = true;
  const { data } = await sb.from('lotes_importacion').select('*').order('creado_en', { ascending: false });
  S.imp.lotes = data || []; S.imp.cargandoLotes = false; S.render?.()
}

export async function leerArchivo(f) {
  S.imp = { lotes: S.imp?.lotes };
  try {
    const d = JSON.parse(await f.text());
    if (d.formato != 'registro-tumores-importacion-1' || !d.tablas) throw new Error('Este archivo no es un archivo de importación del registro.');
    d.archivo = f.name; S.imp.doc = d
  } catch (e) { S.imp.err = e.message.startsWith('Este') ? e.message : 'No se pudo leer el archivo: ' + e.message }
  S.render?.()
}

export async function importar() {
  const I = S.imp, d = I.doc; if (!d || I.corriendo) return;
  const ya = (I.lotes || []).filter(l => !l.resumen?.deshecho_en);
  if (ya.length && !confirm('Ya hay un lote importado que no se deshizo. ¿Importar igual? Si los pacientes ya existen, la carga se va a detener sin cargar nada repetido.')) return;
  I.corriendo = true; I.err = ''; I.hechas = {}; S.render?.();
  try {
    const { data: lote, error } = await sb.rpc('crear_lote', { p_nombre: 'Importación Access', p_archivo: d.archivo, p_resumen: d.resumen });
    if (error) throw error;
    for (const t of ORDEN) {
      const filas = d.tablas[t] || []; I.hechas[t] = 0;
      for (let i = 0; i < filas.length; i += TANDA) {
        I.prog = `${NOMBRE[t]} ${Math.min(i + TANDA, filas.length)} de ${filas.length}`; S.render?.();
        const { data: n, error: e2 } = await sb.rpc('importar_filas', { p_lote: lote, p_tabla: t, p_filas: filas.slice(i, i + TANDA) });
        if (e2) throw new Error(`${NOMBRE[t]}: ${e2.message}`);
        I.hechas[t] += n
      }
    }
    I.fin = `Importación completa: ${I.hechas.pacientes} pacientes.`;
  } catch (e) {
    I.err = 'La importación se detuvo: ' + (e.message || e) + '. Lo que se alcanzó a cargar quedó en un lote incompleto que podés deshacer abajo.';
  }
  I.corriendo = false; I.lotes = null; S.render?.()
}

export async function deshacer(id) {
  if (!confirm('¿Deshacer este lote? Se quitan todos los pacientes y registros que trajo. Solo se puede si nadie los modificó.')) return;
  S.imp.corriendo = true; S.render?.();
  const { error } = await sb.rpc('eliminar_lote', { p_lote: id });
  S.imp.corriendo = false; S.imp.lotes = null;
  if (error) S.imp.err = error.message.replace(/^LOTE_EN_USO: /, 'No se puede deshacer: ');
  else S.imp.fin = '';
  S.render?.()
}

/* ---- Prepagas desde Treelan (archivo coberturas_para_app.tsv que arma importacion/coberturas.py) ----
   Solo cambia pacientes del registro cuya cobertura esté vacía o siga igual a lo que dejó la importación:
   lo que un médico cargó a mano no se toca. Cada cambio pasa por la auditoría como una edición normal. */
const CAB = 'hc\tanterior\tcobertura';
const nh = h => String(h || '').trim().replace(/^0+/, '');

export async function leerCoberturas(f) {
  const C = S.cob = { archivo: f.name };
  try {
    const txt = await f.text(), filas = txt.split(/\r?\n/);
    if (filas[0].trim() != CAB) throw new Error('Este archivo no es el de prepagas de Treelan (coberturas_para_app.tsv).');
    const m = new Map();
    for (const l of filas.slice(1)) { const [hc, ant, cob] = l.split('\t'); if (hc && cob) m.set(nh(hc), { ant: ant || '', cob: cob.trim() }) }
    C.cambiar = []; C.iguales = 0; C.aMano = [];
    for (const p of P) {
      const x = m.get(nh(p.hc)); if (!x) continue;
      const act = (p.cobertura || '').trim();
      if (act == x.cob) C.iguales++;
      else if (!act || act == x.ant.trim()) C.cambiar.push({ p, de: act, a: x.cob });
      else C.aMano.push({ p, de: act, a: x.cob })
    }
    C.prep = C.cambiar.filter(c => c.a != 'PARTICULAR').length
  } catch (e) { C.err = e.message.startsWith('Este') ? e.message : 'No se pudo leer el archivo: ' + e.message }
  S.render?.()
}

function vCob() {
  const C = S.cob || {};
  const fila = c => `<tr><td class="nw">${esc(c.p.hc)}</td><td>${esc(full(c.p))}</td><td>${esc(c.de || '—')}</td><td>${esc(c.a)}</td></tr>`;
  const tabla = (l, n = 15) => `<div class="scroll"><table class="t"><thead><tr><th>HC</th><th>Paciente</th><th>Ahora</th><th>Treelan</th></tr></thead><tbody>${l.slice(0, n).map(fila).join('')}</tbody></table></div>${l.length > n ? `<p class="mut sm-t">y ${l.length - n} más</p>` : ''}`;
  return `<div class="sec card"><h2>Prepagas desde Treelan</h2>
   <p class="mut">Completa la cobertura con la prepaga de la ficha de Treelan. En Treelan, cuando dice PARTICULAR, la prepaga suele estar escrita en "Nro Afiliado": se toma ese texto tal cual. Solo se cambian los pacientes con la cobertura vacía o sin tocar desde la importación; lo que se cargó a mano queda igual.</p>
   <div class="fld"><label for="cobf">Archivo coberturas_para_app.tsv</label><input type="file" id="cobf" accept=".tsv,.txt,text/tab-separated-values" ${C.corriendo ? 'disabled' : ''}></div>
   ${C.err ? `<div class="err">${esc(C.err)}</div>` : ''}
   ${C.cambiar ? `<div class="dl" style="margin-top:12px"><div><span>Se actualizan</span><b>${C.cambiar.length} pacientes (${C.prep} con prepaga, ${C.cambiar.length - C.prep} quedan como PARTICULAR)</b></div><div><span>Ya estaban bien</span><b>${C.iguales}</b></div><div><span>Cargados a mano, no se tocan</span><b>${C.aMano.length}</b></div></div>
   ${C.fin ? `<div class="ok">${esc(C.fin)}</div>` : C.cambiar.length ? `<h3 style="margin-top:12px">Cómo quedan</h3>${tabla(C.cambiar)}
   <div class="row" style="margin-top:10px"><button class="btn pri" data-act="cobgo" ${C.corriendo ? 'disabled' : ''}>${C.corriendo ? 'Cargando… ' + esc(C.prog || '') : `Cargar ${C.cambiar.length} coberturas`}</button></div>` : '<p class="mut">No hay nada para cambiar.</p>'}
   ${C.aMano.length ? `<details style="margin-top:12px"><summary>Ver los cargados a mano (${C.aMano.length}, no se tocan)</summary>${tabla(C.aMano, 200)}</details>` : ''}` : ''}
  </div>`
}

export async function cargarCoberturas() {
  const C = S.cob; if (!C?.cambiar || C.corriendo) return;
  C.corriendo = true; C.err = ''; let ok = 0; const mal = [];
  for (let i = 0; i < C.cambiar.length; i++) {
    const c = C.cambiar[i];
    if (i % 10 == 0) { C.prog = `${i} de ${C.cambiar.length}`; S.render?.() }
    try { await updateRaw('pac', c.p, { cobertura: c.a }); ok++ } catch (e) { mal.push(c.p.hc + (e.conflict ? ' (lo cambió otro usuario)' : ': ' + e.message)) }
  }
  C.corriendo = false; C.fin = `Listo: ${ok} coberturas cargadas.` + (mal.length ? ` No se pudieron ${mal.length}: ${mal.slice(0, 10).join(', ')}${mal.length > 10 ? '…' : ''}.` : '');
  S.render?.()
}
