// Controles antes de guardar.
// faltan(): datos imprescindibles de un registro nuevo (bloquea).
// avisos(): valores improbables o imposibles (no bloquea: el médico puede guardar igual).
import { today, fmt, age, avNum, SP } from './state.js';

// Agudezas que no son número pero son válidas: cuenta dedos, movimiento de manos, percepción de luz, etc.
const AV_PALABRAS = /^(cd|c\.d\.|cuenta\s*dedos|mm|m\.m\.|mov(imiento)?s?\s*de\s*manos?|bpl|pl|ppl|npl|spl|sin\s*pl|no\s*pl|p\.?\s*l\.?|percep|percibe|amaur|pr[oó]tesis|enucl|ojo\s*artificial|no\s*colabora|nc\b)/i;
export const avReconocida = t => { t = String(t || '').trim(); return !t || avNum(t) != null || AV_PALABRAS.test(t) };

const num = v => { v = String(v ?? '').trim().replace(',', '.'); return v === '' || isNaN(Number(v)) ? null : Number(v) };
const futura = f => f && f > today();
const vieja = f => f && f < '1940-01-01';

export function faltan(k, n, nuevo) {
  if (k == 'cons' && !n.fecha) return 'Falta la fecha de la consulta.';
  if (k == 'pac' && (!n.hc || !n.ape || !n.nom)) return 'HC, apellido y nombres son obligatorios.';
  if (!nuevo) return '';
  if (k == 'trat') { const f = [['fecha', 'fecha'], ['tipo', 'tipo']].filter(([x]) => !n[x]).map(x => x[1]); if (f.length) return 'Completá: ' + f.join(' y ') + ' del tratamiento.' }
  if (k == 'med') { if (!n.fecha) return 'Falta la fecha de la medición.'; if (![n.alt, n.bmay, n.bmen, n.dno].some(v => String(v ?? '').trim())) return 'Cargá al menos una medida.' }
  if (k == 'sist') { const f = [['fecha', 'fecha'], ['estudio', 'estudio']].filter(([x]) => !n[x]).map(x => x[1]); if (f.length) return 'Completá: ' + f.join(' y ') + ' del estudio.' }
  return ''
}

export function avisos(k, n, p) {
  const w = [], fecha = (f, l) => { if (futura(f)) w.push(`${l}: ${fmt(f)} es una fecha futura.`); else if (vieja(f)) w.push(`${l}: ${fmt(f)} parece mal tipeada.`) };
  if (k == 'cons') {
    fecha(n.fecha, 'Fecha de consulta');
    if (n.prox && n.fecha && n.prox < n.fecha) w.push(`El próximo control (${fmt(n.prox)}) es anterior a la consulta.`);
    for (const o of ['od', 'oi']) {
      const av = n.av?.[o], pio = n.pio?.[o], O = o.toUpperCase();
      if (!avReconocida(av)) w.push(`AV ${O} "${av}" no se reconoce: no va a aparecer en gráficos ni estadística. Usá por ejemplo 0,5 · 5/10 · 0,4-2 · cd · mm · pl · npl.`);
      if (String(pio || '').trim()) { const x = num(pio); if (x == null) w.push(`PIO ${O} "${pio}" no es un número.`); else if (x < 0 || x > 80) w.push(`PIO ${O} ${pio} mmHg está fuera de lo posible (0 a 80).`) }
    }
  }
  if (k == 'pac') {
    if (futura(n.nac)) w.push(`La fecha de nacimiento ${fmt(n.nac)} es futura.`);
    else if (n.nac && age(n.nac) > 110) w.push(`La fecha de nacimiento ${fmt(n.nac)} da ${age(n.nac)} años.`);
  }
  if (k == 'les') fecha(n.fdx, 'Fecha de diagnóstico');
  if (k == 'les' && p?.nac && n.fdx && n.fdx < p.nac) w.push('La fecha de diagnóstico es anterior al nacimiento.');
  if (k == 'trat') { fecha(n.fecha, 'Fecha del tratamiento'); if (n.fRetiro && n.fecha && n.fRetiro < n.fecha) w.push('La fecha de retiro de la placa es anterior a la del tratamiento.') }
  if (k == 'sist') fecha(n.fecha, 'Fecha del estudio');
  if (k == 'med') {
    fecha(n.fecha, 'Fecha de la medición');
    for (const [f, l] of SP.med.slice(1, 5)) { const x = num(n[f]); if (x != null && (x < 0 || x > 30)) w.push(`${l}: ${String(n[f]).trim()} mm está fuera de lo esperable (0 a 30 mm).`) }
    const a = num(n.bmay), b = num(n.bmen); if (a != null && b != null && b > a) w.push('La base menor es más grande que la base mayor.');
  }
  return w
}
