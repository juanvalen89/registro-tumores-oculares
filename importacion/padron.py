"""Arma el padrón de pacientes del registro a partir de las tablas Cirugía y Ecografía de Access.

Uso: python3 padron.py <carpeta con cir.csv y eco.csv>  -> imprime estadísticas y escribe padron_hc.txt
"""
import re, sys, unicodedata, csv
from collections import defaultdict, Counter

EXCL = r'conj|hemangi|metást|metast|rtb|carcin|adenocarc|vasoprolif|espinocel'
ECO_TOK = {'ml', 'ml?', 'ne', 'ne?', 'nevus', 'melanoma'}
TRAT_TUM = r'placa|ttt|enucl|paaf|biops|no touch|resecc|extirp'
# Otros tumores intraoculares que se agregaron al registro en 12-2026 (antes quedaban afuera).
# Se buscan solo en Códigos (Ecografía) y en Motivo de cirugía + Cirugía, nunca en el texto del informe.
# En orden de prioridad: si un paciente tiene más de uno, manda el primero (y queda en Revisión).
OTROS = [('Hemangioblastoma (VHL)', r'\bvhl\b|hemangioblast|von hippel|hemangioma capilar'),
         ('Tumor vasoproliferativo', r'vasoprolif|\bvp\b'),
         ('Nevus gigante', r'\b(ne|nevus|nevo)\s*gigante'),
         ('Melanocitoma', r'melanocitoma'),
         ('Hemangioma', r'hemangiom|\bhc\b|sturge')]


def norm(s):
    s = unicodedata.normalize('NFD', str(s or '').lower())
    s = ''.join(ch for ch in s if unicodedata.category(ch) != 'Mn')
    s = re.sub(r'[^a-z ,]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip(' ,')


def nkey(s):
    """Clave de nombre: apellido + primer nombre, sin acentos ni puntuación."""
    n = norm(s)
    if ',' in n:
        a, b = n.split(',', 1)
        b = b.strip().split(' ')[0] if b.strip() else ''
        return (a.strip() + ', ' + b).strip(' ,')
    return n


def hc_norm(s):
    s = str(s or '').strip()
    m = re.match(r'^\s*(\d[\d.\s]*\d|\d)', s)
    if not m:
        return ''
    d = re.sub(r'\D', '', m.group(1))
    return str(int(d)) if len(d) >= 3 else ''


def surname(s):
    return norm(s).split(',')[0].strip()


def leer(carpeta):
    def rd(f):
        with open(f'{carpeta}/{f}', newline='', encoding='utf-8') as fh:
            return list(csv.DictReader(fh))
    return rd('cir.csv'), rd('eco.csv')


def cir_tumoral_padron(r):
    """Cirugía que pone al paciente en el padrón."""
    c, m = r['Cirugía'].lower(), r['Motivo de cirugía'].lower()
    if re.search(EXCL, c) or re.search(EXCL, m):
        return False
    return 'placa' in c or bool(re.search(r'melan|\bml\b|mmc|nev', m))


def texto_dx(t, r):
    return (r['Códigos'] if t == 'eco' else r['Motivo de cirugía'] + ' ' + r['Cirugía']).lower()


def dx_otros(t, r):
    """Diagnósticos de OTROS que nombra la fila: [(dx, dudoso)]. Dudoso = escrito con '?' ('hc?')."""
    s = texto_dx(t, r)
    if 'conj' in s:
        return []
    out = []
    for dx, pat in OTROS:
        ms = list(re.finditer(pat, s))
        if ms:
            out.append((dx, all(s[m.end():m.end() + 2].strip().startswith('?') for m in ms)))
    return out


def cir_tumoral(r):
    """Cirugía del paciente del padrón que se muestra como tratamiento del tumor."""
    if cir_tumoral_padron(r) or dx_otros('cir', r):
        return True
    c, m = r['Cirugía'].lower(), r['Motivo de cirugía'].lower()
    if re.search(EXCL, c) or re.search(EXCL, m) or re.search(r'mnv|mdre|gnv|glauc|hemang|coats|rop', m):
        return False
    return bool(re.search(TRAT_TUM, c)) and (m.strip() == '' or bool(re.search(r'\btu\b|tumor|melan|\bml\b', m)))


def eco_tokens(r):
    return {t for t in re.split(r'[,\s;/+.()]+', r['Códigos'].lower()) if t}


def eco_tumoral(r):
    if re.search(r'conj', r['Códigos'].lower()):
        return False
    return bool(eco_tokens(r) & ECO_TOK) or bool(dx_otros('eco', r))


def agrupar(cir, eco):
    """Devuelve dict clave -> lista de (tabla, fila). Clave = HC normalizada o 'N:'+nombre."""
    filas = [('cir', r) for r in cir] + [('eco', r) for r in eco]
    hc_por_nombre = defaultdict(set)
    for t, r in filas:
        h = hc_norm(r['H# C#'])
        if h and nkey(r['Nombre']):
            hc_por_nombre[nkey(r['Nombre'])].add(h)
    grupos, notas = defaultdict(list), []
    for t, r in filas:
        h = hc_norm(r['H# C#'])
        if not h:
            k = nkey(r['Nombre'])
            cands = hc_por_nombre.get(k, set())
            if len(cands) == 1:
                h = next(iter(cands))
                r['_vinculo'] = 'nombre'
            else:
                if len(cands) > 1:
                    notas.append(('ambiguo', k, sorted(cands)))
                h = 'N:' + k
        grupos[h].append((t, r))
    return grupos, notas


def padron(grupos):
    return {k: v for k, v in grupos.items()
            if any((t == 'cir' and (cir_tumoral_padron(r) or dx_otros('cir', r))) or (t == 'eco' and eco_tumoral(r)) for t, r in v)}


if __name__ == '__main__':
    cir, eco = leer(sys.argv[1])
    g, notas = agrupar(cir, eco)
    p = padron(g)
    sin_hc = [k for k in p if k.startswith('N:')]
    print('grupos', len(g), 'padrón', len(p), 'sin HC', len(sin_hc), 'ambiguos', len(notas))
    print('cir', sum(1 for v in p.values() for t, r in v if t == 'cir'), 'tumorales', sum(1 for v in p.values() for t, r in v if t == 'cir' and cir_tumoral(r)))
    print('eco', sum(1 for v in p.values() for t, r in v if t == 'eco'), 'tumorales', sum(1 for v in p.values() for t, r in v if t == 'eco' and eco_tumoral(r)))
    multi = [k for k, v in p.items() if not k.startswith('N:') and len({surname(r['Nombre']) for t, r in v if surname(r['Nombre'])}) > 1]
    print('HC con apellidos distintos', len(multi))
    print('sin HC ejemplos', sin_hc[:15])
    with open('padron_hc.txt', 'w') as f:
        f.write('\n'.join(sorted(k for k in p if not k.startswith('N:'))))
