#!/usr/bin/env python3
"""EuroRoute: rede de estradas para calcular rotas de camião sem rede, no próprio tablet.

Lê um ficheiro OpenStreetMap (.osm.pbf, já filtrado com `osmium tags-filter`) e escreve um ficheiro
binário (.erg) que a app carrega tal e qual para a memória (Typed Arrays, sem conversões).

Uso: build_graph.py roads.osm.pbf saida.erg CC

Conteúdo do .erg (little endian; cada secção começa num múltiplo de 4 bytes):
  "ERG1" + uint32 tamanho do cabeçalho + cabeçalho JSON (secções, contagens, país, caixa)
  nós:        lat, lon (int32, graus × 1e7), first (uint32 N+1: arcos que saem de cada nó, em CSR)
  arcos:      head (uint32: nó de chegada), edge (uint32: troço; bit 31 = percorrido ao contrário)
  troços:     len (uint32, decímetros), cls, flags, spd (km/h), mw (0,5 t), mh/mwi/ml (dm), max (0,5 t),
              b0, b1 (rumo no início e no fim, 0-255), name, ref (uint32, índice nos textos), g0 (uint32,
              início da geometria intermédia)
  geometria:  glat, glon (int32, pontos entre as duas pontas de cada troço)
  proibições de viragem: rf, rv, rt (uint32: troço de onde vem, nó, troço para onde vai), rk (uint8: 0 = proibido, 1 = só)
  fronteira:  pn (uint32, nós sem saída), po (float64, id OSM desses nós): liga ficheiros de países vizinhos
  pesquisa:   slat, slon (int32), sname (uint32), skind (uint8: 0 cidade, 1 vila, 2 aldeia, 3 bairro, 4 lugar, 9 rua)
  textos:     toff (uint32), tdat (utf-8)
"""
import json, math, re, struct, sys, time
from array import array

import numpy as np
import osmium

T0 = time.time()
def log(*a):
    print(f'[{time.time()-T0:6.0f}s]', *a, flush=True)

# classe da estrada (0 = mais importante) e velocidade típica de um camião, km/h
CLS = {
    'motorway': (0, 85), 'motorway_link': (0, 50), 'trunk': (1, 75), 'trunk_link': (1, 45),
    'primary': (2, 65), 'primary_link': (2, 40), 'secondary': (3, 55), 'secondary_link': (3, 35),
    'tertiary': (4, 45), 'tertiary_link': (4, 30), 'unclassified': (5, 35), 'residential': (6, 25),
    'living_street': (7, 10), 'service': (7, 15), 'road': (6, 25),
}
F_TOLL, F_TUNNEL, F_FERRY, F_ROUND, F_LINK, F_DEST, F_NOHGV, F_BRIDGE = 1, 2, 4, 8, 16, 32, 64, 128
NO_SERVICE = {'parking_aisle', 'driveway', 'drive-through', 'emergency_access', 'alley'}
DENY = {'no', 'private', 'agricultural', 'forestry', 'delivery_no', 'permit', 'military', 'customers_no'}
YES = {'yes', 'designated', 'permissive', 'destination', 'delivery', 'customers'}


def num(v, unit='m'):
    """Lê '3.8', '3.8 m', '12\'6"', '7.5 t', '3500 kg' → número (m ou t). None se não perceber."""
    if not v:
        return None
    v = v.strip().lower().replace(',', '.')
    if v in ('none', 'default', 'unsigned', 'no', 'below_default'):
        return None
    m = re.match(r"^(\d+)\s*'\s*(?:(\d+(?:\.\d+)?)\s*\")?$", v)
    if m:  # pés e polegadas
        return round(int(m.group(1)) * 0.3048 + float(m.group(2) or 0) * 0.0254, 2)
    m = re.match(r'^(\d+(?:\.\d+)?)\s*([a-z]*)', v)
    if not m:
        return None
    x, u = float(m.group(1)), m.group(2)
    if u in ('kg',):
        x /= 1000
    elif u in ('lbs', 'lb'):
        x *= 0.000453592
    elif u in ('st',):  # short tons
        x *= 0.907
    elif u in ('ft',):
        x *= 0.3048
    elif u == 'cm':
        x /= 100
    if unit == 't' and x > 200:  # escrito em kg sem unidade
        x /= 1000
    return x


