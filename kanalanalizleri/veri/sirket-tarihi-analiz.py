import json, re, sys, statistics, collections, datetime

SRC = r'C:\Users\Tekeli\Desktop\Youtube Pipeline\kanalanalizleri\veri\sirket-tarihi-2026-11-07.json'
d = json.load(open(SRC, encoding='utf-8'))
now = datetime.datetime(2026, 11, 7).timestamp() * 1000

NICHE = re.compile(r"history of|the story of|rise and fall|downfall|fall of|what happened to|how .{1,40} became|empire|company|companies|brand|billion|founder|bankrupt|collapse|went wrong|corporate|historia|empresa|marca|geschichte|unternehmen|firma|marke|história|marque|entreprise|auge y ca|aufstieg|ascens", re.I)
FORMATS = [
    ('entire_history', re.compile(r"(entire|complete|full) history of|historia completa|ganze geschichte|história completa|in \d+ (minutes|min)", re.I)),
    ('rise_fall', re.compile(r"rise and fall|downfall|fall of|collapse|auge y ca|aufstieg und fall|ascens", re.I)),
    ('what_happened', re.compile(r"what happened to|qué pasó con|was ist mit|o que aconteceu", re.I)),
    ('how_became', re.compile(r"how .{1,40} (became|built|took over|conquered|dominat)|cómo .{1,40} (se convirtió|conquist)", re.I)),
    ('why_failed', re.compile(r"why .{1,40} (failed|is dying|went bankrupt|is collapsing)|deserve|getting what", re.I)),
    ('story_of', re.compile(r"(untold|true|real|crazy|insane) story|the story of|la historia de|die geschichte|a história", re.I)),
]
BRANDS = ['coca-cola', 'coca cola', 'pepsi', 'nike', 'adidas', 'puma', "mcdonald", 'burger king', 'kfc', 'wendy', 'subway', 'starbucks', 'apple', 'microsoft', 'google', 'amazon', 'netflix', 'disney', 'nintendo', 'sony', 'playstation', 'sega', 'samsung', 'nokia', 'blackberry', 'motorola', 'intel', 'amd', 'nvidia', 'ibm', 'tesla', 'spacex', 'ford', 'toyota', 'honda', 'ferrari', 'lamborghini', 'porsche', 'bmw', 'mercedes', 'volkswagen', 'harley', 'boeing', 'airbus', 'ikea', 'lego', 'mattel', 'barbie', 'hasbro', 'rolex', 'gucci', 'louis vuitton', 'chanel', 'kodak', 'blockbuster', 'sears', 'toys r us', 'walmart', 'target', 'costco', 'red bull', 'monster', 'hershey', 'nestl', 'heinz', 'kellogg', 'mars', 'cadbury', 'oreo', 'tsmc', 'asml', 'uber', 'airbnb', 'facebook', 'meta', 'twitter', 'yahoo', 'xerox', 'general electric', 'ge ', 'enron', 'theranos', 'wework', 'ftx', 'nissan', 'hyundai', 'jeep', 'chevrolet', 'dodge', 'zara', 'h&m', 'shein', 'temu', 'alibaba', 'huawei', 'xiaomi', 'visa', 'paypal', 'jp morgan', 'goldman', 'pfizer', 'johnson & johnson', 'colgate', 'gillette', 'pizza hut', "domino", 'taco bell', 'krispy', 'dunkin', 'chick-fil-a', 'in-n-out', 'casio', 'canon', 'nikon', 'philips', 'siemens', 'bosch', 'fiat', 'volvo', 'zippo', 'swatch', 'omega', 'tiffany', 'rockefeller', 'standard oil', 'carnegie', 'vanderbilt', 'ford']

LANGW = {
    'es': {' de ', ' la ', ' el ', ' que ', ' cómo ', ' por qué', ' historia', ' empresa', ' y '},
    'pt': {' da ', ' do ', ' que ', ' como ', ' história', ' empresa', ' não ', ' e '},
    'de': {' der ', ' die ', ' das ', ' und ', ' wie ', ' geschichte', ' warum ', ' ist '},
    'fr': {' le ', ' la ', ' les ', ' et ', ' comment ', ' histoire', ' pourquoi ', " l'"},
}


def lang_of(titles):
    sc = collections.Counter()
    for t in titles:
        tt = ' ' + t.lower() + ' '
        if re.search(r'[\u0900-\u097F]', t):
            sc['hi'] += 3
        for l, ws in LANGW.items():
            sc[l] += sum(1 for w in ws if w in tt)
        sc['en'] += sum(1 for w in (' the ', ' of ', ' how ', ' why ', ' and ', ' what ', ' is ') if w in tt)
    if not sc:
        return '?'
    l, v = sc.most_common(1)[0]
    return l if v > 0 else '?'


