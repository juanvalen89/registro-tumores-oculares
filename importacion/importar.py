"""Arma el archivo de importación del registro a partir de la base Access y de las fichas de Treelan.

Uso:
  python3 importar.py <carpeta de datos> <archivo de salida .json>

La carpeta de datos tiene:
  cir.csv, eco.csv  exportados de Access con mdb-export (tablas Cirugía y Ecografía, sin tocar)
  fichas.tsv        índice de fichas de Treelan: hc, nombre, hc anterior, dni, mail, nacimiento, sexo, cobertura, plan

Nada de esto modifica Access. Los datos de pacientes nunca se guardan en el repositorio.
Reglas:
  - Cada fila de Access se conserva completa en access_original (tratamientos y ecografías).
  - Lo que no se puede deducir con seguridad queda vacío, "Sin dato", sin validar o en Revisión.
"""
import json, re, sys, uuid, unicodedata
from collections import defaultdict, Counter
from datetime import date, datetime

sys.path.insert(0, __file__.rsplit('/', 1)[0])
from padron import leer, agrupar, padron, cir_tumoral, cir_tumoral_padron, eco_tumoral, eco_tokens, dx_otros, texto_dx, OTROS, norm, nkey, hc_norm, surname

NS = uuid.UUID('5d0f1c9e-2a7b-4c43-9a51-6c1d2f0b7e11')
uid = lambda *k: str(uuid.uuid5(NS, '|'.join(map(str, k))))
HOY = date.today().isoformat()


# ---------- utilidades ----------
def fecha_access(s):
    """'MM/DD/YY 00:00:00' de mdb-export -> 'YYYY-MM-DD'. Años de 2 dígitos: >30 = 1900."""
    s = (s or '').strip()
    m = re.match(r'^(\d\d)/(\d\d)/(\d\d)', s)
    if not m:
        m2 = re.match(r'^(\d{4})-(\d\d)-(\d\d)', s)
        return f'{m2.group(1)}-{m2.group(2)}-{m2.group(3)}' if m2 else None
    mo, d, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
    y += 1900 if y > 30 else 2000
    try:
        f = date(y, mo, d)
    except ValueError:
        return None
    if f.year < 1950 or f.isoformat() > HOY:
        return None
    return f.isoformat()


def num(s):
    s = (s or '').strip().replace(',', '.')
    try:
        v = round(float(s), 2)
    except ValueError:
        return None
    return v


def ojo(s):
    s = norm(s)
    return 'OD' if s.startswith('der') else 'OI' if s.startswith('izq') else 'AO' if s.startswith('amb') else 'Sin dato'


def limpio(s):
    s = (s or '').replace('\r\n', '\n').strip()
    return s or None


def nombre_partes(n):
    n = re.sub(r'\s+', ' ', (n or '').strip())
    if ',' in n:
        a, b = n.split(',', 1)
    else:
        a, b = n, ''
    tit = lambda x: ' '.join(w[:1].upper() + w[1:].lower() if w.isupper() or w.islower() else w for w in x.split(' ')).strip()
    return a.strip().upper(), tit(b.strip())


def fecha_texto(t, ref=None):
    """Fecha aproximada dentro de un texto libre: 'd/m/yy', 'm/yy', 'mm-yy', 'yyyy'. Devuelve (fecha, exacta)."""
    t = t or ''
    m = re.search(r'\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b', t)
    if m:
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
        y = y + (1900 if y > 30 else 2000) if y < 100 else y
        try:
            return date(y, mo, d).isoformat(), True
        except ValueError:
            pass
    m = re.search(r'\b(\d{1,2})[/-](\d{2}|\d{4})\b', t)
    if m:
        mo, y = int(m.group(1)), int(m.group(2))
        y = y + (1900 if y > 30 else 2000) if y < 100 else y
        if 1 <= mo <= 12 and 1950 <= y <= int(HOY[:4]):
            return date(y, mo, 1).isoformat(), False
    m = re.search(r'\b(19[5-9]\d|20[0-4]\d)\b', t)
    if m:
        return f'{m.group(1)}-01-01', False
    return None, False


