#!/usr/bin/env python3
"""Herramientas sobre una transcripción por palabras ({"words":[{text,start,end}]} o una lista).

  palabras.py texto      <transcript.json>                       numera las palabras con sus tiempos y marca las pausas
  palabras.py corregir   <transcript.json> <correcciones.json>   corrige nombres en el mismo archivo ({"Kafe Norte": "Café Norte"})
  palabras.py verificar  <original.json> "<a-b,c-d>" <corte.json> compara lo que debía quedar con lo que se oye en el corte
  palabras.py --test                                             autoprueba
"""
import difflib, json, re, sys

def cargar(p):
    d = json.load(open(p))
    return d, (d['words'] if isinstance(d, dict) else d)

def norma(t):
    return re.sub(r'[^\wñáéíóúü]', '', t.lower())

def texto(w, pausa=0.35):
    out = []
    for i, x in enumerate(w):
        if i and x['start'] - w[i - 1]['end'] >= pausa:
            out.append(f"   · pausa {x['start'] - w[i - 1]['end']:.2f} s")
        out.append(f"{i:4d} {x['start']:7.2f}-{x['end']:6.2f}  {x['text']}")
    return '\n'.join(out)

def corregir(w, tabla):
    reglas = sorted(((k.split(), v.split()) for k, v in tabla.items()), key=lambda r: -len(r[0]))
    i, out, cambios = 0, [], 0
    while i < len(w):
        for viejo, nuevo in reglas:
            tramo = w[i:i + len(viejo)]
            if len(tramo) == len(viejo) and [norma(x['text']) for x in tramo] == [norma(v) for v in viejo]:
                cola = re.search(r'[^\wñáéíóúü]*$', tramo[-1]['text']).group()  # conserva el punto o la coma final
                if len(nuevo) == len(viejo):
                    out += [dict(x, text=n) for x, n in zip(tramo, nuevo)]
                else:  # distinta cantidad de palabras: queda una sola con todo el tramo
                    out.append(dict(tramo[0], text=' '.join(nuevo), end=tramo[-1]['end']))
                out[-1]['text'] += cola
                i += len(viejo); cambios += 1
                break
        else:
            out.append(w[i]); i += 1
    return out, cambios

def rangos(s):
    return [tuple(map(float, r.split('-'))) for r in s.split(',') if r.strip()]

def verificar(orig, keep, corte, margen=0.6):
    """Diferencias entre lo que debía quedar y lo que se oye. Solo cuentan como error las que caen
    a menos de `margen` s de un corte: las demás son variaciones de la transcripción (habla rápida)."""
    ok = [x for x in orig if any(a <= (x['start'] + x['end']) / 2 <= b for a, b in keep)]
    esp, oid = [norma(x['text']) for x in ok], [norma(x['text']) for x in corte]
    bordes = [t for a, b in keep for t in (a, b)]
    # Palabras que un borde parte al medio: no se esperan (su centro quedó afuera), pero la transcripción estira el final
    # sobre el silencio y muchas veces se oyen enteras en el corte.
    partidas = {norma(x['text']) for x in orig if any(x['start'] < t < x['end'] for t in bordes)}
    errores, variaciones = [], []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, esp, oid, autojunk=False).get_opcodes():
        if op == 'equal' or ''.join(esp[i1:i2]) == ''.join(oid[j1:j2]): continue  # juntó o separó palabras: «bienvenidos» → «bien venidos»
        if op == 'insert' and set(oid[j1:j2]) <= partidas:
            variaciones.append(f"palabra partida por un corte que se oye en el corte: «{' '.join(oid[j1:j2])}» (escuchar ese borde)"); continue
        if not ok:  # la toma no tenía palabras y el corte sí (la transcripción inventó algo sobre música)
            variaciones.append(f"«—» → «{' '.join(oid[j1:j2])}»"); continue
        x = ok[min(i1, len(ok) - 1)]
        cerca = any(x['start'] - margen <= t <= x['end'] + margen for t in bordes) or (i1 == i2 and i1 in (0, len(ok)))
        (errores if cerca else variaciones).append(("" if cerca else "variación de la transcripción, lejos de los cortes: ") + f"{x['start']:.2f} s: «{' '.join(esp[i1:i2]) or '—'}» → «{' '.join(oid[j1:j2]) or '—'}»")
    return errores, variaciones, len(esp), len(oid)

