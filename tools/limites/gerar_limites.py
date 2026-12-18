#!/usr/bin/env python3
"""EuroRoute: tabela dos limites de velocidade legais para camiões (pesados > 3,5 t) em cada país.

Fonte: westnordost/osm-legal-default-speeds (código BSD-3), que lê a página "Default speed limits" da wiki do
OpenStreetMap (texto CC BY-SA 2.0). Uso:

  gerar_limites.py legal_default_speeds.json > limites-pesados.json

Saída: { "PT": { "w": [g, v0, v1, v2, v3, v4, v5], ... }, ... }
  tipos: l rua residencial (living street) · u dentro de localidade · r estrada fora de localidade ·
         2 estrada com 2+ faixas em cada sentido · d via com separador central · m via reservada a automóveis · w autoestrada
  g:     limite geral (ligeiros) nesse tipo de estrada, km/h (999 = sem limite geral)
  v0..v5: limite do camião, km/h, por peso e reboque:
         v0 3,5-7,5 t · v1 3,5-7,5 t com reboque · v2 7,5-12 t · v3 7,5-12 t com reboque · v4 > 12 t · v5 > 12 t com reboque
A app só usa a tabela para BAIXAR o limite da estrada para o do camião (o mais baixo dos dois), nunca para o subir.
Por isso, quando há dúvida (várias regiões, várias variantes do mesmo tipo), fica o valor mais alto.
"""
import json, re, sys

PAISES = {'PT': ['PT'], 'ES': ['ES'], 'FR': ['FR'], 'GB': ['GB'], 'NL': ['NL'], 'BE': ['BE-VLG', 'BE-WAL', 'BE-BRU'],
          'DE': ['DE'], 'IT': ['IT'], 'LU': ['LU'], 'CH': ['CH'], 'AT': ['AT'], 'IE': ['IE'], 'PL': ['PL'], 'CZ': ['CZ'],
          'DK': ['DK'], 'SE': ['SE'], 'RO': ['RO']}
TIPOS = {
    'l': ['living street'],
    'u': ['urban', 'United Kingdom: restricted road', 'urban road with 2 or more lanes in each direction', 'Spain: Travesía'],
    'r': [None, 'rural', 'Italy: Strada extraurbana secondaria', 'Italy: Strada extraurbana local'],
    '2': ['rural road with 2 or more lanes in each direction', 'rural single carriageway with 2 or more lanes in each direction'],
    'd': ['rural dual carriageway', 'dual carriageway', 'rural dual carriageway with 2 or more lanes in each direction',
          'Italy: Strada extraurbana principale'],
    'm': ['rural motorroad', 'motorroad'],
    'w': ['rural motorway', 'motorway', 'Italy: Autostrada'],
}
# Correções confirmadas por motoristas (têm prioridade sobre a wiki). Valores do camião [v0..v5]; o limite geral fica o da wiki.
# PT: pesados de mercadorias, com ou sem reboque/semirreboque: 50 nas localidades, 80 nas estradas nacionais e vias reservadas, 90 na autoestrada
#     (a wiki do OpenStreetMap tinha 40/70/80 com reboque: corrigido pelo Alecio, motorista, a 18-12-2026)
CORRIGIR = {'PT': {'u': 50, 'r': 80, '2': 80, 'd': 80, 'm': 80, 'w': 90}}
FALLBACK = {'2': 'r', 'd': '2', 'm': 'd'}
PERFIS = [(7.5, 0), (7.5, 1), (12, 0), (12, 1), (40, 0), (40, 1)]  # (peso bruto t, reboques)


def kmh(v):
    if v is None:
        return None
    v = v.strip()
    if v in ('none', 'signals'):
        return 999
    if v == 'walk':
        return 7
    m = re.match(r'^(\d+(?:\.\d+)?)\s*(mph)?$', v)
    if not m:
        return None
    x = float(m.group(1))
    return round(x * 1.609344) if m.group(2) else round(x)


def cond_ok(c, w, t):
    for p in re.split(r'\s+AND\s+', c.strip(), flags=re.I):
        p = p.strip()
        if p in ('trailer', 'articulated'):
            if not t:
                return False
            continue
        m = re.match(r'^(weightrating|weight)\s*(>=|>|<=|<)\s*(\d+(?:\.\d+)?)$', p)
        if m:
            x = float(m.group(3)); op = m.group(2)
            if not {'>': w > x, '>=': w >= x, '<': w < x, '<=': w <= x}[op]:
                return False
            continue
        m = re.match(r'^trailers\s*(>=|>)\s*(\d+)$', p)
        if m:
            n = int(m.group(2))
            if not (t >= n if m.group(1) == '>=' else t > n):
                return False
            continue
        return False  # wet, horas, etc.: não se aplica sempre
    return True


def truck(tags, w, t):
    vals = []
    for k in ('maxspeed', 'maxspeed:hgv'):
        v = kmh(tags.get(k))
        if v:
            vals.append(v)
    for k in ('maxspeed:conditional', 'maxspeed:hgv:conditional'):
        for part in (tags.get(k) or '').split(';'):
            if '@' not in part:
                continue
            v, c = part.split('@', 1)
            v = kmh(v)
            if v and cond_ok(c.strip().strip('()'), w, t):
                vals.append(v)
    return min(vals) if vals else 999


def main():
    d = json.load(open(sys.argv[1], encoding='utf8'))
    L = d['speedLimitsByCountryCode']
    out = {}
    for cc, regs in PAISES.items():
        rows = {}
        for reg in regs:
            if reg not in L:
                continue
            by = {}
            for e in L[reg]:
                by.setdefault(e.get('name'), e['tags'])
            for ty, names in TIPOS.items():
                cand = [by[n] for n in names if n in by]
                if not cand:
                    continue
                for tags in cand:
                    row = [kmh(tags.get('maxspeed')) or 999] + [truck(tags, w, t) for w, t in PERFIS]
                    old = rows.get(ty)
                    rows[ty] = row if not old else [max(a, b) for a, b in zip(old, row)]
        for ty, fb in FALLBACK.items():
            if ty not in rows:
                f = fb
                while f not in rows and f in FALLBACK:
                    f = FALLBACK[f]
                if f in rows:
                    rows[ty] = rows[f]
        for ty, v in CORRIGIR.get(cc, {}).items():
            if ty in rows:
                rows[ty] = [rows[ty][0]] + [v] * 6
        if rows:
            out[cc] = rows
    meta = d.get('meta', {})
    json.dump({'_fonte': 'osm-legal-default-speeds (BSD-3) / wiki OpenStreetMap "Default speed limits" (CC BY-SA 2.0), revisão '
               + str(meta.get('revisionId', '')) + ' de ' + str(meta.get('timestamp', ''))[:10], **out},
              sys.stdout, ensure_ascii=False, separators=(',', ':'))
    print()


if __name__ == '__main__':
    main()
