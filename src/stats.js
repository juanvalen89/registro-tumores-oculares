// Estadística: filtros, búsqueda por características, comparaciones, Kaplan-Meier y exportación.
import { $, esc, fmt, pd, dec, months, age, norm, P, S, SP, EVT, DX, DOCS, full, lesion, href, vivos, lastDate, firstTrat, vm, comsOf, frCount, isYes, evOf, med_, P_ } from './state.js';

function row(p) {
  const l = lesion(p), ms = vm(p), t = vivos(p.trats).filter(t => t.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
  const ea = l.fdx ? age(p.nac, l.fdx) : '';
  return {
    p, dx: l.dx || 'Sin dato', loc: l.loc || 'Sin dato', ojo: l.ojo || 'Sin dato', med: l.medico || 'Sin dato', sexo: p.sexo || 'Sin dato', tr: t ? t.tipo : 'Sin tratamiento', year: (l.fdx || '').slice(0, 4), edad: ea, gEdad: ea === '' ? 'Sin dato' : ea < 40 ? 'Menos de 40' : ea < 60 ? '40 a 59' : ea < 75 ? '60 a 74' : '75 o más',
    coms: comsOf(p, ms[0]) || 'No aplica', fr: SP.fr.every(f => !l[f[0]] || l[f[0]] == 'Sin dato') ? 'Sin dato' : frCount(l) + ' de 5', seg: l.fdx ? months(l.fdx, lastDate(p) || l.fdx) : '', a0: ms[0] ? +ms[0].alt : '', a1: ms.length > 1 ? +ms[ms.length - 1].alt : '', b0: ms[0] && ms[0].bmay !== '' ? +ms[0].bmay : '', ev: Object.fromEntries(EVT.map(e => [e, isYes(p, e)]))
  }
}
const BY = { dx: ['Diagnóstico', r => r.dx], loc: ['Localización', r => r.loc], tr: ['Tratamiento principal', r => r.tr], med: ['Médico tratante', r => r.med], sexo: ['Sexo', r => r.sexo], gEdad: ['Edad al diagnóstico', r => r.gEdad], ojo: ['Ojo', r => r.ojo], coms: ['Tamaño COMS inicial', r => r.coms], fr: ['Factores de riesgo presentes', r => r.fr] };
const SYN = { 'liquido subretinal': ['liquido subretinal', 'fluido subretinal', 'dr seroso', 'lsr'], 'pigmento naranja': ['pigmento naranja', 'lipofuscina'], 'excavacion coroidea': ['excavacion coroidea', 'excavacion'], 'desprendimiento de retina': ['desprendimiento de retina', 'desprendimiento seroso', 'dr seroso', 'dr exudativo', 'dr total', 'drnr', /(?<![a-z0-9])(?<!(el|la|del|al|dra|dr) )dr(?![a-z0-9.#])/g], 'forma de hongo': ['forma de hongo', 'hongo', 'champinon'], 'extension extraescleral': ['extension extraescleral', 'extraescleral'], 'drusas': ['drusas'], 'vasos centinela': ['vasos centinela'], 'sintomas': ['sintomas', 'sintoma'] };
/* Normaliza sin cambiar el largo del texto (para poder resaltar el fragmento original). */
const nl = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[^\S\n]/g, ' ');
const rx = a => a instanceof RegExp ? a : new RegExp('(?<![a-z0-9])' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') + '(?![a-z0-9])', 'g');
/* "DR" suelto es desprendimiento de retina, pero no "Dr.", "el Dr" ni "Dr Pérez" escrito así (nombre de un médico). */
/* Negación: "sin LSR", "no se observa desprendimiento de retina", "DR ausente", "LSR (-)", "LSR: no".
   Antes del hallazgo se mira la misma oración (hasta 60 caracteres); "con", "presenta", "pero"... cortan la negación,
   y "sin cambios" o "sin crecimiento" no niegan lo que sigue (pero "no presenta X" sí niega X). */
const NEG_ANTES = /(?<![a-z])(sin|no|niega|ausencia de|descarta|descartado|negativo para|libre de)(?![a-z])(?![^.;\n]*?(?<![a-z])(con|presenta|presentan|aparece|aparecen|pero|aunque|aunq|salvo|excepto|aumento|nuevo|nueva|persiste|persisten)(?![a-z]))(?!\s+(cambios|modificaciones|variaciones|crecimiento|progresion|novedad)(?![a-z]))[^.;\n]*$/;
const NEG_DESPUES = /^[\s:=]*(\(\s*-\s*\)|-(?![a-z0-9])|\bausentes?\b|\bnegativ[oa]s?\b|\bno\b|\bneg\b|\bdescartad[oa]s?\b|\bno se (observa|ve|evidencia)|\(no\))/;
const negado = (n, i, len) => { const a = n.slice(Math.max(0, i - 60), i).replace(/(?<![a-z])no (se )?(presentan?|aparecen?|persisten?)(?![a-z])/g, 'no observa'), b = n.slice(i + len, i + len + 25); return NEG_ANTES.test(a.slice(Math.max(a.lastIndexOf('.'), a.lastIndexOf(';'), a.lastIndexOf('\n')) + 1)) || NEG_DESPUES.test(b) };
/* Primera mención afirmada del hallazgo en las fuentes del paciente. Las negadas no cuentan; si solo hay negadas, se informan aparte. */
function busca(cp, t) {
  const alts = (SYN[t] || [t]).map(rx); let neg = null;
  for (const { c, n } of cp) for (const r of alts) { r.lastIndex = 0; let m; while ((m = r.exec(n))) { if (m[0] == 'dr' && c.t.substr(m.index, 2) == 'Dr') continue; if (!negado(n, m.index, m[0].length)) return { t, c, i: m.index, len: m[0].length }; neg = neg || { t, c, i: m.index, len: m[0].length, neg: 1 } } }
  return neg
}
const FEATS = ['Pigmento naranja', 'Líquido subretinal', 'Espesor mayor a 2 mm', 'Síntomas', 'Excavación coroidea', 'Desprendimiento de retina', 'Forma de hongo', 'Extensión extraescleral', 'Drusas', 'Vasos centinela'];
function corpus(p) {
  const out = [], add = (src, f, t) => { if (t) out.push({ src, f, t: String(t) }) };
  vivos(p.les).forEach(l => SP.fr.forEach(([k, lab]) => { if (l[k] == 'Sí') add('Factor de riesgo (casillero)', l.fdx, lab) }));
  vivos(p.cons).forEach(c => { SP.eyes.forEach(([k, l]) => { add(l + ' OD', c.fecha, c[k]?.od); add(l + ' OI', c.fecha, c[k]?.oi) });['complic', 'obs', 'conducta'].forEach(k => add('Consulta', c.fecha, c[k])) });
  vivos(p.ecos).forEach(e => {
    add('Ecografía', e.fecha, e.informe); add('Ecografía', e.fecha, e.obs); const h = e.hal || {};
    if (h.excav == 'Sí') add('Hallazgos eco', e.fecha, 'excavación coroidea'); if (h.dr == 'Sí') add('Hallazgos eco', e.fecha, 'desprendimiento de retina'); if (h.extra == 'Sí') add('Hallazgos eco', e.fecha, 'extensión extraescleral'); if (h.forma == 'Hongo') add('Hallazgos eco', e.fecha, 'forma de hongo')
  });
  vivos(p.trats).forEach(t => ['observ', 'result', 'complic', 'paaf'].forEach(k => add('Tratamiento', t.fecha, t[k])));
  add('Observaciones generales', '', p.obs); return out
}
function featHits(p, terms) { const cp = corpus(p).map(c => ({ c, n: nl(c.t) })); return terms.map(t => busca(cp, t)) }

export function vStat() {
  const F = S.st;
  const terms = (F.q || '').split(/[,;]/).map(x => norm(x).trim()).filter(Boolean);
  const hits = Object.fromEntries(P.map(p => [p.id, terms.length ? featHits(p, terms) : []]));
  const ok = h => h && !h.neg, feat = p => !terms.length || (F.mode == 'o' ? hits[p.id].some(ok) : hits[p.id].every(ok));
  const nNeg = terms.length ? P.filter(p => !feat(p) && hits[p.id].some(h => h?.neg)).length : 0;
  const all = P.map(row), rows = all.filter(r => feat(r.p) && (!F.dx || r.dx == F.dx) && (!F.loc || r.loc == F.loc) && (!F.tr || r.tr == F.tr) && (!F.med || r.med == F.med) && (!F.y0 || r.year >= F.y0) && (!F.y1 || (r.year && r.year <= F.y1)));
  const n = rows.length, pc = k => n ? Math.round(rows.filter(r => r.ev[k]).length / n * 100) : 0, cnt = k => rows.filter(r => r.ev[k]).length;
  const sel = (k, l, opts) => `<div class="fld">${l ? `<label for="st-${k}">${l}</label>` : ''}<select id="st-${k}" data-act-ch="st" ${l ? '' : `aria-label="Agrupar por"`}>${opts.map(o => Array.isArray(o) ? o : [o, o]).map(([v, t]) => `<option value="${esc(v)}" ${F[k] == v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
  const uniq = f => [...new Set(all.map(f))].filter(Boolean).sort();
  const years = uniq(r => r.year);
  const ys = rows.map(r => r.year).filter(Boolean), yr = ys.length ? Array.from({ length: Math.max(...ys) - Math.min(...ys) + 1 }, (_, i) => String(Math.min(...ys) + i)) : [], yc = yr.map(y => rows.filter(r => r.year == y).length), ym = Math.max(1, ...yc);
  const [byL, byF] = BY[F.by], groups = [...new Set(rows.map(byF))].sort().map(g => { const rr = rows.filter(r => byF(r) == g); return { g, rr } });
  const gm = Math.max(1, ...groups.map(x => x.rr.length));
  const pct = (rr, k) => rr.length ? Math.round(rr.filter(r => r.ev[k]).length / rr.length * 100) + '%' : '—';
  const dd = rows.filter(r => r.a0 !== '' && r.a1 !== '' && r.a0 > 0), chg = r => (r.a1 - r.a0) / r.a0 * 100, inc = dd.filter(r => chg(r) > 20).sort((a, b) => chg(b) - chg(a));
  const HB = [['Bajó más de 50%', v => v < -50, 'var(--pe)'], ['Bajó 20 a 50%', v => v >= -50 && v < -20, '#5fb3c4'], ['Estable (±20%)', v => v >= -20 && v <= 20, '#7a8b94'], ['Subió 20 a 50%', v => v > 20 && v <= 50, '#c9822b'], ['Subió más de 50%', v => v > 50, 'var(--co)']];
  const segm = med_(rows.map(r => r.seg)), edm = med_(rows.map(r => r.edad)), a0m = med_(rows.map(r => r.a0));
  const on = t => terms.includes(norm(t));
  const snip = h => { const s = h.c.t, a = Math.max(0, h.i - 35), b = Math.min(s.length, h.i + h.len + 35); return `${a ? '…' : ''}${esc(s.slice(a, h.i))}<span class="hl">${esc(s.slice(h.i, h.i + h.len))}</span>${esc(s.slice(h.i + h.len, b))}${b < s.length ? '…' : ''}` };
  const featBox = `<div class="card"><h2>Buscar por características clínicas</h2><p class="note" style="margin-top:2px">Busca en fondo de ojo, biomicroscopía, ecografía, OCT, informes y hallazgos estructurados de todos los pacientes. Separá varias con coma. Reconoce sinónimos (por ejemplo "DR seroso" cuenta como líquido subretinal).</p>
   <div class="search" style="margin:10px 0"><input id="stq" type="search" value="${esc(F.q || '')}" placeholder="pigmento naranja, líquido subretinal" aria-label="Características" autocomplete="off"></div>
   <div class="row">${FEATS.map(f => `<button class="btn sm ${on(f) ? 'pri' : ''}" data-act="feat" data-f="${esc(f)}">${esc(f)}</button>`).join('')}</div>
   ${terms.length > 1 ? `<div class="row" style="margin-top:10px"><span class="mut sm-t">Pacientes que tienen</span><button class="btn sm ${F.mode == 'o' ? '' : 'pri'}" data-act="fmode" data-f="y">todas</button><button class="btn sm ${F.mode == 'o' ? 'pri' : ''}" data-act="fmode" data-f="o">alguna</button></div>` : ''}
   ${terms.length ? `<h3 style="margin:16px 0 4px">${n} ${n == 1 ? 'paciente' : 'pacientes'} con ${esc(terms.join(F.mode == 'o' ? ' o ' : ' y '))}</h3><p class="note" style="margin-top:0">Todos los números y gráficos de esta página se recalculan para este grupo. Las menciones negadas ("sin LSR", "desprendimiento de retina ausente", "DR (-)") no cuentan.${nNeg ? ` ${nNeg} ${nNeg == 1 ? 'paciente más lo menciona' : 'pacientes más lo mencionan'} solo de forma negada y ${nNeg == 1 ? 'quedó' : 'quedaron'} afuera.` : ''}</p>
   ${rows.slice(0, S.stMore || 20).map(r => `<a class="li" href="${href(r.p, 'evoluciones')}"><span class="d">${esc(r.p.hc)}</span><span><b>${esc(full(r.p))}</b> <span class="mut sm-t">${esc(r.dx)} ${esc(r.ojo)} · ${esc(r.tr)}</span>${hits[r.p.id].filter(ok).map(h => `<br><span class="sm-t"><span class="mut">${esc(h.c.src.trim())}${h.c.f ? ' ' + fmt(h.c.f) : ''}:</span> ${snip(h)}</span>`).join('')}</span></a>`).join('') || '<div class="empty">Ningún paciente reúne esas características con los filtros elegidos.</div>'}${n > (S.stMore || 20) ? `<div class="row" style="margin-top:8px"><span class="mut sm-t">Mostrando ${S.stMore || 20} de ${n}</span><button class="btn sm" data-act="stmore">Mostrar 20 más</button></div>` : ''}` : ''}</div>`;
  S.stRows = rows.map(r => r.p.id);
  const rk = rows.filter(r => r.dx == 'Melanoma'), KM = [['Enucleación', 'Conservación del ojo', 'var(--pe)'], ['Metástasis', 'Libre de metástasis', '#c9822b'], ['Fallecimiento', 'Sobrevida global', '#7a8b94']].map(([e, l, c]) => ({ l, c, ...km(rk, e) })); S.km = KM;
  const PAL = ['var(--pe)', '#c9822b', '#7a8b94', 'var(--co)', '#5fb3c4', '#8a6bb0', '#3d7a4f'];
  const [pL, pF] = BY[F.pie || 'tr'], pg0 = [...new Set(rows.map(pF))].map(g => [g, rows.filter(r => pF(r) == g).length]).sort((a, b) => b[1] - a[1]), pg = pg0.length > 6 ? [...pg0.slice(0, 5), ['Otros', pg0.slice(5).reduce((t, x) => t + x[1], 0)]] : pg0;
  let ang = -Math.PI / 2, pie = ''; pg.forEach(([g, c], i) => {
    const a = c / n * Math.PI * 2, x1 = 60 + 50 * Math.cos(ang), y1 = 60 + 50 * Math.sin(ang), x2 = 60 + 50 * Math.cos(ang + a), y2 = 60 + 50 * Math.sin(ang + a);
    pie += pg.length == 1 ? `<circle cx="60" cy="60" r="50" fill="${PAL[0]}"/>` : `<path d="M60 60L${x1.toFixed(2)} ${y1.toFixed(2)}A50 50 0 ${a > Math.PI ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}Z" fill="${PAL[i % PAL.length]}" stroke="var(--bg)" stroke-width="1.5"><title>${esc(g)}: ${c}</title></path>`; ang += a
  });
  const charts = `<div class="two" style="margin-bottom:18px;align-items:stretch"><div class="card"><h2>Altura tumoral según meses desde el tratamiento</h2><p class="note" style="margin-top:2px">Una línea fina por paciente tratado; la gruesa es la mediana cada 6 meses y, con muchos casos, la banda sombreada va del percentil 25 al 75. Solo mediciones validadas, hasta 15 años.</p>
   <div class="fig" id="stfig" style="height:300px"><svg id="stchart"></svg></div></div>
   <div class="card"><div class="sech"><h2>Distribución</h2><span class="sp"></span>${sel('pie', '', Object.entries(BY).map(([k, [l]]) => [k, l]))}</div>
   ${n ? `<div style="display:grid;grid-template-columns:minmax(120px,200px) minmax(0,1fr);gap:18px;align-items:center"><svg viewBox="0 0 120 120" role="img" aria-label="${esc(pL)}">${pie}<circle cx="60" cy="60" r="27" fill="var(--bg)"/><text x="60" y="58" text-anchor="middle" style="font:700 18px Manrope,sans-serif;fill:var(--ink)">${n}</text><text x="60" y="72" text-anchor="middle" style="font:9px Inter,sans-serif;fill:var(--mut)">pacientes</text></svg>
   <div>${pg.map(([g, c], i) => `<div class="li" style="align-items:center"><i style="width:12px;height:12px;border-radius:3px;flex:none;background:${PAL[i % PAL.length]}"></i><span style="flex:1">${esc(g)}</span><span class="num">${c} · ${Math.round(c / n * 100)}%</span></div>`).join('')}</div></div>` : '<div class="empty">Sin datos.</div>'}</div></div>`;
  return `<div class="row"><h1>Estadística</h1><span class="sp"></span><button class="btn" data-act="xlsx">Descargar selección en Excel</button></div>
  <p class="mut">Se recalcula al cambiar cualquier filtro. Usa todo el padrón cargado en la base.</p><p class="note" id="csvmsg"></p>${featBox}
  <div class="card" style="margin-top:14px"><div class="filters">${sel('dx', 'Diagnóstico', [['', 'Todos'], ...new Set([...DX, ...uniq(r => r.dx)])])}${sel('loc', 'Localización', [['', 'Todas'], ...uniq(r => r.loc)])}${sel('tr', 'Tratamiento principal', [['', 'Todos'], ...uniq(r => r.tr)])}${sel('med', 'Médico tratante', [['', 'Todos'], ...new Set([...DOCS(), ...uniq(r => r.med)])])}${sel('y0', 'Diagnóstico desde', [['', 'Inicio'], ...years])}${sel('y1', 'Diagnóstico hasta', [['', 'Hoy'], ...years])}<div class="fld"><button class="btn" data-act="streset">Quitar filtros</button></div></div></div>
  <div class="kpis"><div><b>${n}</b><span>pacientes</span></div><div><b>${rows.filter(r => r.tr != 'Sin tratamiento').length}</b><span>tratados</span></div><div><b>${edm ?? '—'}</b><span>edad mediana al diagnóstico</span></div><div><b>${segm ?? '—'}</b><span>meses de seguimiento (mediana)</span></div><div><b>${a0m == null ? '—' : dec(a0m.toFixed(1))}</b><span>mm de altura inicial (mediana)</span></div>
  ${EVT.map(e => `<div><b>${cnt(e)} <small style="font-size:15px;color:var(--mut)">${pc(e)}%</small></b><span>${e == 'Retinopatía por radiación' ? 'retinopatía por radiación' : e.toLowerCase()}</span></div>`).join('')}</div>
  ${charts}<div class="two"><div class="card"><h2>Pacientes por año de diagnóstico</h2>${yr.length ? `<div class="cols">${yc.map(c => `<div style="height:${c / ym * 100}%" title="${c}"><span>${yr.length > 20 ? '' : c || ''}</span></div>`).join('')}</div><div class="colx">${yr.map((y, i) => `<span>${i % Math.ceil(yr.length / 12) ? '' : yr.length > 8 ? "'" + y.slice(2) : y}</span>`).join('')}</div>` : '<div class="empty">Sin datos con estos filtros.</div>'}</div>
  <div class="card"><h2>Cambio de altura entre la primera y la última medición</h2><p class="note" style="margin-top:0">${dd.length} pacientes con al menos dos mediciones validadas.</p>
  ${dd.length ? HB.map(([l, f, c]) => { const k = dd.filter(r => f(chg(r))).length; return `<div class="li" style="align-items:center"><span style="width:150px;flex:none">${l}</span><span style="flex:1"><span class="bar" style="width:${k / dd.length * 100}%;background:${c}"></span></span><span class="num" style="width:80px">${k} · ${Math.round(k / dd.length * 100)}%</span></div>` }).join('') : '<div class="empty">Sin pacientes con dos mediciones.</div>'}
  ${inc.length ? `<h3 style="margin:16px 0 4px">Aumentaron más de 20% <span class="chip co">${inc.length}</span></h3><p class="note" style="margin-top:0">Para revisar posible recidiva o crecimiento. Mayor aumento primero.</p>${inc.slice(0, 10).map(r => `<a class="li" href="${href(r.p, 'graficos')}"><span class="d">${esc(r.p.hc)}</span><span style="flex:1"><b>${esc(full(r.p))}</b> <span class="mut sm-t">${esc(r.tr)}</span></span><span class="num">${dec(r.a0)} → ${dec(r.a1)} mm</span></a>`).join('')}${inc.length > 10 ? `<p class="note">y ${inc.length - 10} más. Filtrá o descargá el Excel para verlos todos.</p>` : ''}` : ''}</div></div>
  <div class="card" style="margin-top:18px"><div class="sech"><h2>Comparar por</h2>${sel('by', '', Object.entries(BY).map(([k, [l]]) => [k, l]))}</div>
  <div class="scroll"><table class="t stack"><thead><tr><th>${byL}</th><th>Pacientes</th><th class="num">Altura inicial</th><th class="num">Seguimiento</th>${EVT.map(e => `<th class="num">${e == 'Retinopatía por radiación' ? 'RR' : e}</th>`).join('')}</tr></thead><tbody>
  ${groups.map(({ g, rr }) => { const a = med_(rr.map(r => r.a0)), sg = med_(rr.map(r => r.seg)); return `<tr><td data-l="${byL}"><b>${esc(g)}</b></td><td class="nw" data-l="Pacientes"><span class="bar" style="width:${rr.length / gm * 80}px"></span>${rr.length}</td><td class="num" data-l="Altura inicial">${a == null ? '—' : dec(a.toFixed(1)) + ' mm'}</td><td class="num" data-l="Seguimiento">${sg == null ? '—' : sg + ' m'}</td>${EVT.map(e => `<td class="num" data-l="${e}">${pct(rr, e)}</td>`).join('')}</tr>` }).join('')}</tbody></table></div>
  <p class="note">Alturas y seguimiento son medianas. Los porcentajes son sobre los pacientes de cada grupo, sin ajustar por tiempo de seguimiento; para eso están las curvas de abajo.</p></div>
  <div class="card" style="margin-top:18px"><h2>Curvas de Kaplan-Meier en melanoma</h2><p class="note" style="margin-top:2px">Tiempo desde el primer tratamiento, o desde el diagnóstico si no hubo. Quien no tuvo el evento se censura en su último registro. Usa los melanomas de la selección actual.</p>
  <div class="two" style="align-items:center"><div class="fig" id="kmfig" style="height:300px"><svg id="kmchart"></svg></div><div>${KM.map(k => `<div class="li" style="align-items:center"><i style="width:16px;height:3px;flex:none;background:${k.c}"></i><span style="flex:1"><b>${k.l}</b><br><span class="mut sm-t">${k.n} pacientes · ${k.d} ${k.d == 1 ? 'evento' : 'eventos'}${k.nd ? ` · ${k.nd} sin fecha, fuera de la curva` : ''}</span></span><span class="num"><b>${(v => v == null ? '—' : Math.round(v * 100) + '%')(kmAt(k, 60))}</b><br><span class="mut sm-t">a 5 años</span></span></div>`).join('')}<p class="note">El porcentaje a 5 años aparece solo si hay pacientes seguidos al menos 5 años.</p></div></div></div>`
}
function km(rows, evt) {
  const obs = []; let nd = 0;
  rows.forEach(r => {
    const p = r.p, t0 = firstTrat(p) || lesion(p).fdx; if (!t0) return; const e = evOf(p, evt), yes = e?.val == 'Sí'; if (yes && !e.fecha) { nd++; return }
    const end = yes ? e.fecha : (lastDate(p) || t0); obs.push([Math.max(0, (pd(end) - pd(t0)) / 864e5 / 30.4375), yes ? 1 : 0])
  });
  obs.sort((a, b) => a[0] - b[0] || b[1] - a[1]); let s = 1; const n = obs.length, pts = [[0, 1]]; obs.forEach(([t, d], i) => { if (d) { s *= 1 - 1 / (n - i); pts.push([t, s]) } });
  return { pts, obs, n, nd, d: obs.filter(o => o[1]).length }
}
const kmAt = (k, t) => { if (!k.obs.length || k.obs[k.obs.length - 1][0] < t) return null; let s = 1; for (const q of k.pts) if (q[0] <= t) s = q[1]; return s };
export function drawKM() {
  const s = $('#kmchart'); if (!s || !S.km) return; const W = s.clientWidth, H = s.clientHeight; if (!W) return;
  const mx = Math.min(240, Math.max(12, ...S.km.flatMap(k => k.obs.map(o => o[0]))));
  const ml = 46, mr = 16, mt = 14, mb = 36, X = v => ml + Math.min(v, mx) / mx * (W - ml - mr), Y = v => mt + (1 - v) * (H - mt - mb); let g = '';
  for (let v = 0; v <= 1.001; v += .25)g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${v * 100}%</text>`;
  const st = mx > 120 ? 48 : mx > 48 ? 24 : 12; for (let v = 0; v <= mx; v += st)g += `<text x="${X(v)}" y="${H - 16}" text-anchor="middle">${v}</text>`;
  g += `<text x="${(ml + W - mr) / 2}" y="${H - 2}" text-anchor="middle">meses</text>`;
  S.km.forEach((k, i) => {
    if (!k.n) return; let d = `M${X(0)} ${Y(1)}`; k.pts.slice(1).forEach(([t, sv]) => { if (t <= mx) d += `H${X(t)}V${Y(sv)}` }); d += `H${X(Math.min(mx, k.obs[k.obs.length - 1][0]))}`;
    g += `<path d="${d}" fill="none" stroke="${k.c}" stroke-width="${3.5 - i * .7}" stroke-linejoin="round"/>`
  });
  s.innerHTML = g
}
export function drawStat() {
  const s = $('#stchart'); if (!s) return; const W = s.clientWidth, H = s.clientHeight; if (!W) return;
  const ser = (S.stRows || []).map(P_).filter(Boolean).map(p => {
    const t = vivos(p.trats).filter(t => t.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha))[0]; if (!t) return null;
    const pts = vm(p).map(m => [(pd(m.fecha) - pd(t.fecha)) / 864e5 / 30.4375, +m.alt]).sort((a, b) => a[0] - b[0]); return pts.length ? { p, pts } : null
  }).filter(Boolean);
  if (!ser.length) { s.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">Sin pacientes tratados con mediciones</text>`; return }
  const xs = ser.flatMap(x => x.pts.map(q => q[0])), x0 = Math.max(-12, Math.min(-3, ...xs)), x1 = Math.min(180, Math.max(12, ...xs)), ym = Math.ceil(Math.max(...ser.flatMap(x => x.pts.map(q => q[1]))) * 1.1) || 5;
  const ml = 36, mr = W < 520 ? 16 : 56, mt = 26, mb = 34, X = v => ml + (v - x0) / (x1 - x0) * (W - ml - mr), Y = v => mt + (1 - v / ym) * (H - mt - mb); let g = '';
  for (let v = 0; v <= ym; v += ym > 12 ? 4 : 2)g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--ln)"/><text x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  const st = (x1 - x0) > 60 ? 24 : 12; for (let v = 0; v <= x1; v += st)g += `<text x="${X(v)}" y="${H - 14}" text-anchor="middle">${v}</text>`;
  g += `<text x="${(ml + W - mr) / 2}" y="${H - 1}" text-anchor="middle">meses desde el tratamiento</text><text x="${ml - 6}" y="${mt - 12}" text-anchor="end">mm</text>`;
  g += `<line x1="${X(0)}" x2="${X(0)}" y1="${mt}" y2="${H - mb}" stroke="var(--co)" stroke-width="1.5"/><text class="cl" x="${X(0) + 5}" y="${mt + 12}" style="fill:var(--co)">tratamiento</text>`;
  const many = ser.length > 25, inX = q => q[0] >= x0 && q[0] <= x1;
  const bq = []; for (let b = Math.floor(x0 / 6) * 6; b <= x1; b += 6) { const v = ser.flatMap(x => x.pts.filter(q => q[0] >= b && q[0] < b + 6).map(q => q[1])).sort((a, c) => a - c); if (v.length >= 5) bq.push([b + 3, v[Math.floor(v.length * .25)], v[Math.floor(v.length * .75)]]) }
  if (many && bq.length > 1) g += `<polygon points="${[...bq.map(q => X(q[0]) + ',' + Y(q[2])), ...bq.slice().reverse().map(q => X(q[0]) + ',' + Y(q[1]))].join(' ')}" fill="var(--pe)" opacity=".16"/>`;
  ser.forEach(({ p, pts }) => { pts = pts.filter(inX); if (!pts.length) return; g += `<polyline points="${pts.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="none" stroke="#7a8b94" stroke-width="${many ? 1 : 1.3}" opacity="${many ? .13 : .7}"><title>${esc(p.hc)}</title></polyline>` + (many ? '' : pts.map(q => `<circle cx="${X(q[0])}" cy="${Y(q[1])}" r="2.5" fill="#7a8b94"><title>HC ${esc(p.hc)}: ${dec(q[1])} mm a los ${Math.round(q[0])} meses</title></circle>`).join('')) });
  const bins = []; for (let b = Math.floor(x0 / 6) * 6; b <= x1; b += 6) { const v = med_(ser.flatMap(x => x.pts.filter(q => q[0] >= b && q[0] < b + 6).map(q => q[1]))); if (v != null) bins.push([b + 3, v]) }
  if (bins.length > 1) {
    g += `<polyline points="${bins.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="none" stroke="var(--pe)" stroke-width="3.5"/>` + bins.map(q => `<circle cx="${X(q[0])}" cy="${Y(q[1])}" r="4" fill="var(--bg)" stroke="var(--pe)" stroke-width="2"><title>Mediana: ${dec(q[1].toFixed(1))} mm</title></circle>`).join('');
    const e = bins[bins.length - 1]; if (W >= 520) g += `<text class="cl" x="${X(e[0]) + 7}" y="${Y(e[1]) + 4}" style="fill:var(--pe)">mediana</text>`
  }
  s.innerHTML = g
}
/* Exporta la selección actual sin nombre, HC ni DNI. */
export async function xlsxExport() {
  const order = [...P].sort((a, b) => String(a.creadoEn).localeCompare(String(b.creadoEn)) || a.id.localeCompare(b.id));
  const rs = (S.stRows || P.map(p => p.id)).map(P_).filter(Boolean).map(row);
  const head = ['codigo', 'diagnostico', 'localizacion', 'ojo', 'sexo', 'edad_dx', 'anio_dx', 'tratamiento', 'coms_inicial', 'factores_riesgo', 'altura_inicial_mm', 'altura_ultima_mm', 'seguimiento_meses', ...EVT.map(e => norm(e).replace(/ /g, '_'))];
  const num = v => v === '' || v == null ? null : { type: Number, value: Number(v) };
  const data = [head.map(h => ({ value: h, fontWeight: 'bold' })), ...rs.map(r => ['P' + String(order.indexOf(r.p) + 1).padStart(4, '0'), r.dx, r.loc, r.ojo, r.sexo, num(r.edad), num(r.year), r.tr, r.coms, r.fr, num(r.a0), num(r.a1), num(r.seg), ...EVT.map(e => num(r.ev[e] ? 1 : 0))].map(c => c == null || typeof c == 'object' ? c : { type: String, value: String(c) }))];
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  await writeExcelFile(data).toFile(`registro-tumores-seleccion-${new Date().toISOString().slice(0, 10)}.xlsx`);
  return rs.length
}