# ---------- extracción de medidas desde el informe de ecografía ----------
NUMR = r'(\d{1,2}(?:[.,]\d{1,2})?)'
R_ALT = re.compile(r'(?:altura|espesor|grosor|elevaci[oó]n)(?:\s+m[aá]xima)?[^.\d]{0,40}?' + NUMR + r'\s*mm', re.I)
R_BASE2 = re.compile(r'base[^.\d]{0,40}?' + NUMR + r'\s*(?:mm)?\s*(?:x|×|por|y)\s*' + NUMR, re.I)
R_BASE1 = re.compile(r'base(?:\s+mayor)?[^.\d]{0,40}?' + NUMR + r'\s*mm', re.I)
MULTI = re.compile(r'otr[oa]s?\s+(?:n[oó]dulo|lesi[oó]n|tumor)|dos\s+(?:lesiones|n[oó]dulos|tumores)|ambos ojos|segund[oa] lesi', re.I)


def extraer_medidas(txt):
    """Devuelve (alt, bmay, bmen, texto, segura). segura = un solo valor de altura y sin otras lesiones."""
    txt = txt or ''
    alts = [(m.group(1), m) for m in R_ALT.finditer(txt) if not re.search(r'a la\s*$', txt[max(0, m.start() - 6):m.start()], re.I)]
    if not alts:
        return None
    vals = {num(a) for a, _ in alts}
    alt = num(alts[0][0])
    bmay = bmen = None
    b2 = R_BASE2.search(txt)
    if b2:
        x, y = num(b2.group(1)), num(b2.group(2))
        bmay, bmen = max(x, y), min(x, y)
    else:
        b1 = R_BASE1.search(txt)
        if b1:
            bmay = num(b1.group(1))
    frases = []
    for m in [alts[0][1]] + ([b2] if b2 else []):
        a = txt.rfind('.', 0, m.start()) + 1
        b = txt.find('.', m.end())
        frases.append(txt[a:b if b > 0 else len(txt)].strip())
    texto = ' … '.join(dict.fromkeys(frases))
    plaus = alt is not None and 0.3 <= alt <= 25 and (bmay is None or 1 <= bmay <= 30)
    segura = plaus and len(vals) == 1 and not MULTI.search(txt)
    if alt is None or not (0 < alt <= 30):
        return None
    return alt, bmay, bmen, texto[:1500], segura


# ---------- eventos ----------
EV_CAMPOS = [('Enucleacion', 'Enucleación'), ('Recidiva', 'Recidiva'), ('Metastasis', 'Metástasis'), ('RR', 'Retinopatía por radiación')]
# "fallece" (presente) también: antes solo se reconocía "falleció/fallecido".
R_MUERTE = re.compile(r'\b(muere|muri[oó]|fallec\w*|[oó]bito)\b', re.I)
# "Fallece x met? Viva 3/15": dudoso si hay "?" en la misma frase o dice que sigue viva.
R_DUDA = re.compile(r'\?|\bviv[oa]\b', re.I)


def estado_ev(t):
    s = norm(t)
    if not s:
        return None
    if s.startswith('si') and '?' not in t[:4] and not s.startswith('si indicada'):
        return 'Sí'
    if s.startswith('no') and '?' not in t[:4]:
        return 'No'
    return 'Sin dato'


