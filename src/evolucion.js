/* Lee una evolución copiada de Treelan y propone los campos de la consulta.
   Formato típico:
   03-12-2026 13:19:24 - Intervino el Dr. IRARRAZAVAL, Arturo
   Motivo de Consulta: ...
   Subjetiva: Lejos: OD: Esf: Cil: Eje: AV: 0.7 / OI: ... AV: 0.5
   PIO: OD: 16 - OI: 16 , Tomada a las 12:14:58 */
import { norm } from './state.js';

const HEAD = /^\s*(\d{2})[-/](\d{2})[-/](\d{4})\s+\d{1,2}:\d{2}(?::\d{2})?\s*-\s*Intervino\s+(?:el|la)\s+Dr[a]?\.?\s*(.+?)\s*$/i;
const av = v => String(v || '').trim().replace(/^(\d+)\.(\d+)$/, '$1,$2');

/* Divide una frase por ojo: "OD normal. OI tumor atrófico" → {od, oi}. AO va a los dos. */
function porOjo(txt) {
  const r = { od: '', oi: '' }, parts = txt.split(/\b(OD|OI|AO)\b/);
  if (parts.length == 1) return null;
  for (let i = 1; i < parts.length; i += 2) {
    const t = parts[i + 1].trim().replace(/^[:,.\s-]+/, '').trim(); if (!t) continue;
    for (const o of parts[i] == 'AO' ? ['od', 'oi'] : [parts[i].toLowerCase()]) r[o] = r[o] ? r[o] + ' ' + t : t
  }
  return r
}

export function parseEvo(text, docs) {
  const lines = String(text || '').replace(/\r/g, '').split('\n'), blocks = [];
  for (const l of lines) { const m = l.match(HEAD); if (m) blocks.push({ fecha: `${m[3]}-${m[2]}-${m[1]}`, dr: m[4], body: [] }); else if (blocks.length) blocks[blocks.length - 1].body.push(l); else { blocks.push({ fecha: '', dr: '', body: [l] }) } }
  if (!blocks.length) return null;
  const fecha = blocks.find(b => b.fecha)?.fecha || '', mine = blocks.filter(b => b.fecha == fecha || !b.fecha);
  const out = { fecha, ok: [], eyes: {}, sist: [] };
  // médico: el primero que sea usuario de la app (por apellido)
  for (const b of mine) { const ap = norm(b.dr.split(',')[0]); const d = docs.find(n => ap && norm(n).includes(ap)); if (d) { out.medico = d; break } }
  const body = mine.flatMap(b => b.body), all = body.join('\n');
  const set = (k, o, v) => { if (!v) return; out.eyes[k] = out.eyes[k] || { od: '', oi: '' }; out.eyes[k][o] = out.eyes[k][o] ? out.eyes[k][o] + ' ' + v : v };
  // AV (refracción subjetiva; la línea OI puede venir sola)
  let m; const reAV = /\b(OD|OI)\s*:[^\n]*?\bAV\s*:\s*([^\s,;]+)/g;
  while ((m = reAV.exec(all))) set('av', m[1].toLowerCase(), av(m[2]));
  if ((m = all.match(/PIO\s*:?\s*OD\s*:?\s*([\d.,]+)\s*[-–,/]?\s*OI\s*:?\s*([\d.,]+)/i))) { set('pio', 'od', m[1]); set('pio', 'oi', m[2]) }
  // frases por examen
  const EX = [['bio', /^\s*(?:Biomicroscop[ií]a|BMC|BIO)\b\s*:?\s*(.*)$/i], ['fo', /^\s*(?:Oftalmoscop[ií]a|Fondo de ojo|FO)\b\s*:?\s*(.*)$/i], ['eco', /^\s*(?:Eco(?:graf[ií]a)?)(?!\s*(?:G\b|ABD|abdom|hep))\b\s*:?\s*(.*)$/i], ['oct', /^\s*OCT\b\s*:?\s*(.*)$/i]];
  for (const raw0 of body) {
    const raw = raw0.replace(/^\s*Motivo de consulta\s*:\s*/i, '');
    for (const seg of raw.split(/(?<=\.)\s+(?=(?:Biomicroscop|Oftalmoscop|Fondo de ojo|Eco\b|OCT\b))/i)) {
      for (const [k, re] of EX) { const x = seg.match(re); if (!x) continue; const po = porOjo(x[1]); if (po) { set(k, 'od', po.od); set(k, 'oi', po.oi) } else if (x[1].trim()) { set(k, 'od', x[1].trim()); set(k, 'oi', x[1].trim()) } }
    }
    // estudios sistémicos
    const ea = raw.match(/^\s*ECO\w*\.?\s*(?:ABD\w*|abdominal|hep\w*)\.?\s*:?\s*(.+)$/i);
    if (ea) out.sist.push({ estudio: 'Ecografía hepática', detalle: ea[1].trim() });
    const lab = raw.match(/^\s*(?:LAB\w*|Hepatograma)\.?\s*:?\s*(.+)$/i);
    if (lab && /\b(GOT|GPT|TGO|TGP|FA|FAL|GGT|bilirr|hepatogr)/i.test(raw)) out.sist.push({ estudio: 'Hepatograma', detalle: lab[1].trim().replace(/\s+/g, ' ') });
  }
  for (const s of out.sist) { const t = norm(s.detalle); s.resultado = /patolog|alterad|elevad|sospech|nodul|metast|dudos|anormal|lesion/.test(t) ? 'Dudoso' : /normal/.test(t) ? 'Normal' : 'Sin dato' }
  out.texto = mine.map(b => (b.fecha ? `${b.fecha.split('-').reverse().join('/')} - ${b.dr}\n` : '') + b.body.join('\n').trim()).join('\n\n').trim();
  const L = { av: 'AV', pio: 'PIO', bio: 'biomicroscopía', fo: 'fondo de ojo', eco: 'ecografía', oct: 'OCT' };
  out.ok = [fecha && 'fecha', out.medico && 'médico', ...Object.keys(L).filter(k => out.eyes[k]).map(k => L[k])].filter(Boolean);
  return out
}
