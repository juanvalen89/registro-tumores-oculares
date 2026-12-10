"""Importación complementaria: compara la base Access de hoy con la importación que ya está en la app.

Uso:
  python3 complemento.py <carpeta de datos> <importación ya cargada .json> <carpeta de salida>

Arma dos archivos:
  complemento_AAMMDD.json   pacientes que no estaban en el registro (hoy: hemangioma, hemangioblastoma,
                            tumor vasoproliferativo, melanocitoma). Se carga en Importar › Importar, como un
                            lote aparte que se puede deshacer. No trae nada de los pacientes que ya existen.
  correcciones_AAMMDD.json  cambios para pacientes que ya existen: diagnóstico (nevus gigante, melanocitoma),
                            fallecimientos que no se habían detectado y textos que se editaron en Access después
                            de la importación. La app los aplica uno por uno, auditados, y solo si nadie cambió
                            ese dato a mano.
La base Access no se modifica.
"""
import json, os, re, sys, tempfile
from collections import Counter
from datetime import date

sys.path.insert(0, __file__.rsplit('/', 1)[0])
import importar

TABLAS = ['pacientes', 'lesiones', 'tratamientos', 'ecografias', 'mediciones', 'consultas', 'eventos', 'revision_padron']
TXT_TRAT = ['observ', 'result', 'complic']  # campos de texto de Access que la app deja editar
lf = lambda v: re.sub(r'\r\n?', '\n', v or '').strip()