# ---------- programa ----------
def main(carpeta, salida):
    cir, eco = leer(carpeta)
    fichas = {}
    with open(f'{carpeta}/fichas.tsv', encoding='utf-8') as fh:
        for l in fh:
            v = l.rstrip('\n').split('\t')
            if len(v) >= 9 and v[1] != 'ERROR':
                fichas[v[0]] = v
    por_nombre = defaultdict(list)
    for h, v in fichas.items():
        por_nombre[nkey(v[1])].append(h)

    grupos, ambiguos = agrupar(cir, eco)
    pad = padron(grupos)
    revision = []

    # Pacientes sin HC en Access: si el nombre coincide con una sola ficha de Treelan, se propone esa HC
    # (queda Pendiente y en Revisión). Si esa HC ya es de otro paciente del padrón, se unen.
    propuesta = {}
    for k in [k for k in pad if k.startswith('N:')]:
        c = por_nombre.get(k[2:], [])
        if len(c) == 1:
            h = c[0]
            if h in pad:
                pad[h].extend(pad.pop(k))
                propuesta[h] = k[2:]
            elif h in grupos and not h.startswith('N:'):
                pad[h] = grupos[h] + pad.pop(k)
                propuesta[h] = k[2:]
            else:
                pad[h] = pad.pop(k)
                propuesta[h] = k[2:]

    out = defaultdict(list)
    n_shc = 0
    cont = Counter()
    for clave in sorted(pad, key=lambda k: (k.startswith('N:'), k.zfill(10))):
        filas = pad[clave]
        cirs = [r for t, r in filas if t == 'cir']
        ecos = [r for t, r in filas if t == 'eco']
        hc_raw = sorted({r['H# C#'].strip() for t, r in filas if r['H# C#'].strip()})
        nombres = Counter(r['Nombre'].strip() for t, r in filas if r['Nombre'].strip())
        f = fichas.get(clave) if not clave.startswith('N:') else None
        if clave.startswith('N:'):
            n_shc += 1
            hc = f'S/HC-{n_shc:04d}'
        else:
            hc = clave
        pid = uid('pac', clave)
        nom_acc = nombres.most_common(1)[0][0] if nombres else ''
        ape, nom = nombre_partes(f[1] if f and f[1] else nom_acc)
        estado = 'Confirmada'
        obs = []
        if clave.startswith('N:'):
            estado = 'Pendiente'
            revision.append(dict(txt='Paciente sin número de HC en Access y sin coincidencia única en Treelan', a=nom_acc, b='Buscar la HC en Treelan y cargarla en Datos', datos={'paciente_id': pid}))
        elif clave in propuesta:
            estado = 'Pendiente'
            revision.append(dict(txt='HC propuesta por coincidencia de nombre con Treelan (en Access no tenía HC)', a=nom_acc, b=f'HC {hc} · {f[1] if f else ""}', datos={'paciente_id': pid}))
        elif not f:
            estado = 'Pendiente'
            revision.append(dict(txt='HC de Access que no se encontró en Treelan', a=f'HC {hc} · {nom_acc}', b='Confirmar el número de HC', datos={'paciente_id': pid}))
        else:
            ap_t = norm(f[1]).split(',')[0]
            aps = {surname(n) for n in nombres if surname(n)}
            if aps and not any(a and (a in ap_t or ap_t in a or a.split()[0] == ap_t.split()[0]) for a in aps):
                estado = 'Pendiente'
                revision.append(dict(txt='El apellido de Access no coincide con el de Treelan para esta HC', a=f'Access: {" / ".join(nombres)}', b=f'Treelan: HC {hc} · {f[1]}', datos={'paciente_id': pid}))
        if len({surname(n) for n in nombres if surname(n)}) > 1 and estado == 'Confirmada':
            revision.append(dict(txt='La misma HC aparece con más de un nombre en Access', a=' / '.join(nombres), b=f'HC {hc}' + (f' · Treelan: {f[1]}' if f else ''), datos={'paciente_id': pid}))

        dni = re.sub(r'\D', '', f[3]) if f else ''
        dni = dni if dni and int(dni) > 100000 else None
        nac = None
        if f and re.match(r'\d\d-\d\d-\d{4}', f[5]):
            d, m, y = f[5].split('-')
            if y != '1900':
                try:
                    nac = date(int(y), int(m), int(d)).isoformat()
                except ValueError:
                    nac = None
        sexo = {'F': 'Femenino', 'M': 'Masculino'}.get((f[6] if f else '').strip()[:1].upper(), 'Sin dato')
        mail = (f[4].strip() or None) if f else None
        if mail and '@' not in mail:
            mail = None
        cob = None
        if f and f[7].strip():
            cob = f[7].strip()
            if f[8].strip() and norm(f[8]) != norm(cob):
                cob += ' · ' + f[8].strip()

        tum = [r for r in cirs if cir_tumoral(r)]
        colores = [r['Color'].strip() for r in tum if r['Color'].strip()] or [r['Color'].strip() for r in cirs if r['Color'].strip()]
        col = norm(colores[0]) if colores else ''
        iris = 'Sin dato'
        if colores and len({norm(c) for c in colores}) == 1:
            iris = 'Marrón' if col in ('m', 'marron') else 'Verde' if col in ('v', 'verde') else 'Celeste' if col in ('c', 'celeste', 'a', 'azul') else 'Sin dato'
        out['pacientes'].append(dict(id=pid, hc=hc, ape=ape or 'SIN APELLIDO', nom=nom or '-', dni=dni, nac=nac, sexo=sexo, iris=iris,
                                     mail=mail, cobertura=cob, estado=estado, obs=None,
                                     hc_orig=' | '.join(hc_raw) or None, nom_orig=' | '.join(nombres) or None,
                                     iris_orig=' | '.join(dict.fromkeys(colores)) or None))
        cont['pacientes'] += 1

        # ---- lesión ----
        teco = [r for r in ecos if eco_tumoral(r)]
        toks = set().union(*[eco_tokens(r) for r in teco]) if teco else set()
        mot = ' '.join(r['Motivo de cirugía'] for r in tum).lower()
        otros = Counter()  # dx de OTROS -> [veces, veces con '?']
        dud = Counter()
        for t_, r_ in filas:
            for d_, q_ in dx_otros(t_, r_):
                otros[d_] += 1
                dud[d_] += q_
        prio = [d_ for d_, _ in OTROS if d_ in otros]
        tratado_ml = any(cir_tumoral_padron(r) for r in cirs) and (re.search(r'melan|\bml\b|mmc', mot) or any('placa' in r['Cirugía'].lower() for r in tum))
        if tratado_ml:
            dx = 'Melanoma'
        elif prio:
            dx = prio[0] + (' (dudoso)' if dud[prio[0]] == otros[prio[0]] else '')
            if len(prio) > 1:
                revision.append(dict(txt='Access nombra más de un diagnóstico para este paciente; se eligió el primero', a=' / '.join(prio), b=f'Diagnóstico cargado: {dx}', datos={'paciente_id': pid}))
            elif prio[0] == 'Hemangioblastoma (VHL)' and not any(re.search(r'vhl|hemangioblast|hippel', texto_dx(t_, r_)) for t_, r_ in filas):
                revision.append(dict(txt='Access dice "hemangioma capilar" (de retina): se cargó como hemangioblastoma', a='Hemangioma capilar', b=f'Diagnóstico cargado: {dx}', datos={'paciente_id': pid}))
        elif toks & {'ml', 'melanoma'}:
            dx = 'Melanoma'
        elif re.search(r'nev', mot) or toks & {'ne', 'nevus'}:
            dx = 'Nevus'
        elif 'ml?' in toks:
            dx = 'Melanoma (dudoso)'
        elif 'ne?' in toks:
            dx = 'Nevus (dudoso)'
        else:
            dx = None
        txt_loc = mot + ' ' + ' '.join(r['Cirugía'] for r in tum).lower()
        loc = 'Iris' if 'iris' in txt_loc else 'Cuerpo ciliar' if re.search(r'cuerpo ciliar|\bcc\b|ciliar', txt_loc) else 'Coroides' if re.search(r'coroid|mmc', txt_loc) else None
        if prio and not tratado_ml and not loc:
            # otros tumores: localización solo si Access la escribe ("de retina", "coroideo", "parapapilar")
            t_dx = ' '.join(texto_dx(t_, r_) for t_, r_ in filas if dx_otros(t_, r_))
            loc = 'Retina' if re.search(r'(?<!desprendimiento )de (la )?retina|retinal', t_dx) else 'Nervio óptico' if re.search(r'papil|nervio [oó]ptico', t_dx) else \
                'Coroides' if re.search(r'coroid', t_dx) else 'Iris' if 'iris' in t_dx else 'Cuerpo ciliar' if re.search(r'cuerpo ciliar|ciliar', t_dx) else None
        ojos = Counter(ojo(r['Ojo']) for r in tum if ojo(r['Ojo']) != 'Sin dato') or Counter(ojo(r['Ojo']) for r in teco if ojo(r['Ojo']) != 'Sin dato')
        oj = ('AO' if len(ojos) > 1 and not tum else ojos.most_common(1)[0][0]) if ojos else None
        merids = [r['Meridiano'].strip() for r in tum if r['Meridiano'].strip()]
        fechas_t = sorted(filter(None, [fecha_access(r['Fecha']) for r in tum] + [fecha_access(r['Fecha']) for r in teco]))
        out['lesiones'].append(dict(id=uid('les', clave), paciente_id=pid, ojo=oj, dx=dx, loc=loc,
                                    merid=merids[0].upper() if merids else None, fdx=fechas_t[0] if fechas_t else None, medico=None,
                                    merid_orig=' | '.join(dict.fromkeys(merids)) or None,
                                    motivo_orig=' | '.join(dict.fromkeys(r['Motivo de cirugía'].strip() for r in tum if r['Motivo de cirugía'].strip())) or None,
                                    fr_pn='Sin dato', fr_lsr='Sin dato', fr_grosor='Sin dato', fr_sint='Sin dato', fr_no='Sin dato'))

        # ---- tratamientos (todas las cirugías del paciente; las no tumorales de solo lectura) ----
        vistos = {}
        for r in sorted(cirs, key=lambda r: int(r['Id'])):
            firma = tuple((k, v) for k, v in r.items() if k not in ('Id', '_vinculo'))
            if firma in vistos:
                vistos[firma]['access_original']['Id duplicados'].append(r['Id'])
                cont['cirugías duplicadas'] += 1
                continue
            c = r['Cirugía'].lower()
            tipo = 'Placa I125' if 'placa' in c and 'co' not in c.replace('placa', '') else 'Placa Co60' if 'placa' in c else \
                'TTT' if 'ttt' in c or 'termo' in c else 'Enucleación' if 'enucl' in c else 'PAAF' if 'paaf' in c else 'Otro'
            pa = norm(r['PAAF'])
            paaf_tipo = 'Epitelioide' if 'epitel' in pa else 'Mixto' if 'mixt' in pa else 'Fusiforme' if 'fusi' in pa else ''
            orig = {k: v for k, v in r.items() if not k.startswith('_')}
            orig['Id duplicados'] = []
            t = dict(id=uid('trat', r['Id']), paciente_id=pid, fecha=fecha_access(r['Fecha']), tipo=tipo, proc=limpio(r['Cirugía']),
                     ojo=ojo(r['Ojo']), ojo_orig=limpio(r['Ojo']), deriv=limpio(r['Origen']), edad=limpio(r['Edad']),
                     av_ini=limpio(r['AV inicial']), av_max=limpio(r['AV máxima']), ttt=limpio(r['TTT']), paaf=limpio(r['PAAF']),
                     paaf_tipo=paaf_tipo, ind_enucl=limpio(r['Indic Enucl']), result=limpio(r['Result']), complic=limpio(r['Complic']),
                     observ=limpio(r['Observ']), id_access=r['Id'],
                     isotopo='I-125' if tipo == 'Placa I125' else 'Co-60' if tipo == 'Placa Co60' else '',
                     tumoral=cir_tumoral(r), access_original=orig)
            vistos[firma] = t
            out['tratamientos'].append(t)
            cont['tratamientos tumorales' if t['tumoral'] else 'cirugías no tumorales'] += 1

        # ---- ecografías ----
        vistas = {}
        eco_ids = {}
        primera_hecha = False
        for r in sorted(ecos, key=lambda r: (fecha_access(r['Fecha']) or '9999', int(r['Id']))):
            firma = tuple((k, v) for k, v in r.items() if k not in ('Id', '_vinculo'))
            if firma in vistas:
                vistas[firma]['access_original']['Id duplicados'].append(r['Id'])
                eco_ids[r['Id']] = vistas[firma]['id']
                cont['ecografías duplicadas'] += 1
                continue
            orig = {k: v for k, v in r.items() if not k.startswith('_')}
            orig['Id duplicados'] = []
            es_tum = eco_tumoral(r)
            e = dict(id=uid('eco', r['Id']), paciente_id=pid, fecha=fecha_access(r['Fecha']), ojo=ojo(r['Ojo']), ojo_orig=limpio(r['Ojo']),
                     dr=limpio(r['Dr#']), cod_orig=limpio(r['Códigos']), primera=bool(es_tum and not primera_hecha),
                     obs=limpio(r['Observaciones']), informe=limpio(r['Descripción']), id_access=r['Id'], access_original=orig)
            primera_hecha = primera_hecha or es_tum
            vistas[firma] = e
            eco_ids[r['Id']] = e['id']
            out['ecografias'].append(e)
            cont['ecografías'] += 1
            # mediciones extraídas del informe (solo ecografías del tumor con fecha)
            if es_tum and e['fecha']:
                x = extraer_medidas(r['Descripción'])
                if x:
                    alt, bmay, bmen, texto, segura = x
                    # de otro ojo que el de la lesión, o con lesión en ambos ojos: no se valida sola
                    segura = segura and oj in ('OD', 'OI') and e['ojo'] == oj
                    out['mediciones'].append(dict(id=uid('med-eco', r['Id']), paciente_id=pid, eco_id=e['id'], fecha=e['fecha'], alt=alt,
                                                  bmay=bmay, bmen=bmen, dno=None, fuente='Ecografía (extraída)', texto=texto,
                                                  validada=segura, descartada=False))
                    cont['mediciones de ecografía ' + ('seguras (validadas)' if segura else 'dudosas (a revisar)')] += 1

        # ---- mediciones de la tabla Cirugía y consultas históricas ----
        cons_fechas = set()
        for t in [t for t in out['tratamientos'] if t['paciente_id'] == pid and t['tumoral']]:
            r = t['access_original']
            a0, b0, d0 = num(r['Altura inic']), num(r['Base']), num(r['Distancia NO'])
            if t['fecha'] and (a0 or b0):
                out['mediciones'].append(dict(id=uid('med-ini', r['Id']), paciente_id=pid, eco_id=None, fecha=t['fecha'], alt=a0, bmay=b0, bmen=None,
                                              dno=d0, fuente='Tratamiento · inicial',
                                              texto=f"Access, Cirugía Id {r['Id']}: Altura inic {r['Altura inic'] or '—'} · Base {r['Base'] or '—'} · Distancia NO {r['Distancia NO'] or '—'}",
                                              validada=bool(a0) and a0 <= 25 and (b0 is None or b0 <= 30), descartada=False))
                cont['mediciones iniciales de tratamiento'] += 1
            fu = fecha_access(r['Ult#Ex#'])
            af = num(r['Altura final'])
            if fu and t['fecha'] and fu > t['fecha'] and r['Altura final'].strip():
                out['mediciones'].append(dict(id=uid('med-fin', r['Id']), paciente_id=pid, eco_id=None, fecha=fu, alt=af, bmay=None, bmen=None, dno=None,
                                              fuente='Tratamiento · último control',
                                              texto=f"Access, Cirugía Id {r['Id']}: Altura final {r['Altura final']} al Ult. Ex. {fu}" + (' (0 puede significar sin dato o enucleado: revisar)' if af == 0 else ''),
                                              validada=bool(af) and af <= 25, descartada=False))
                cont['mediciones de último control'] += 1
            if fu and (t['fecha'] is None or fu >= t['fecha']) and fu not in cons_fechas:
                cons_fechas.add(fu)
                av = limpio(r['AV final'])
                out['consultas'].append(dict(id=uid('cons', r['Id']), paciente_id=pid, fecha=fu, medico=None, ojo=t['ojo'] if t['ojo'] in ('OD', 'OI', 'AO') else None,
                                             av_od=av if t['ojo'] == 'OD' else None, av_oi=av if t['ojo'] == 'OI' else None,
                                             obs=f"Último examen registrado en Access (Cirugía Id {r['Id']}, {t['proc'] or ''})." + (f" AV final {av} (ojo sin dato)." if av and t['ojo'] not in ('OD', 'OI') else '') + (f" Altura final {r['Altura final']} mm." if r['Altura final'].strip() else ''),
                                             hist=True))
                cont['consultas históricas'] += 1

        # ---- eventos ----
        evs = {}
        for campo, tipo in EV_CAMPOS:
            textos = [r[campo].strip() for r in tum if r[campo].strip()]
            if not textos:
                continue
            ests = [estado_ev(x) for x in textos]
            val = 'Sí' if 'Sí' in ests else 'No' if ests and all(s == 'No' for s in ests) else 'Sin dato'
            fe = None
            if val == 'Sí':
                for x in textos:
                    if estado_ev(x) == 'Sí':
                        fe, exacta = fecha_texto(re.sub(r'^\s*s[ií]\s*,?', '', x))
                        if fe:
                            break
            det = '; '.join(dict.fromkeys(re.sub(r'^\s*(s[ií]|no)\b[\s,;:]*', '', x, flags=re.I).strip() for x in textos if estado_ev(x) == val)).strip('; ') or None
            if fe and not exacta:
                det = ((det + '. ') if det else '') + 'Fecha aproximada: Access solo da mes y año'
            evs[tipo] = dict(tipo=tipo, val=val, fecha=fe, detalle=det, orig=' | '.join(dict.fromkeys(textos)))
        enu = [t for t in out['tratamientos'] if t['paciente_id'] == pid and t['tipo'] == 'Enucleación' and t['tumoral']]
        if enu:
            e = evs.get('Enucleación') or dict(tipo='Enucleación', val='Sí', fecha=None, detalle=None, orig=None)
            e['val'] = 'Sí'
            e['fecha'] = e['fecha'] or min(filter(None, [t['fecha'] for t in enu]), default=None)
            e['detalle'] = e['detalle'] or 'Enucleación registrada como cirugía en Access'
            evs['Enucleación'] = e
        muertes = []
        for r in tum:
            for campo in ('Result', 'Observ', 'Complic', 'Metastasis'):
                m = R_MUERTE.search(r[campo] or '')
                if m:
                    muertes.append(r[campo].strip())
        if muertes:
            fe, exacta = None, True
            for x in muertes:
                m = R_MUERTE.search(x)
                fe, exacta = fecha_texto(re.split(r'[.;]\s', x[m.start():])[0][:60])  # la fecha que sigue, en la misma frase
                if not fe:
                    fe, exacta = fecha_texto(x[max(0, m.start() - 10):m.start()])
                if fe:
                    break
            dudoso = all(R_DUDA.search(re.split(r'[.;]', x[R_MUERTE.search(x).start():])[0][:40]) or re.search(r'\bviv[oa]\b', x, re.I) for x in muertes)
            fe = None if dudoso else fe
            evs['Fallecimiento'] = dict(tipo='Fallecimiento', val='Sin dato' if dudoso else 'Sí', fecha=fe,
                                        detalle='Fecha aproximada: Access solo da mes o año' if fe and not exacta else None, orig=' | '.join(dict.fromkeys(muertes)))
        for tipo, e in evs.items():
            out['eventos'].append(dict(id=uid('ev', clave, tipo), paciente_id=pid, **e))
            cont['eventos'] += 1

    for a in ambiguos:
        pass
    for i, r in enumerate(revision):
        out['revision_padron'].append(dict(id=uid('rev', i, r['txt'], r['a']), txt=r['txt'], a=r['a'], b=r['b'], datos=r['datos']))
    cont['casos para revisar en el padrón'] = len(revision)
    cont['pacientes sin HC'] = n_shc
    cont['pacientes con HC propuesta por nombre'] = len(propuesta)
    cont['pacientes pendientes'] = sum(1 for p in out['pacientes'] if p['estado'] == 'Pendiente')
    cont['con DNI'] = sum(1 for p in out['pacientes'] if p['dni'])
    cont['con fecha de nacimiento'] = sum(1 for p in out['pacientes'] if p['nac'])
    cont['mediciones'] = len(out['mediciones'])
    cont['diagnóstico'] = dict(Counter(l['dx'] or 'Sin dato' for l in out['lesiones']))
    cont['localización'] = dict(Counter(l['loc'] or 'Sin dato' for l in out['lesiones']))

    # mismas columnas en todas las filas de una tabla
    for t, filas in out.items():
        cols = list(dict.fromkeys(k for f in filas for k in f))
        out[t] = [{k: f.get(k) for k in cols} for f in filas]
    orden = ['pacientes', 'lesiones', 'tratamientos', 'ecografias', 'mediciones', 'consultas', 'eventos', 'revision_padron']
    doc = dict(formato='registro-tumores-importacion-1', generado=datetime.now().isoformat(timespec='seconds'),
               fuente='Acces 261102 final.accdb + índice de fichas Treelan', resumen=dict(cont),
               tablas={t: out[t] for t in orden})
    with open(salida, 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, ensure_ascii=False, separators=(',', ':'))
    print(json.dumps(dict(cont), ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
