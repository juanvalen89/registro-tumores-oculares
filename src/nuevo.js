// Alta de paciente en cuatro pasos, con autocompletado desde el encabezado de Treelan.
import { $, esc, pad, today, age, norm, P, S, SP, NV, full, href } from './state.js';
import { form, readF, uploader } from './views.js';
import { toDb, altaPaciente, loadPatient } from './db.js';
import { avisos } from './validar.js';

const NWS = ['Datos personales', 'Diagnóstico y medición inicial', 'Tratamiento', 'Imágenes'];
export function vNew() {
  const n = S.nw || (S.nw = { step: 0, pac: { sexo: 'Sin dato', iris: 'Sin dato', estado: 'Confirmada' }, les: { medico: S.me.nombre }, med: { fuente: 'Carga manual' }, trat: {}, conTrat: false, files: [], link: false, err: '' });
  const tp = { hc: n.pac.hc || '000000', ape: (n.pac.ape || 'APELLIDO').toUpperCase(), nom: n.pac.nom || 'Nombre' };
  const body = [() => `<div class="edit" style="margin-bottom:18px"><h3>Pegar desde Treelan</h3><p class="note" style="margin:4px 0 10px">Copiá el encabezado de la ficha de Treelan (desde "HC:" hasta "Notas:") y pegalo acá: la app completa sola HC, apellido, nombres, DNI, fecha de nacimiento, mail y cobertura.</p><div class="fld"><label for="tl">Texto copiado de Treelan</label><textarea id="tl" rows="6" placeholder="HC: 000000 - APELLIDO, Nombre…">${esc(n.tl || '')}</textarea></div><div class="row" style="margin-top:10px"><button class="btn pri" data-act="tlgo">Completar datos</button></div><div id="tlres">${n.tlres || ''}</div></div>${form(SP.pac.filter(f => !f[4]?.ro), n.pac, 'np')}<div id="dupbox">${dupCheck(n.pac)}</div>`,
  () => `<h3>Lesión</h3>${form(SP.les.filter(f => !f[4]?.ro), n.les, 'nl')}<h3 style="margin-top:18px">Medición inicial</h3>${form(SP.med.filter(f => !f[4]?.ro), n.med, 'nm')}<h3 style="margin-top:18px">Factores de riesgo ${NV}</h3>${form(SP.fr, n.les, 'nl')}<h3 style="margin-top:18px">Hallazgos ecográficos</h3>${form(SP.hal, n.hal || {}, 'nh')}`,
  () => `<div class="fld chk"><label><input type="checkbox" id="ntc" ${n.conTrat ? 'checked' : ''}>Registrar ahora un tratamiento (podés hacerlo después desde la ficha)</label></div>${n.conTrat ? `${form(SP.trat.filter(f => !f[4]?.ro), n.trat, 'nt')}<h3 style="margin-top:18px">Dosimetría de placa</h3>${form(SP.placa, n.trat, 'nt')}` : ''}`,
  () => (S.dropbox?.conectado ? '' : `<div class="warn">Dropbox no está conectado: podés guardar el paciente y subir las imágenes después.</div>`) + uploader(n, tp, '')][n.step]();
  return `<p class="sm-t"><a href="#inicio">← Pacientes</a></p><h1>Nuevo paciente</h1><div class="steps">${NWS.map((s, i) => `<span class="${i == n.step ? 'on' : i < n.step ? 'ok' : ''}">${i + 1}. ${s}</span>`).join('')}</div>
  <div class="card edit-host">${n.err ? `<div class="err">${esc(n.err)}</div>` : ''}${n.warn?.length ? `<div class="warn" role="alert"><b>Revisá antes de seguir:</b><ul style="margin:6px 0 8px;padding-left:20px">${n.warn.map(x => `<li>${esc(x)}</li>`).join('')}</ul><button class="btn sm" data-act="nwforce">Está bien, seguir igual</button></div>` : ''}${body}<div class="row" style="margin-top:18px">${n.step ? '<button class="btn" data-act="nwb">Atrás</button>' : ''}<span class="sp"></span><button class="btn" data-act="nwx">Descartar alta</button>${n.step < 3 ? '<button class="btn pri" data-act="nwn">Siguiente</button>' : '<button class="btn pri" data-act="nwok">Guardar paciente</button>'}</div></div>`
}
export function parseTreelan(t) {
  const g = re => { const m = t.match(re); return m ? m.slice(1).map(x => (x || '').trim()) : null }, o = {}, ok = [], skip = [], warn = [];
  const hc = g(/HC:\s*(\d+)\s*-\s*([^,\n]+),\s*([^\n]+)/i);
  if (hc) { o.hc = hc[0]; o.ape = hc[1].toUpperCase(); o.nom = hc[2].toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()); ok.push('HC', 'Apellido', 'Nombres') }
  else { const h = g(/HC:\s*(\d+)/i); if (h) { o.hc = h[0]; ok.push('HC') } }
  const dni = g(/DNI:\s*([\d.]+)/i); if (dni && dni[0]) { o.dni = dni[0].replace(/\D/g, '').replace(/\B(?=(\d{3})+$)/g, '.'); ok.push('DNI') }
  const fn = g(/Fecha de Nacimiento:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i); if (fn) {
    o.nac = fn[2] + '-' + pad(fn[1]) + '-' + pad(fn[0]); ok.push('Fecha de nacimiento');
    const ed = g(/Edad:\s*(\d+)/i); if (ed && +ed[0] !== age(o.nac)) warn.push(`Treelan dice ${ed[0]} años y la fecha de nacimiento da ${age(o.nac)}: revisala.`)
  }
  const ml = g(/Mail:\s*([^\n]*)/i); if (ml) { const em = ml[0].match(/[^\s,;]+@[^\s,;]+/g); if (em) { o.mail = em.join(', '); ok.push('Mail') } }
  const cb = g(/Cobertura:\s*(.*?)\s*(?:Plan:\s*(.*?))?\s*(?:Nro\.? ?Afiliado:.*)?$/im); if (cb && cb[0]) { o.cobertura = cb[0] + (cb[1] ? ' (plan ' + cb[1] + ')' : ''); ok.push('Cobertura') }
  const nt = g(/Notas:[ \t]*([^\n]*(?:\n(?!\s*$)[^\n]*)*)/i); if (nt && nt[0]) { o.obs = nt[0]; ok.push('Observaciones (de Notas)') }
  [['Teléfono', /Tel\.?:/i], ['Celular', /Cel\.?:/i], ['Nro. de afiliado', /Afiliado:/i], ['Domicilio', /Domicilio:/i], ['Primera y última visita', /Primera Visita:/i], ['IVA', /IVA:/i]].forEach(([l, re]) => { if (re.test(t)) skip.push(l) });
  return { o, ok, skip, warn }
}
export function dupCheck(o) {
  const out = [], hc = norm(o.hc), dni = norm(o.dni).replace(/\D/g, ''), nm = norm((o.ape || '') + ' ' + (o.nom || '')).trim();
  for (const p of P) {
    if (hc && norm(p.hc) == hc) out.push(['err', `La HC ${p.hc} ya existe: ${full(p)}.`, p]);
    else if (dni.length > 5 && norm(p.dni).replace(/\D/g, '') == dni) out.push(['err', `El DNI ya está cargado en ${full(p)} (HC ${p.hc}).`, p]);
    else if (o.ape && norm(p.ape) == norm(o.ape) && o.nom && norm(p.nom).split(' ')[0] == norm(o.nom).split(' ')[0]) out.push(['warn', `Nombre parecido: ${full(p)} (HC ${p.hc}). ¿Es el mismo paciente?`, p])
  }
  return out.map(([c, t, p]) => `<div class="${c}">${esc(t)} <a href="${href(p, 'datos')}">Abrir ficha</a></div>`).join('') || (nm || hc ? '<p class="note">Sin duplicados en la base.</p>' : '')
}
export function nwRead() {
  const n = S.nw;
  if (n.step == 0) Object.assign(n.pac, readF(SP.pac, 'np'));
  if (n.step == 1) { Object.assign(n.les, readF(SP.les, 'nl'), readF(SP.fr, 'nl')); Object.assign(n.med, readF(SP.med, 'nm')); n.hal = readF(SP.hal, 'nh') }
  if (n.step == 2 && n.conTrat) Object.assign(n.trat, readF(SP.trat, 'nt'), readF(SP.placa, 'nt'))
}
export function nwValid() {
  const n = S.nw; n.err = ''; n.warn = [];
  try {
    if (n.step == 0) { if (!n.pac.hc || !n.pac.ape || !n.pac.nom) n.err = 'Completá HC, apellido y nombres.'; else if (/class="err"/.test(dupCheck(n.pac))) n.err = 'Hay un duplicado: revisá la HC o el DNI antes de seguir.' }
    if (n.step == 1) {
      const f = [['ojo', 'ojo afectado'], ['dx', 'diagnóstico'], ['loc', 'localización'], ['fdx', 'fecha de diagnóstico']].filter(([k]) => !n.les[k]).map(x => x[1]);
      if (f.length) n.err = 'Completá: ' + f.join(', ') + '. No se cargan valores por defecto.';
      else { toDb('med', n.med, true); if ((n.med.alt || n.med.bmay || n.med.bmen || n.med.dno) && !n.med.fecha) n.err = 'Falta la fecha de la medición inicial.' }
    }
    if (n.step == 2 && n.conTrat) { const f = [['fecha', 'fecha'], ['tipo', 'tipo'], ['ojo', 'ojo']].filter(([k]) => !n.trat[k]).map(x => x[1]); if (f.length) n.err = 'Completá el tratamiento: ' + f.join(', ') + '.'; else toDb('trat', n.trat, true) }
  } catch (e) { n.err = e.message }
  if (n.err) return false;
  // valores improbables: se muestran una vez; "seguir igual" los acepta
  const w = n.step == 0 ? avisos('pac', n.pac) : n.step == 1 ? [...avisos('les', n.les, n.pac), ...((n.med.alt || n.med.bmay || n.med.bmen || n.med.dno) ? avisos('med', n.med) : [])] : n.step == 2 && n.conTrat ? avisos('trat', n.trat) : [];
  const key = n.step + ':' + w.join('|');
  if (w.length && n.ack != key) { n.warn = w; n.pend = key; return false }
  return true
}
export function tlRun(render) {
  const n = S.nw, t = $('#tl').value; nwRead(); n.tl = t; const r = parseTreelan(t);
  if (!r.ok.length) { n.tlres = '<div class="warn">No reconocí el formato. Copiá desde la línea que empieza con "HC:".</div>'; render(); return }
  Object.assign(n.pac, r.o);
  n.tlres = `<div class="note" style="margin-top:12px"><span class="chip">Completado</span> ${esc(r.ok.join(', '))}.</div>` +
    (r.warn.length ? `<div class="warn">${esc(r.warn.join(' '))}</div>` : '') +
    `<p class="note">El sexo no viene en este encabezado: elegilo abajo.${r.skip.length ? ` No se guarda en la app, queda en Treelan: ${esc(r.skip.join(', '))}.` : ''}</p>`;
  render()
}
/* Guarda paciente, lesión, medición inicial, tratamiento y ecografía inicial en una sola operación. */
export async function nwSave() {
  const n = S.nw, pac = toDb('pac', { ...n.pac, ape: n.pac.ape.toUpperCase() }, true), les = toDb('les', n.les, true);
  const med = (n.med.alt || n.med.bmay) ? { ...toDb('med', n.med, true), validada: true } : null;
  let trat = null; if (n.conTrat) { trat = toDb('trat', n.trat, true); if (!trat.edad && pac.nac && trat.fecha) trat.edad = String(age(pac.nac, trat.fecha)) }
  const h = n.hal || {}, hasHal = Object.values(h).some(v => v && v != 'Sin dato');
  const eco = hasHal ? { fecha: med?.fecha || les.fdx, ojo: les.ojo, dr: S.me.nombre, ...toDb('hal', { hal: h }) } : null;
  const id = await altaPaciente({ pac, les, med, trat, eco });
  return loadPatient(id)
}