def main(datos, vieja, salida):
    with tempfile.TemporaryDirectory() as tmp:
        importar.main(datos, f'{tmp}/nueva.json')
        nueva = json.load(open(f'{tmp}/nueva.json', encoding='utf-8'))
    vieja = json.load(open(vieja, encoding='utf-8'))
    N, V = nueva['tablas'], vieja['tablas']

    # ---- a qué paciente ya cargado corresponde cada paciente nuevo (mismo id o filas de Access en común) ----
    vpac = {p['id']: p for p in V['pacientes']}
    fila_pac = {}
    for t in ('tratamientos', 'ecografias'):
        for r in V[t]:
            for i in [r['id_access']] + r['access_original'].get('Id duplicados', []):
                fila_pac[(t, i)] = r['paciente_id']
    destino = {}
    for p in N['pacientes']:
        if p['id'] in vpac:
            destino[p['id']] = p['id']
    for t in ('tratamientos', 'ecografias'):
        for r in N[t]:
            for i in [r['id_access']] + r['access_original'].get('Id duplicados', []):
                v = fila_pac.get((t, i))
                if v and r['paciente_id'] not in destino:
                    destino[r['paciente_id']] = v
    nuevos = {p['id'] for p in N['pacientes'] if p['id'] not in destino}

    # ---- lote complementario: solo pacientes nuevos, con números S/HC que siguen a los ya usados ----
    ids_viejos = {r['id'] for t in TABLAS for r in V[t]}
    hcs_viejas = {p['hc'] for p in V['pacientes']}
    shc = max([int(p['hc'][5:]) for p in V['pacientes'] if p['hc'].startswith('S/HC-')] + [0])
    lote = {t: [] for t in TABLAS}
    for p in N['pacientes']:
        if p['id'] not in nuevos:
            continue
        p = dict(p)
        if p['hc'].startswith('S/HC-'):
            shc += 1
            p['hc'] = f'S/HC-{shc:04d}'
        if p['hc'] in hcs_viejas:
            raise SystemExit(f'HC {p["hc"]} ya está en el registro con otro paciente: revisar antes de importar')
        lote['pacientes'].append(p)
    for t in TABLAS[1:]:
        for r in N[t]:
            pid = r.get('paciente_id') or (r.get('datos') or {}).get('paciente_id')
            if pid in nuevos:
                if r['id'] in ids_viejos:
                    raise SystemExit(f'{t} {r["id"]} ya está cargado: revisar antes de importar')
                lote[t].append(r)

    # ---- correcciones para pacientes que ya existen ----
    corr = []
    vles = {l['paciente_id']: l for l in V['lesiones']}
    vev = {(e['paciente_id'], e['tipo']): e for e in V['eventos']}
    vtrat = {r['id']: r for r in V['tratamientos']}
    hc_de = {p['id']: p['hc'] for p in V['pacientes']}
    nom_de = {p['id']: f"{p['ape']}, {p['nom']}" for p in V['pacientes']}
    base = lambda pid: dict(paciente_id=pid, hc=hc_de[pid], nombre=nom_de[pid])
    for l in N['lesiones']:
        pid = destino.get(l['paciente_id'])
        if not pid or pid not in vles:
            continue
        a, b = vles[pid]['dx'], l['dx']
        if b and a != b and re.sub(r' \(dudoso\)', '', b) not in ('Melanoma', 'Nevus'):
            corr.append(dict(base(pid), tipo='campo', tabla='les', id=vles[pid]['id'], campo='dx', antes=a, despues=b,
                             motivo=f'Access lo codifica como {b.lower()} ({vles[pid]["motivo_orig"] or "en los códigos de ecografía"})'))
    for e in N['eventos']:
        pid = destino.get(e['paciente_id'])
        if not pid or e['tipo'] != 'Fallecimiento':
            continue
        v = vev.get((pid, 'Fallecimiento'))
        if v is None:
            corr.append(dict(base(pid), tipo='evento', evento={k: e[k] for k in ('tipo', 'val', 'fecha', 'detalle', 'orig')},
                             motivo='Access dice: ' + (e['orig'] or '')))
        elif v['val'] != e['val']:
            corr.append(dict(base(pid), tipo='campo', tabla='ev', id=v['id'], campo='val', antes=v['val'], despues=e['val'], motivo='Access dice: ' + (e['orig'] or '')))
        elif e['fecha'] and not v['fecha']:
            # la importación anterior no había encontrado la fecha en el texto
            for c in ('fecha', 'detalle'):
                if e[c] and not v[c]:
                    corr.append(dict(base(pid), tipo='campo', tabla='ev', id=v['id'], campo=c, antes=v[c], despues=e[c], motivo='Access dice: ' + (e['orig'] or '')))
    for r in N['tratamientos']:
        o = vtrat.get(r['id'])
        if not o:
            continue
        for c in TXT_TRAT:
            if lf(o[c]) != lf(r[c]):
                corr.append(dict(base(o['paciente_id']), tipo='campo', tabla='trat', id=o['id'], campo=c, antes=o[c], despues=r[c],
                                 motivo=f'Se editó en Access después de la importación (Cirugía Id {r["id_access"]})'))

    hoy = date.today().strftime('%y%m%d')
    res = dict(Counter(l['dx'] or 'Sin dato' for l in lote['lesiones']))
    doc = dict(formato='registro-tumores-importacion-1', generado=nueva['generado'], fuente=nueva['fuente'] + ' (complemento: pacientes nuevos)',
               resumen={'pacientes nuevos': len(lote['pacientes']), **{f'diagnóstico: {k}': v for k, v in res.items()},
                        **{t: len(lote[t]) for t in TABLAS[1:]}}, tablas=lote)
    os.makedirs(salida, exist_ok=True)
    with open(f'{salida}/complemento_{hoy}.json', 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, ensure_ascii=False, separators=(',', ':'))
    with open(f'{salida}/correcciones_{hoy}.json', 'w', encoding='utf-8') as fh:
        json.dump(dict(formato='registro-tumores-correcciones-1', generado=nueva['generado'], correcciones=corr), fh, ensure_ascii=False, indent=1)
    print(json.dumps(doc['resumen'], ensure_ascii=False, indent=1))
    print('correcciones', Counter((c['tipo'], c.get('campo')) for c in corr))
    for c in corr:
        print(' ', c['hc'], c['nombre'], c['tipo'], c.get('campo', ''), c.get('antes', ''), '->', c.get('despues', c.get('evento', {}).get('val')), '|', c['motivo'][:90])


if __name__ == '__main__':
    main(*sys.argv[1:4])
