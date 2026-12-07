/* Orden semestral de hepatograma + ecografía hepática (pacientes tratados con placa por el equipo).
   El PDF se arma en el navegador con el membrete de Consultores; las firmas vienen de la tabla config
   (solo las leen los usuarios de la app, no están en el código). */
import logo from './logo-consultores.png?inline';
import { S, esc, fmt, today, months, age, full, lesion, vivos, isYes, lastDate, PERDIDO, aammdd } from './state.js';

export const ORD = 'Orden hepatograma + ecografía hepática';
const HEP = ['Hepatograma', 'Ecografía hepática', ORD];

export const MEDICOS = {
  valenzuela: { nombre: 'Dr. Juan Valenzuela', mn: 'M. N. 148.268', tel: '(11) 6294-0200', mail: 'drvalenzuelajuan@gmail.com', web: 'www.valenzuelajuan.com', firma: 'firma_valenzuela' },
  irarrazaval: { nombre: 'Dr. L. Arturo Irarrázaval', mn: 'M. N. 66.203', tel: '(11) 15-4030-6651', mail: 'artuira@consultoresoftalmologicos.com', firma: 'firma_irarrazaval' }
};
const medKey = n => /irarr/i.test(String(n || '')) ? 'irarrazaval' : /valenz/i.test(String(n || '')) ? 'valenzuela' : '';

const placas = p => vivos(p.trats).filter(t => /^Placa/.test(t.tipo) && t.fecha).map(t => t.fecha).sort();

/* Vence cuando pasaron 6 meses desde la última placa, el último hepatograma / eco hepática o la última orden. */
export function ordenDue(p) {
  const pl = placas(p); if (!pl.length) return null;
  if (isYes(p, 'Fallecimiento') || isYes(p, PERDIDO) || isYes(p, 'Pérdida de seguimiento') || isYes(p, 'Metástasis')) return null;
  const ld = lastDate(p); if (!ld || months(ld, today()) >= 36) return null;
  const hs = vivos(p.sist).filter(x => HEP.includes(x.estudio) && x.fecha).map(x => x.fecha).sort();
  const base = [pl[pl.length - 1], hs[hs.length - 1] || ''].sort().pop();
  if (months(base, today()) < 6) return null;
  return { base, nunca: !hs.length }
}

const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const largo = d => { const [y, m, dd] = d.split('-'); return `${+dd} de ${MES[+m - 1]} de ${y}` };
const ojoL = o => ({ OD: 'ojo derecho', OI: 'ojo izquierdo', AO: 'ambos ojos' }[o] || '');

export function ordenDefaults(p) {
  const l = lesion(p), pl = placas(p), f = pl[pl.length - 1];
  const dx = [l.dx && /^Melanoma/.test(l.dx) ? 'Melanoma' : (l.dx || 'Melanoma'), l.loc ? 'de ' + l.loc.toLowerCase() : '', l.ojo == 'AO' ? 'de ambos ojos' : ojoL(l.ojo) ? 'del ' + ojoL(l.ojo) : ''].filter(Boolean).join(' ');
  const t = vivos(p.trats).filter(t => t.fecha == f && /^Placa/.test(t.tipo))[0];
  const iso = /Co60/.test(t?.tipo) ? 'Cobalto 60' : 'Yodo 125';
  const firm = medKey(S.me?.nombre) || medKey(l.medico) || 'valenzuela';
  return {
    firm, fecha: today(),
    items: 'Hepatograma completo\nEcografía hepática',
    dx: `${dx}, tratado con braquiterapia (placa de ${iso})${f ? ' en ' + MES[+f.slice(5, 7) - 1] + ' de ' + f.slice(0, 4) : ''}. Control sistémico semestral.`
  }
}

/* Sin prepaga conocida: vacía o PARTICULAR (en Treelan, PARTICULAR muchas veces quiere decir que no se anotó la prepaga). */
export const sinPrepaga = p => !p.cobertura || /^particular\b/i.test(p.cobertura.trim());