def speed(v):
    if not v:
        return 0
    v = v.strip().lower()
    m = re.match(r'^(\d+)\s*(mph)?', v)
    if m:
        x = int(m.group(1))
        return min(255, round(x * 1.609 if m.group(2) else x))
    zones = {'urban': 50, 'rural': 90, 'motorway': 120, 'living_street': 20, 'walk': 7}
    for k, s in zones.items():
        if v.endswith(':' + k):
            return s
    return 0


class Rd(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.refs = array('q'); self.lat = array('i'); self.lon = array('i')
        self.wstart = array('I'); self.wid = array('q')
        self.wcls = array('B'); self.wflag = array('B'); self.wspd = array('B'); self.wdir = array('b')
        self.wmw = array('B'); self.wmh = array('B'); self.wmwi = array('B'); self.wml = array('B'); self.wax = array('B')
        self.wname = array('I'); self.wref = array('I'); self.wdst = array('I')
        self.junc = {}  # nó OSM da saída de autoestrada → número da saída
        self.texts = {'': 0}; self.tlist = ['']
        self.rest = []  # (from_way, via_node, to_way, kind)
        self.places = []  # (lat, lon, name, kind)

    def txt(self, s):
        if not s:
            return 0
        i = self.texts.get(s)
        if i is None:
            i = self.texts[s] = len(self.tlist); self.tlist.append(s)
        return i

    def node(self, n):
        t = n.tags
        if t.get('highway') == 'motorway_junction' and t.get('ref'):
            self.junc[n.id] = self.txt(t.get('ref').split(';')[0].strip())
        p = t.get('place')
        if p and t.get('name'):
            k = {'city': 0, 'town': 1, 'village': 2, 'suburb': 3, 'quarter': 3, 'neighbourhood': 3, 'hamlet': 4,
                 'locality': 4, 'isolated_dwelling': 4}.get(p)
            if k is not None and n.location.valid():
                self.places.append((round(n.location.lat * 1e7), round(n.location.lon * 1e7), self.txt(t.get('name')), k))

    def relation(self, r):
        t = r.tags
        if t.get('type') != 'restriction':
            return
        rv = t.get('restriction:hgv') or t.get('restriction')
        if not rv:
            return
        exc = t.get('except', '')
        if 'hgv' in exc:
            return
        kind = 1 if rv.startswith('only_') else 0 if rv.startswith('no_') else None
        if kind is None:
            return
        fr = to = via = None
        for m in r.members:
            if m.role == 'from' and m.type == 'w': fr = m.ref
            elif m.role == 'to' and m.type == 'w': to = m.ref
            elif m.role == 'via':
                if m.type != 'n':
                    return  # proibição com troço no meio: ignorada nesta versão
                via = m.ref
        if fr and to and via:
            self.rest.append((fr, via, to, kind))

    def way(self, w):
        t = w.tags
        hw = t.get('highway')
        ferry = t.get('route') == 'ferry'
        if ferry:
            if t.get('motor_vehicle') in ('no',) or t.get('hgv') == 'no' or t.get('motorcar') == 'no':
                return
            cls, spd0 = 3, 15
        else:
            if hw not in CLS:
                return
            if hw == 'service' and t.get('service') in NO_SERVICE:
                return
            if t.get('area') == 'yes':
                return
            cls, spd0 = CLS[hw]
        flags = 0
        hgv = t.get('hgv') or t.get('goods')
        acc = t.get('motor_vehicle') or t.get('vehicle') or t.get('access')
        if acc in DENY and hgv not in YES:
            if acc in ('private', 'permit', 'customers_no', 'delivery_no'):
                flags |= F_DEST
            else:
                return
        if acc in ('destination', 'delivery', 'customers') and hgv not in ('yes', 'designated'):
            flags |= F_DEST
        if hgv == 'no':
            flags |= F_NOHGV
        elif hgv in ('destination', 'delivery', 'local'):
            flags |= F_DEST
        if t.get('toll') == 'yes' or t.get('toll:hgv') == 'yes' or t.get('toll:N3') == 'yes':
            flags |= F_TOLL
        if t.get('tunnel') in ('yes', 'building_passage', 'covered') or t.get('covered') == 'yes':
            flags |= F_TUNNEL
        if t.get('bridge') and t.get('bridge') != 'no':
            flags |= F_BRIDGE
        if ferry:
            flags |= F_FERRY
        jn = t.get('junction')
        if jn in ('roundabout', 'circular'):
            flags |= F_ROUND
        if hw and hw.endswith('_link'):
            flags |= F_LINK
        ow = t.get('oneway:hgv') or t.get('oneway')
        d = 0
        if ow in ('yes', 'true', '1'):
            d = 1
        elif ow == '-1' or ow == 'reverse':
            d = -1
        elif ow == 'no':
            d = 0
        elif jn in ('roundabout', 'circular') or hw in ('motorway', 'motorway_link'):
            d = 1
        if ow == 'reversible' or ow == 'alternating':
            return
        sp = speed(t.get('maxspeed:hgv') or t.get('maxspeed'))
        if ferry:
            sp = 0
        def q(v, mul, cap=255):
            if v is None or v <= 0:
                return 0
            return max(1, min(cap, int(v * mul)))
        mw = q(num(t.get('maxweight:hgv') or t.get('maxweight'), 't'), 2)
        mh = q(num(t.get('maxheight:physical') or t.get('maxheight')), 10)
        mwi = q(num(t.get('maxwidth:physical') or t.get('maxwidth')), 10)
        ml = q(num(t.get('maxlength:hgv') or t.get('maxlength')), 10)
        ax = q(num(t.get('maxaxleload'), 't'), 2)
        nodes = w.nodes
        if len(nodes) < 2:
            return
        n0 = len(self.refs)
        try:
            for nd in nodes:
                loc = nd.location
                self.lat.append(round(loc.lat * 1e7)); self.lon.append(round(loc.lon * 1e7)); self.refs.append(nd.ref)
        except osmium.InvalidLocationError:
            del self.refs[n0:]; del self.lat[n0:]; del self.lon[n0:]
            return
        self.wstart.append(n0); self.wid.append(w.id)
        self.wcls.append(cls); self.wflag.append(flags); self.wspd.append(sp); self.wdir.append(d)
        self.wmw.append(mw); self.wmh.append(mh); self.wmwi.append(mwi); self.wml.append(ml); self.wax.append(ax)
        name = t.get('name') or (t.get('name:pt') if not t.get('name') else '')
        if ferry and not name:
            name = 'Ferry'
        self.wname.append(self.txt(name)); self.wref.append(self.txt((t.get('ref') or '').replace(';', ' / ')))
        # placas: destinos escritos nos ramais (destination / destination:ref)
        dst = ' / '.join(x for x in [(t.get('destination:ref') or '').replace(';', ' / '), (t.get('destination') or '').replace(';', ' / ')] if x)
        self.wdst.append(self.txt(dst[:120]))


def bearing(la1, lo1, la2, lo2):
    """rumo de 1 para 2, 0-255 (0 = norte). Vectorizado."""
    p1 = np.radians(la1 / 1e7); p2 = np.radians(la2 / 1e7); dl = np.radians((lo2 - lo1) / 1e7)
    y = np.sin(dl) * np.cos(p2); x = np.cos(p1) * np.sin(p2) - np.sin(p1) * np.cos(p2) * np.cos(dl)
    b = (np.degrees(np.arctan2(y, x)) + 360) % 360
    return (np.round(b / 360 * 256).astype(np.int64) % 256).astype(np.uint8)


def main():
    src, out, cc = sys.argv[1], sys.argv[2], sys.argv[3].upper()
    h = Rd()
    h.apply_file(src, locations=True, idx='sparse_mem_array')
    log('lido:', len(h.wid), 'troços OSM,', len(h.refs), 'pontos,', len(h.rest), 'proibições,', len(h.places), 'lugares')

    refs = np.frombuffer(h.refs, dtype=np.int64)
    lat = np.frombuffer(h.lat, dtype=np.int32).astype(np.int64)
    lon = np.frombuffer(h.lon, dtype=np.int32).astype(np.int64)
    W = len(h.wid)
    ws = np.frombuffer(h.wstart, dtype=np.uint32).astype(np.int64)
    we = np.append(ws[1:], len(refs))  # fim (exclusivo)

    # nós da rede: pontas de troços OSM e pontos partilhados por mais de um troço (ou repetidos no mesmo)
    uniq, inv, cnt = np.unique(refs, return_inverse=True, return_counts=True)
    isg = cnt[inv] >= 2
    isg[ws] = True; isg[we - 1] = True
    # simplificar a geometria: tira pontos intermédios que se desviam menos de 1,5 m da linha entre os vizinhos
    la_m = lat / 1e7 * 110540.0; lo_m = lon / 1e7 * 111320.0 * np.cos(np.radians(lat / 1e7))
    keep_pt = np.ones(len(refs), bool)
    for rnd in range(8):
        ix = np.nonzero(keep_pt)[0]
        j = np.arange(1, len(ix) - 1)
        j = j[(j % 2) == (rnd % 2)]
        j = j[~isg[ix[j]]]
        p0, p1, p2 = ix[j - 1], ix[j], ix[j + 1]
        ax, ay = lo_m[p0], la_m[p0]; bx, by = lo_m[p2], la_m[p2]; px, py = lo_m[p1], la_m[p1]
        dx, dy = bx - ax, by - ay; L2 = dx * dx + dy * dy
        t = np.clip(np.where(L2 > 0, ((px - ax) * dx + (py - ay) * dy) / np.where(L2 > 0, L2, 1), 0), 0, 1)
        d = np.hypot(ax + t * dx - px, ay + t * dy - py)
        rm = p1[d < 1.5]
        keep_pt[rm] = False
        if not len(rm):
            break
    log('pontos depois de simplificar:', int(keep_pt.sum()), 'de', len(refs))
    gpos = np.nonzero(isg)[0]
    wayof = np.searchsorted(ws, gpos, side='right') - 1
    # pares consecutivos de nós da rede dentro do mesmo troço OSM → um troço da rede
    same = wayof[:-1] == wayof[1:]
    a = gpos[:-1][same]; b = gpos[1:][same]; ew = wayof[:-1][same]
    keep = np.ones(len(a), bool)
    # comprimento: soma das distâncias entre pontos (haversine)
    R = 6371008.8
    la = np.radians(lat / 1e7); lo = np.radians(lon / 1e7)
    dla = np.diff(la); dlo = np.diff(lo)
    hv = np.sin(dla / 2) ** 2 + np.cos(la[:-1]) * np.cos(la[1:]) * np.sin(dlo / 2) ** 2
    seg = 2 * R * np.arcsin(np.sqrt(np.minimum(1, hv)))
    cum = np.concatenate([[0], np.cumsum(seg)])
    elen = cum[b] - cum[a]
    keep &= elen > 0.05
    a, b, ew, elen = a[keep], b[keep], ew[keep], elen[keep]
    E = len(a)
    log('troços da rede:', E)

    # nós: índice compacto só dos usados
    nodes_osm, ninv = np.unique(np.concatenate([refs[a], refs[b]]), return_inverse=True)
    N = len(nodes_osm)
    ea = ninv[:E]; eb = ninv[E:]
    nlat = np.zeros(N, np.int32); nlon = np.zeros(N, np.int32)
    nlat[ea] = lat[a]; nlon[ea] = lon[a]; nlat[eb] = lat[b]; nlon[eb] = lon[b]
    log('nós da rede:', N)

    # rumo no início (a → ponto seguinte) e no fim (ponto anterior → b)
    b0 = bearing(lat[a], lon[a], lat[a + 1], lon[a + 1])
    b1 = bearing(lat[b - 1], lon[b - 1], lat[b], lon[b])  # (pontos originais, antes de simplificar: rumo exato nas pontas)

    # geometria intermédia: pontos a+1 .. b-1 que ficaram depois de simplificar, como diferenças em 1e-6 graus (int16)
    kp = keep_pt.copy(); kp[isg] = False
    kcum = np.concatenate([[0], np.cumsum(kp)])
    gl = (kcum[b] - kcum[a + 1]).astype(np.int64)
    g0 = np.concatenate([[0], np.cumsum(gl)]).astype(np.int64)
    G = int(g0[-1])
    kidx = np.nonzero(kp)[0]
    idx = kidx[kcum[a + 1][np.repeat(np.arange(E), gl)] + (np.arange(G) - np.repeat(g0[:-1], gl))]
    qa_lat = np.round(lat[a] / 10).astype(np.int64); qa_lon = np.round(lon[a] / 10).astype(np.int64)
    q_lat = np.round(lat[idx] / 10).astype(np.int64); q_lon = np.round(lon[idx] / 10).astype(np.int64)
    first_of_edge = np.zeros(G, bool); first_of_edge[g0[:-1][gl > 0]] = True
    prev_lat = np.where(first_of_edge, np.repeat(qa_lat, gl), np.concatenate([[0], q_lat[:-1]]))
    prev_lon = np.where(first_of_edge, np.repeat(qa_lon, gl), np.concatenate([[0], q_lon[:-1]]))
    dlat = q_lat - prev_lat; dlon = q_lon - prev_lon
    big = (np.abs(dlat) > 32000) | (np.abs(dlon) > 32000)
    if big.any():
        # saltos maiores do que ~3,5 km entre pontos (ferries, retas longas): acrescenta pontos pelo meio
        eofp = np.repeat(np.arange(E), gl)
        LT, LN, GL = [], [], gl.copy()
        out_lat = []; out_lon = []; out_e = []
        for k in range(G):
            if big[k]:
                n = int(max(abs(dlat[k]), abs(dlon[k])) // 32000) + 1
                for s_ in range(1, n):
                    out_lat.append(int(prev_lat[k] + dlat[k] * s_ // n)); out_lon.append(int(prev_lon[k] + dlon[k] * s_ // n)); out_e.append(eofp[k])
                GL[eofp[k]] += n - 1
            out_lat.append(int(q_lat[k])); out_lon.append(int(q_lon[k])); out_e.append(eofp[k])
        q_lat = np.array(out_lat, np.int64); q_lon = np.array(out_lon, np.int64); gl = GL
        g0 = np.concatenate([[0], np.cumsum(gl)]).astype(np.int64); G = int(g0[-1])
        first_of_edge = np.zeros(G, bool); first_of_edge[g0[:-1][gl > 0]] = True
        prev_lat = np.where(first_of_edge, np.repeat(qa_lat, gl), np.concatenate([[0], q_lat[:-1]]))
        prev_lon = np.where(first_of_edge, np.repeat(qa_lon, gl), np.concatenate([[0], q_lon[:-1]]))
        dlat = q_lat - prev_lat; dlon = q_lon - prev_lon
    assert np.abs(dlat).max(initial=0) < 32768 and np.abs(dlon).max(initial=0) < 32768
    glat = dlat.astype(np.int16); glon = dlon.astype(np.int16)
    log('pontos de geometria:', G)

    wd = np.frombuffer(h.wdir, dtype=np.int8)[ew]
    # arcos: sentido do troço (a→b) se d>=0, ao contrário se d<=0
    fw = wd >= 0; bw = wd <= 0
    tail = np.concatenate([ea[fw], eb[bw]]); head = np.concatenate([eb[fw], ea[bw]])
    eid = np.concatenate([np.nonzero(fw)[0], np.nonzero(bw)[0] | (1 << 31)]).astype(np.uint32)
    order = np.argsort(tail, kind='stable')
    tail, head, eid = tail[order], head[order], eid[order]
    first = np.zeros(N + 1, np.uint32); first[1:] = np.cumsum(np.bincount(tail, minlength=N))
    A = len(head)
    log('arcos:', A)

    def per_way(arr, dt):
        return np.frombuffer(arr, dtype=dt)[ew].astype(dt)
    e_len = np.minimum(np.round(elen * 10), 2**32 - 1).astype(np.uint32)

    # proibições de viragem → (troço de entrada, nó, troço de saída)
    wpos = {int(w): i for i, w in enumerate(h.wid)}
    node_ix = {}
    rf, rv, rt, rk = [], [], [], []
    if h.rest:
        need = set()
        for fr, via, to, k in h.rest:
            need.add(via)
        vi = np.searchsorted(nodes_osm, np.array(sorted(need), dtype=np.int64))
        for nid, i in zip(sorted(need), vi):
            if i < N and nodes_osm[i] == nid:
                node_ix[nid] = int(i)
        # troços da rede de cada troço OSM
        order_w = np.argsort(ew, kind='stable'); ws_e = np.searchsorted(ew[order_w], np.arange(W + 1))
        def edges_at(way, node):
            wi = wpos.get(way)
            if wi is None:
                return []
            res = []
            for j in order_w[ws_e[wi]:ws_e[wi + 1]]:
                if ea[j] == node or eb[j] == node:
                    res.append(int(j))
            return res
        for fr, via, to, k in h.rest:
            v = node_ix.get(via)
            if v is None:
                continue
            fe = edges_at(fr, v); te = edges_at(to, v)
            # troço que atravessa o nó: as duas metades contam (proibido: todas; só: todas as saídas do troço "to" são permitidas)
            if k == 1 and len(fe) > 1:
                continue
            for f_ in fe:
                for t_ in te:
                    if f_ != t_:
                        rf.append(f_); rv.append(v); rt.append(t_); rk.append(k)
    log('proibições ligadas:', len(rf))

    # saídas numeradas de autoestrada (nós highway=motorway_junction)
    jn, jr = [], []
    if h.junc:
        ids = np.array(list(h.junc.keys()), np.int64); vals = np.array(list(h.junc.values()), np.uint32)
        ii = np.searchsorted(nodes_osm, ids); ok = (ii < N); ok[ok] = nodes_osm[ii[ok]] == ids[ok]
        jn = ii[ok].astype(np.uint32); jr = vals[ok]
    log('saídas numeradas:', len(jn))

    # fronteira: nós com um só troço (sem saída) → id OSM, para ligar a ficheiros de países vizinhos
    deg = np.bincount(np.concatenate([ea, eb]), minlength=N)
    pn = np.nonzero(deg == 1)[0].astype(np.uint32)
    po = nodes_osm[pn].astype(np.float64)

    # pesquisa: lugares + ruas (um ponto por nome em cada quadrícula de ~1 km)
    s_lat, s_lon, s_nm, s_k = [], [], [], []
    for la_, lo_, nm, k in h.places:
        s_lat.append(la_); s_lon.append(lo_); s_nm.append(nm); s_k.append(k)
    enm = per_way(h.wname, np.uint32)
    mid = a + (b - a) // 2
    cellk = (enm.astype(np.int64) << 32) | (((lat[mid] // 100000) & 0xFFFF) << 16) | ((lon[mid] // 100000) & 0xFFFF)
    named = enm > 0
    ferry = (per_way(h.wflag, np.uint8) & F_FERRY) > 0
    named &= ~ferry
    _, first_ix = np.unique(cellk[named], return_index=True)
    sel = np.nonzero(named)[0][first_ix]
    s_lat += lat[mid[sel]].tolist(); s_lon += lon[mid[sel]].tolist(); s_nm += enm[sel].tolist(); s_k += [9] * len(sel)
    log('pesquisa:', len(s_nm), 'nomes')

    tb = [s.encode('utf-8') for s in h.tlist]
    toff = np.zeros(len(tb) + 1, np.uint32); toff[1:] = np.cumsum([len(x) for x in tb])
    tdat = b''.join(tb)

    secs = [
        ('lat', nlat, 'i32'), ('lon', nlon, 'i32'), ('first', first, 'u32'),
        ('head', head.astype(np.uint32), 'u32'), ('edge', eid, 'u32'),
        ('len', e_len, 'u32'), ('cls', per_way(h.wcls, np.uint8), 'u8'), ('flags', per_way(h.wflag, np.uint8), 'u8'),
        ('spd', per_way(h.wspd, np.uint8), 'u8'), ('mw', per_way(h.wmw, np.uint8), 'u8'), ('mh', per_way(h.wmh, np.uint8), 'u8'),
        ('mwi', per_way(h.wmwi, np.uint8), 'u8'), ('ml', per_way(h.wml, np.uint8), 'u8'), ('max', per_way(h.wax, np.uint8), 'u8'),
        ('b0', b0, 'u8'), ('b1', b1, 'u8'), ('name', enm, 'u32'), ('ref', per_way(h.wref, np.uint32), 'u32'), ('dst', per_way(h.wdst, np.uint32), 'u32'),
        ('g0', g0.astype(np.uint32), 'u32'), ('glat', glat, 'i16'), ('glon', glon, 'i16'),
        ('rf', np.array(rf, np.uint32), 'u32'), ('rv', np.array(rv, np.uint32), 'u32'), ('rt', np.array(rt, np.uint32), 'u32'),
        ('rk', np.array(rk, np.uint8), 'u8'), ('jn', np.array(jn, np.uint32), 'u32'), ('jr', np.array(jr, np.uint32), 'u32'), ('pn', pn, 'u32'), ('po', po, 'f64'),
        ('slat', np.array(s_lat, np.int32), 'i32'), ('slon', np.array(s_lon, np.int32), 'i32'),
        ('sname', np.array(s_nm, np.uint32), 'u32'), ('skind', np.array(s_k, np.uint8), 'u8'),
        ('toff', toff, 'u32'), ('tdat', np.frombuffer(tdat, np.uint8), 'u8'),
    ]
    hdr = {'v': 3, 'cc': cc, 'N': int(N), 'A': int(A), 'E': int(E), 'G': G,
           'bbox': [int(nlon.min()), int(nlat.min()), int(nlon.max()), int(nlat.max())],
           'built': time.strftime('%Y-%m-%d'), 'secs': {}}
    # posições: calculadas com um cabeçalho provisório de tamanho fixo (reservado)
    HDR_MAX = 8192
    off = 8 + HDR_MAX
    for nm, arr, dt in secs:
        al = 8 if dt == 'f64' else 4
        off = (off + al - 1) // al * al
        hdr['secs'][nm] = [off, int(arr.size), dt]
        off += arr.nbytes
    hj = json.dumps(hdr, separators=(',', ':')).encode()
    assert len(hj) <= HDR_MAX
    with open(out, 'wb') as f:
        f.write(b'ERG1' + struct.pack('<I', len(hj)) + hj.ljust(HDR_MAX, b' '))
        for nm, arr, dt in secs:
            o = hdr['secs'][nm][0]
            f.write(b'\0' * (o - f.tell()))
            f.write(np.ascontiguousarray(arr).tobytes())
    log('escrito', out, f'{off/1e6:.1f} MB')


if __name__ == '__main__':
    main()
