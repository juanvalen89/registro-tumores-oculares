"""Prepagas desde el export de Treelan, para completar la cobertura de los pacientes del registro.

En Treelan, cuando la "Cobertura" de la ficha es PARTICULAR, la prepaga real suele estar escrita a mano
en "Nro Afiliado" (p. ej. "OSDE 61 123456 5 01"), y "Plan" tiene las iniciales del médico (AG, MD…).
La importación original tomó Cobertura + Plan, así que quedaron valores como "PARTICULAR · MD".

Uso (en la Mac, con el export de Treelan):
  python3 coberturas.py extraer <carpeta treelan_hc> <salida.raw.tsv> [desde hasta]   # lee las fichas
  python3 coberturas.py armar <carpeta treelan_hc> <salida.raw.tsv> <coberturas.tsv>  # arma el archivo

extraer recorre hc/<prefijo>/<HC>/ficha.html.gz; con desde/hasta procesa solo esos prefijos (en orden) y
agrega al archivo, para poder hacerlo en tandas. armar escribe el archivo que se carga en la app
(Importar → Prepagas). Columnas: hc, anterior (lo que dejó la importación), cobertura (la propuesta).
La app solo cambia pacientes del registro cuya cobertura esté vacía o siga igual a "anterior".
No se inventa nada: la propuesta es el texto de Treelan tal cual, sin las iniciales del médico.
"""
import csv, gzip, html, os, re, sys

from padron import norm

RX = re.compile(r'Cobertura:</strong>(.*?)-\s*<strong>Plan:</strong>(.*?)-\s*<strong>Nro Afiliado:</strong>([^<]*)', re.S)
LIMPIO = lambda s: ' '.join(html.unescape(s).split())


def extraer(base, out, desde=0, hasta=None):
    pres = sorted(os.listdir(os.path.join(base, 'hc')))[desde:hasta]
    nuevo = not os.path.exists(out) or desde == 0
    n = 0
    with open(out, 'w' if nuevo else 'a', encoding='utf-8') as o:
        if nuevo:
            o.write('hc\tcobertura\tplan\tafiliado\n')
        for pre in pres:
            dp = os.path.join(base, 'hc', pre)
            if not os.path.isdir(dp):
                continue
            for hc in os.listdir(dp):
                try:
                    t = gzip.open(os.path.join(dp, hc, 'ficha.html.gz'), 'rt', encoding='utf-8', errors='replace').read()
                except OSError:
                    continue
                m = RX.search(t)
                if m:
                    o.write('\t'.join([hc] + [LIMPIO(x).replace('\t', ' ') for x in m.groups()]) + '\n'); n += 1
    print(n, 'fichas')


def sin_prepaga(a):
    """'no tiene', 'particular', 'part.' y similares: el paciente no informó prepaga."""
    return bool(re.match(r'(no\b|notiene\b|part|sin\b|ninguna\b)', norm(a)))


def propuesta(cob, plan, afi):
    tiene_letras = re.search(r'[^\W\d_]{2,}', afi)
    tiene_num = re.search(r'\d', afi) and not set(afi.strip()) <= set('*')
    if not cob:
        return afi if tiene_letras and not sin_prepaga(afi) else ''
    if norm(cob).startswith('particular'):
        if tiene_letras and not sin_prepaga(afi):
            return afi                       # la prepaga escrita a mano, tal cual
        return 'PARTICULAR'                  # sin las iniciales del médico
    out = cob
    if plan and norm(plan) != norm(cob):
        out += ' · ' + plan
    if tiene_num or tiene_letras:
        out += ' · afiliado ' + afi
    return out


def armar(base, raw, out):
    # lo que dejó la importación: Cobertura + Plan del índice que se usó entonces
    ant = {}
    with gzip.open(os.path.join(base, 'indice_fichas_registro.tsv.gz'), 'rt', encoding='utf-8', errors='replace') as f:
        for c in csv.reader(f, delimiter='\t', quoting=csv.QUOTE_NONE):
            if len(c) < 9 or c[1] == 'ERROR':
                continue
            cob = c[7].strip()
            if cob and c[8].strip() and norm(c[8]) != norm(cob):
                cob += ' · ' + c[8].strip()
            ant[c[0].strip()] = cob
    n = 0
    with open(raw, encoding='utf-8') as f, open(out, 'w', encoding='utf-8') as o:
        o.write('hc\tanterior\tcobertura\n')
        for r in csv.DictReader(f, delimiter='\t', quoting=csv.QUOTE_NONE):
            p = propuesta(r['cobertura'].strip(), r['plan'].strip(), r['afiliado'].strip())
            a = ant.get(r['hc'], '')
            if p and p != a:
                o.write(f"{r['hc']}\t{a}\t{p}\n"); n += 1
    print(n, 'coberturas para revisar en la app')


if __name__ == '__main__':
    if sys.argv[1] == 'extraer':
        extraer(sys.argv[2], sys.argv[3], *(int(x) for x in sys.argv[4:6]))
    else:
        armar(sys.argv[2], sys.argv[3], sys.argv[4])
