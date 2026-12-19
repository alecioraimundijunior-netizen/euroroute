#!/usr/bin/env python3
"""Lista oficial da UE de parques de camiões (Regulamento Delegado (UE) 885/2013) -> dados/parques-ue.json

Fonte: https://data.europa.eu/data/datasets/etpa (ficheiros DATEX II de cada país, dados abertos da Comissão Europeia).
Uso:
  python3 tools/parques-ue/gerar.py baixar PASTA     # descarrega os XML de todos os países para PASTA
  python3 tools/parques-ue/gerar.py gerar PASTA      # lê os XML e escreve dados/parques-ue.json

Cada parque no JSON: [lat, lng, serviços (letras), lugares camião ou 0, pago (1/0/-1 = não se sabe), nome, país]
Letras: w WC, s duche, i Wi-Fi, r restaurante/café, f combustível, l loja, a multibanco, e carregador elétrico,
        h hotel, g guarda 24 h, c câmaras, v vedado, z iluminado, m água potável
"""
import json, os, sys, urllib.request, xml.etree.ElementTree as ET

API = 'https://data.europa.eu/api/hub/search/datasets/etpa'
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'dados', 'parques-ue.json')

# tipos DATEX II -> letra
MAP = {
    'toilet': 'w', 'shower': 's', 'internetWireless': 'i',
    'restaurant': 'r', 'motorwayRestaurant': 'r', 'motorwayRestaurantSmall': 'r', 'restaurantSelfService': 'r', 'cafe': 'r', 'kiosk': 'r',
    'petrolStation': 'f', 'shop': 'l', 'cashMachine': 'a', 'electricChargingStation': 'e',
    'hotel': 'h', 'motel': 'h', 'overnightAccommodation': 'h',
    'guard24hours': 'g', 'securityStaff': 'g', 'patrol': 'g', 'cctv': 'c',
    'fences': 'v', 'areaSeperatedFromSurroundings': 'v', 'lighting': 'z', 'floodLight': 'z', 'freshWater': 'm',
}
ORDER = 'wsirflaehgcvzm'


def ln(t):
    return t.rsplit('}', 1)[-1]


def baixar(pasta):
    os.makedirs(pasta, exist_ok=True)
    d = json.load(urllib.request.urlopen(API, timeout=60))['result']
    vistos = set()
    for x in d.get('distributions', []):
        u = (x.get('download_url') or x.get('access_url') or [''])[0]
        if '/etpa/' not in u or u in vistos:
            continue
        vistos.add(u)
        nome = os.path.join(pasta, f'{len(vistos):02d}.xml')
        try:
            with urllib.request.urlopen(u, timeout=120) as r, open(nome, 'wb') as f:
                f.write(r.read())
            print('ok', u)
        except Exception as e:
            print('falhou', u, e)


def txt(el, nome):
    for e in el.iter():
        if ln(e.tag) == nome and e.text:
            return e.text.strip()
    return None


def parque(rec, pais):
    lat = lng = None
    for e in rec.iter():
        if ln(e.tag) == 'pointCoordinates':
            lat, lng = txt(e, 'latitude'), txt(e, 'longitude')
            break
    if not lat:
        return None
    lat, lng = float(lat), float(lng)
    if not (30 < lat < 72 and -25 < lng < 45):
        return None
    nm = ''
    for e in rec:
        if ln(e.tag) == 'parkingName':
            nm = txt(e, 'value') or ''
    sv = set()
    for e in rec.iter():
        k = ln(e.tag)
        if k in ('equipmentType', 'serviceFacilityType', 'parkingSecurity') and e.text and e.text.strip() in MAP:
            sv.add(MAP[e.text.strip()])
    lug = 0
    for g in rec.iter():
        if ln(g.tag) != 'parkingSpaceBasics':
            continue
        vt = txt(g, 'vehicleType')
        n = txt(g, 'parkingNumberOfSpaces')
        if n and n.isdigit() and vt in ('lorry', 'heavyGoodsVehicle', 'articulatedVehicle', 'trailer', 'lorryWithTrailer'):
            lug += int(n)
    if not lug:
        for e in rec:
            if ln(e.tag) == 'parkingNumberOfSpaces' and e.text and e.text.strip().isdigit():
                lug = int(e.text.strip())
    free = txt(rec, 'freeOfCharge')
    pago = 0 if free == 'true' else 1 if free == 'false' else -1
    return [round(lat, 5), round(lng, 5), ''.join(c for c in ORDER if c in sv), lug, pago, nm[:60], pais]


def gerar(pasta):
    out, vistos = [], set()
    for f in sorted(os.listdir(pasta)):
        if not f.endswith('.xml'):
            continue
        try:
            root = ET.parse(os.path.join(pasta, f)).getroot()
        except ET.ParseError as e:
            print('XML inválido', f, e)
            continue
        pais = ''
        for e in root.iter():
            if ln(e.tag) == 'country' and e.text:
                pais = e.text.strip().upper()[:2]
                break
        n = 0
        for rec in root.iter():
            if ln(rec.tag) != 'parkingRecord':
                continue
            p = parque(rec, pais)
            if not p:
                continue
            if p[6] in ('', 'OT'):  # País Basco e Luxemburgo vêm com o país "other"
                p[6] = 'ES' if p[0] < 44 else 'LU' if 49 < p[0] < 50.3 and 5.6 < p[1] < 6.6 else ''
            k = (round(p[0], 4), round(p[1], 4))
            if k in vistos:
                continue
            vistos.add(k)
            out.append(p)
            n += 1
        print(f, pais, n)
    out.sort(key=lambda p: (p[0], p[1]))
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump({'fonte': 'Comissão Europeia, data.europa.eu/data/datasets/etpa (Reg. 885/2013)', 'campos': 'lat,lng,servicos,lugares,pago,nome,pais', 'p': out}, f, ensure_ascii=False, separators=(',', ':'))
    print(len(out), 'parques ->', os.path.normpath(OUT))


if __name__ == '__main__':
    {'baixar': baixar, 'gerar': gerar}[sys.argv[1]](sys.argv[2])