def test():
    w = [{'text': t, 'start': i, 'end': i + .8} for i, t in enumerate('Entrás a Kafe Norte. Ñoky'.split())]
    c, n = corregir(w, {'Kafe Norte': 'Café Norte', 'Ñoky': 'Ñoqui', 'a': 'al sitio de'})
    assert [x['text'] for x in c] == ['Entrás', 'al sitio de', 'Café', 'Norte.', 'Ñoqui'] and n == 3, c
    er, va, e, o = verificar(w, [(0, 1.9), (3, 9)], [{'text': t} for t in ['entrás', 'a', 'norte', 'ñoky']])
    assert (e, o, er, va) == (4, 4, [], []), (er, va)
    er, va, *_ = verificar(w, [(0, 1.9), (3, 9)], [{'text': t} for t in ['entrás', 'norte', 'ñoky']])
    assert len(er) == 1 and not va, (er, va)  # falta «a», que está pegada al corte de 1.9 s
    w2 = [{'text': t, 'start': i, 'end': i + .8} for i, t in enumerate('uno dos tres cuatro cinco seis'.split())]
    er, va, *_ = verificar(w2, [(0, 9)], [{'text': t} for t in 'uno dos tres cuarto cinco seis'.split()])
    assert not er and len(va) == 1, (er, va)  # en medio de una frase: variación, no error
    er, va, *_ = verificar(w2, [(0, 9)], [{'text': t} for t in 'unodos tres cuatro cinco seis'.split()])
    assert not er and not va, (er, va)  # juntó dos palabras: ni error ni variación
    w3 = [{'text': 'hacen', 'start': 0, 'end': .4}, {'text': 'esto?', 'start': .4, 'end': 1.1}, {'text': 'Lo', 'start': 4, 'end': 4.2}, {'text': 'hacen', 'start': 4.2, 'end': 4.6}]
    er, va, *_ = verificar(w3, [(0, .55), (3.9, 9)], [{'text': t} for t in ['hacen', 'esto', 'lo', 'hacen']])
    assert not er and len(va) == 1, (er, va)  # «esto?» partida por el corte de 0,55 s, se oye entera: aviso, no ❌
    er, va, e, o = verificar([], [(0, 9)], [{'text': 'gracias'}])
    assert (er, len(va), e, o) == ([], 1, 0, 1), (er, va)  # toma sin palabras: no se cae
    print('ok')

if __name__ == '__main__':
    a = sys.argv[1:]
    if a[:1] == ['--test']: test()
    elif a[:1] == ['texto'] and len(a) == 2: print(texto(cargar(a[1])[1]))
    elif a[:1] == ['corregir'] and len(a) == 3:
        d, w = cargar(a[1]); w, n = corregir(w, json.load(open(a[2])))
        json.dump(dict(d, words=w) if isinstance(d, dict) else w, open(a[1], 'w'), ensure_ascii=False, indent=1)
        print(f'{n} correcciones')
    elif a[:1] == ['verificar'] and len(a) == 4:
        er, va, e, o = verificar(cargar(a[1])[1], rangos(a[2]), cargar(a[3])[1])
        print(f'esperadas {e} · en el corte {o}')
        for v in va: print('  aviso (escuchar si hay dudas):', v)
        for x in er: print('  ❌ junto a un corte, escuchar y corregir el tramo:', x)
        if er: sys.exit(1)
        print('ok: los cortes no se comieron ninguna palabra')
    else: print(__doc__); sys.exit(2)