rows = []
for c in d.get('kanallar', []):
    ups = [u for u in c['yuklemeler'] if u.get('tur') == 'video' and u.get('izlenme') is not None]
    long_ = [u for u in ups if (u.get('sureSn') or 0) >= 480]
    mature = [u for u in long_ if (u.get('yasGun') or 0) >= 2]
    mature.sort(key=lambda u: u['yasGun'])
    rec = mature[:10]
    med = statistics.median([u['izlenme'] for u in rec]) if rec else None
    titles = [u['baslik'] for u in ups[:30]]
    nshare = sum(1 for t in titles if NICHE.search(t)) / max(1, len(titles))
    fmt = collections.Counter()
    for t in titles:
        for name, rx in FORMATS:
            if rx.search(t):
                fmt[name] += 1
                break
    age = (now - c['kurulus']) / 86400000 if c.get('kurulus') else None
    up30 = sum(1 for u in ups if (u.get('yasGun') or 999) <= 30)
    best = max(long_, key=lambda u: u['izlenme']) if long_ else None
    dur = statistics.median([u['sureSn'] / 60 for u in long_]) if long_ else None
    rows.append(dict(id=c['id'], ad=c['ad'], abone=c.get('abone'), ulke=c.get('ulke'), yas=age, med=med,
                     n_long=len(long_), up30=up30, nshare=nshare, fmt=fmt.most_common(2), dil=lang_of(titles),
                     best=best, dur=dur, titles=titles))

niche_rows = [r for r in rows if r['nshare'] >= 0.4 and r['dil'] != 'hi']
mode = sys.argv[1] if len(sys.argv) > 1 else 'ozet'


def k(n):
    if n is None:
        return '–'
    return f"{n/1e6:.1f} M".replace('.', ',') if n >= 1e6 else f"{round(n/1000)} B"


if mode == 'ozet':
    print('video', len(d.get('videolar', [])), 'kanal açıldı', len(rows), 'niş kanal (≥%40, Hint hariç)', len(niche_rows), 'hata', len(d.get('hatalar', [])))
    print('Hint ağırlıklı niş kanal:', sum(1 for r in rows if r['nshare'] >= 0.4 and r['dil'] == 'hi'))
    young = [r for r in niche_rows if r['yas'] is not None and r['yas'] <= 180]
    old = [r for r in niche_rows if r['yas'] is not None and r['yas'] > 180]
    for name, grp in (('GENÇ ≤180 g', young), ('ESKİ >180 g', old)):
        meds = [r['med'] for r in grp if r['med'] is not None]
        print(f"\n{name}: {len(grp)} kanal | medyan≥20B {sum(1 for m in meds if m>=20000)} | ≥50B {sum(1 for m in meds if m>=50000)} | <5B {sum(1 for m in meds if m<5000)} | medyanların medyanı {k(statistics.median(meds) if meds else None)}")
    print('\nDİL dağılımı (niş):', collections.Counter(r['dil'] for r in niche_rows))
    for l in ('en', 'es', 'de', 'pt', 'fr'):
        g = [r for r in niche_rows if r['dil'] == l and r['med'] is not None]
        yg = [r for r in g if r['yas'] is not None and r['yas'] <= 180]
        print(f"  {l}: {len(g)} kanal (genç {len(yg)}, genç≥20B {sum(1 for r in yg if r['med']>=20000)})")
    print('\nFORMAT (kanalın baskın kalıbı) → genç kanallarda tutma:')
    fm = collections.defaultdict(list)
    for r in niche_rows:
        f = r['fmt'][0][0] if r['fmt'] else 'diger'
        fm[f].append(r)
    for f, g in sorted(fm.items(), key=lambda x: -len(x[1])):
        yg = [r for r in g if r['yas'] is not None and r['yas'] <= 180 and r['med'] is not None]
        meds = [r['med'] for r in g if r['med'] is not None]
        print(f"  {f:15} {len(g):3} kanal | medyan {k(statistics.median(meds) if meds else None)} | genç {len(yg)} → ≥20B {sum(1 for r in yg if r['med']>=20000)}, ≥50B {sum(1 for r in yg if r['med']>=50000)}")

if mode == 'liste':
    which = sys.argv[2]
    grp = [r for r in niche_rows if r['yas'] is not None and ((r['yas'] <= 180) if which == 'genc' else (r['yas'] > 180))]
    grp.sort(key=lambda r: -(r['med'] or 0))
    for r in grp[: int(sys.argv[3]) if len(sys.argv) > 3 else 40]:
        b = r['best']
        print(f"{r['ad'][:28]:28} | {r['dil']} | {round(r['yas']) if r['yas'] else '?':>5} g | abone {k(r['abone']):>7} | medyan {k(r['med']):>7} | uzun {r['n_long']:2} | 30g {r['up30']:2} | {round(r['dur']) if r['dur'] else '–':>3} dk | {r['fmt'][0][0] if r['fmt'] else '-':14} | en iyi: {(b['baslik'][:55] if b else '')} {k(b['izlenme']) if b else ''}")
        print(f"      https://www.youtube.com/channel/{r['id']}")

if mode == 'markalar':
    vids = [v['card'] for v in d.get('videolar', []) if NICHE.search(v['card']['title'])]
    bc = collections.defaultdict(list)
    for v in vids:
        t = v['title'].lower()
        for b in BRANDS:
            if b in t:
                bc[b.strip()].append(v)
                break
    print('Marka | video sayısı | toplam izlenme | en iyi | son 1 yılda video')
    for b, vs in sorted(bc.items(), key=lambda x: -len(x[1])):
        tot = sum(v.get('viewsApprox') or 0 for v in vs)
        best = max(vs, key=lambda v: v.get('viewsApprox') or 0)
        y1 = sum(1 for v in vs if (v.get('publishedAgeDays') or 9999) <= 365)
        print(f"{b:16} {len(vs):3} | {k(tot):>8} | {k(best.get('viewsApprox')):>7} {best['title'][:50]} | {y1}")