export function ordenForm(p, o) {
  const d = ordenDefaults(p), v = { ...d, ...o };
  const falta = ['mail', 'cobertura', 'dni'].filter(k => !p[k]).map(k => ({ mail: 'mail', cobertura: 'cobertura', dni: 'DNI' }[k]));
  return `<div class="dlg" style="max-width:560px"><h2>Orden de hepatograma y ecografía hepática</h2>
  <p class="mut">${esc(full(p))} · HC ${esc(p.hc)}${p.cobertura ? ' · ' + esc(p.cobertura) : ''}</p>
  ${falta.length ? `<p class="note">Falta ${falta.join(', ')} en Datos del paciente. La orden sale igual, sin ese dato.</p>` : ''}
  ${sinPrepaga(p) && p.cobertura ? '<p class="note">La cobertura dice PARTICULAR: si el paciente tiene prepaga, cargala en Datos del paciente antes de armar la orden.</p>' : ''}
  <div class="fld"><label for="orf">Firma</label><select id="orf">${Object.entries(MEDICOS).map(([k, m]) => `<option value="${k}" ${k == v.firm ? 'selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select></div>
  <div class="fld"><label for="ord">Fecha</label><input type="date" id="ord" value="${esc(v.fecha)}"></div>
  <div class="fld"><label for="ori">Estudios que se piden (uno por renglón)</label><textarea id="ori" rows="3">${esc(v.items)}</textarea></div>
  <div class="fld"><label for="orx">Diagnóstico</label><textarea id="orx" rows="3">${esc(v.dx)}</textarea></div>
  <div id="orerr"></div>
  <div class="row" style="margin-top:14px"><span class="sp"></span><button class="btn" data-act="lbx">Cancelar</button><button class="btn pri" data-act="ordpdf" data-p="${p.id}">Descargar PDF</button></div></div>`
}

const cargar = src => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = src });

export async function ordenPDF(p, v) {
  const { jsPDF } = await import('jspdf');
  const m = MEDICOS[v.firm], W = 612, H = 792, doc = new jsPDF({ unit: 'pt', format: [W, H] });
  doc.setProperties({ title: `Orden - ${full(p)} - HC ${p.hc}`, author: m.nombre });
  // membrete (mismas medidas que el generador de informes)
  doc.addImage(logo, 'PNG', 42, 81 - 39, 183, 39);
  doc.setFillColor(115, 115, 115); doc.rect(438, 94 - 55, 2.2, 55, 'F');
  doc.setTextColor(51, 51, 51); let y = 51;
  for (const [b, t] of [['', 'Montevideo 1410'], ['', '(C1018ACF) Bs. As.  Argentina'], ['Tel', '. (54-11) 4815-5356'], ['Fax', ' (54-11) 4814-4043'], ['', 'www.consultoresoftalmologicos.com']]) {
    let x = 445; doc.setFontSize(9);
    if (b) { doc.setFont('helvetica', 'bold'); doc.text(b, x, y); x += doc.getTextWidth(b) }
    doc.setFont('helvetica', 'normal'); doc.text(t, x, y); y += 10
  }
  if (m.web) { doc.setTextColor(112, 144, 146); doc.setFontSize(9.5); doc.text(m.web, 121, 95) }
  doc.setDrawColor(112, 144, 146); doc.setLineWidth(1); doc.line(21, 721, 590, 721);
  doc.setTextColor(0, 0, 0); doc.setFontSize(14); doc.text(m.nombre, 57, 757);
  const linea = (yy, et, r, s) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text(et, 57, yy); const x = 57 + doc.getTextWidth(et) + 3; doc.setFont('helvetica', 'normal'); doc.setFontSize(s); doc.text(r, x, yy) };
  linea(770, 'Emergencias', `(Teléfono celular):   ${m.tel}`, 9); linea(780, 'E-mail:', m.mail, 8.5);

  // cuerpo
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text('Buenos Aires, ' + largo(v.fecha), W - 57, 130, { align: 'right' });
  y = 175; const fila = (et, val) => { if (!val) return; doc.setFont('helvetica', 'bold'); doc.text(et, 57, y); const x = 57 + doc.getTextWidth(et) + 5; doc.setFont('helvetica', 'normal'); doc.text(String(val), x, y); y += 18 };
  fila('Paciente:', full(p)); fila('DNI:', p.dni); fila('Fecha de nacimiento:', p.nac ? fmt(p.nac) + (age(p.nac) !== '' ? ` (${age(p.nac)} años)` : '') : '');
  fila('Historia clínica:', p.hc); fila('Cobertura:', p.cobertura);
  y += 22; doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('Rp/', 57, y); y += 28; doc.setFontSize(12);
  for (const it of v.items.split('\n').map(s => s.trim()).filter(Boolean)) { doc.text('•  ' + it, 85, y); y += 20 }
  y += 22; doc.setFontSize(11); doc.setFont('helvetica', 'bold'); doc.text('Diagnóstico:', 57, y); y += 16; doc.setFont('helvetica', 'normal');
  const dl = doc.splitTextToSize(v.dx, W - 114); doc.text(dl, 57, y); y += dl.length * 15;

  // firma
  y = Math.max(y + 40, 520); const fd = S.config?.[m.firma];
  if (fd) { const im = await cargar(fd), h = 66, w = h * im.width / im.height; doc.addImage(fd, 'PNG', W / 2 - w / 2, y, w, h) }
  y += 80; doc.text(m.nombre, W / 2, y, { align: 'center' }); doc.text(m.mn, W / 2, y + 14, { align: 'center' });
  const nombre = `${p.hc} - ${p.ape}, ${String(p.nom).split(' ')[0]} ${aammdd(v.fecha)} orden hepatograma y eco hepatica.pdf`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\\/:*?"<>|]/g, ' ');
  return { blob: doc.output('blob'), nombre, sinFirma: !fd }
}

export const ordenMail = (p, v) => {
  const m = MEDICOS[v.firm], to = String(p.mail || '').split(/[,;\s]+/).filter(x => x.includes('@')).join(',');
  const body = `Estimado/a ${String(p.nom).split(' ')[0]}:\n\nLe enviamos adjunta la orden para el control semestral: ${v.items.split('\n').filter(Boolean).join(' y ').toLowerCase()}. Cuando tenga los resultados, por favor tráigalos al próximo control o envíelos por este medio.\n\nSaludos cordiales,\n${m.nombre}\n${m.mn}\nConsultores Oftalmológicos`;
  return `mailto:${encodeURIComponent(to).replace(/%2C/g, ',').replace(/%40/g, '@')}?subject=${encodeURIComponent('Orden de control: hepatograma y ecografía hepática')}&body=${encodeURIComponent(body)}`
};
