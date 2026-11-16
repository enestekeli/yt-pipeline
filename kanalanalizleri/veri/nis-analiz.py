"""Niş tarama analizi (genel) — nis-tara.ts çıktısını okur.

Kullanım:
  python -I nis-analiz.py <config.json> <veri.json> ozet
  python -I nis-analiz.py <config.json> <veri.json> liste genc|eski [N]
  python -I nis-analiz.py <config.json> <veri.json> buyukler [N]

Config'te (isteğe bağlı) ek alanlar:
  "kaliplar": [["ad", "regex"], ...]   — başlık kalıpları (ilk eşleşen sayılır)
  "haberDeseni": "regex"               — güncel haber bağımlılığı ölçümü
Tanımlar: niş kanalı = son 30 başlığın ≥ %40'ı niş deseninde; medyan = son 10
olgun (≥2 gün) uzun (≥8 dk) video; genç = ≤180 gün.
"""
import collections
import datetime
import json
import re
import statistics
import sys

sys.stdout.reconfigure(encoding='utf-8')  # -I ortam değişkenlerini yok sayar
cfg = json.load(open(sys.argv[1], encoding='utf-8'))
d = json.load(open(sys.argv[2], encoding='utf-8'))
mode = sys.argv[3] if len(sys.argv) > 3 else 'ozet'
now = datetime.datetime.now().timestamp() * 1000
NICHE = re.compile(cfg['nisDeseni'], re.I)
FORMATS = [(n, re.compile(rx, re.I)) for n, rx in cfg.get('kaliplar', [])]
NEWS = re.compile(cfg['haberDeseni'], re.I) if cfg.get('haberDeseni') else None
LANGW = {
    'es': (' de ', ' la ', ' el ', ' que ', ' cómo ', ' por qué', ' y ', ' los '),
    'pt': (' da ', ' do ', ' que ', ' como ', ' não ', ' e ', ' os '),
    'de': (' der ', ' die ', ' das ', ' und ', ' wie ', ' warum ', ' ist '),
    'fr': (' le ', ' la ', ' les ', ' et ', ' comment ', ' pourquoi ', " l'"),
    'it': (' il ', ' della ', ' che ', ' come ', ' perché ', ' è '),
    'en': (' the ', ' of ', ' how ', ' why ', ' and ', ' what ', ' is '),
}


def lang_of(titles):
    sc = collections.Counter()
    for t in titles:
        tt = ' ' + t.lower() + ' '
        if re.search(r'[ऀ-ॿ]', t):
            sc['hi'] += 3
        for l, ws in LANGW.items():
            sc[l] += sum(1 for w in ws if w in tt)
    return sc.most_common(1)[0][0] if sc else '?'


def k(n):
    if n is None:
        return '–'
    return f"{n/1e6:.1f} M".replace('.', ',') if n >= 1e6 else f"{round(n/1000)} B"


rows = []
for c in d.get('kanallar', []):
    ups = [u for u in c['yuklemeler'] if u.get('tur') == 'video' and u.get('izlenme') is not None]
    long_ = [u for u in ups if (u.get('sureSn') or 0) >= 480]
    mature = sorted([u for u in long_ if (u.get('yasGun') or 0) >= 2], key=lambda u: u['yasGun'])
    rec = mature[:10]
    med = statistics.median([u['izlenme'] for u in rec]) if rec else None
    titles = [u['baslik'] for u in ups[:30]]
    nshare = sum(1 for t in titles if NICHE.search(t)) / max(1, len(titles))
    news = (sum(1 for t in titles if NEWS.search(t)) / max(1, len(titles))) if NEWS else None
    fmt = collections.Counter()
    for t in titles:
        for name, rx in FORMATS:
            if rx.search(t):
                fmt[name] += 1
                break
    age = (now - c['kurulus']) / 86400000 if c.get('kurulus') else None
    best = max(long_, key=lambda u: u['izlenme']) if long_ else None
    dur = statistics.median([u['sureSn'] / 60 for u in long_]) if long_ else None
    rows.append(dict(id=c['id'], ad=c['ad'], abone=c.get('abone'), yas=age, med=med, n_long=len(long_),
                     up30=sum(1 for u in ups if (u.get('yasGun') or 999) <= 30), nshare=nshare, news=news,
                     fmt=fmt.most_common(1)[0][0] if fmt else 'diger', dil=lang_of(titles), best=best, dur=dur))

niche = [r for r in rows if r['nshare'] >= 0.4 and r['dil'] != 'hi']
young = [r for r in niche if r['yas'] is not None and r['yas'] <= 180]
old = [r for r in niche if r['yas'] is not None and r['yas'] > 180]


def stat(grp):
    meds = [r['med'] for r in grp if r['med'] is not None]
    return (f"{len(grp)} kanal | ≥20B {sum(1 for m in meds if m >= 20000)} | ≥50B {sum(1 for m in meds if m >= 50000)}"
            f" | <5B {sum(1 for m in meds if m < 5000)} | medyanların medyanı {k(statistics.median(meds) if meds else None)}")


if mode == 'ozet':
    print('video', len(d.get('videolar', [])), '| kanal açıldı', len(rows), '| niş kanal', len(niche),
          '| Hint ağırlıklı', sum(1 for r in rows if r['nshare'] >= 0.4 and r['dil'] == 'hi'), '| hata', len(d.get('hatalar', [])))
    print('GENÇ ≤180 g:', stat(young))
    print('ESKİ >180 g:', stat(old))
    print('DİL:', dict(collections.Counter(r['dil'] for r in niche)))
    for l in sorted({r['dil'] for r in niche}):
        g = [r for r in young if r['dil'] == l]
        print(f"  {l}: genç {len(g)} → ≥20B {sum(1 for r in g if (r['med'] or 0) >= 20000)}")
    print('KALIP → genç kanal tutma:')
    fm = collections.defaultdict(list)
    for r in niche:
        fm[r['fmt']].append(r)
    for f, g in sorted(fm.items(), key=lambda x: -len(x[1])):
        yg = [r for r in g if r['yas'] is not None and r['yas'] <= 180]
        print(f"  {f:14} {len(g):3} kanal | genç {len(yg)} → ≥20B {sum(1 for r in yg if (r['med'] or 0) >= 20000)}, ≥50B {sum(1 for r in yg if (r['med'] or 0) >= 50000)}")
    if NEWS:
        print('HABER BAĞIMLILIĞI (başlıkların güncel olay payı):')
        for name, lo, hi in (('düşük <%20', 0, 0.2), ('orta %20–50', 0.2, 0.5), ('yüksek ≥%50', 0.5, 1.01)):
            g = [r for r in niche if lo <= (r['news'] or 0) < hi]
            yg = [r for r in g if r['yas'] is not None and r['yas'] <= 180]
            print(f"  {name:12} {stat(g)} | genç {len(yg)} → ≥20B {sum(1 for r in yg if (r['med'] or 0) >= 20000)}")

if mode in ('liste', 'buyukler'):
    if mode == 'liste':
        grp = young if sys.argv[4] == 'genc' else old
        n = int(sys.argv[5]) if len(sys.argv) > 5 else 30
    else:
        grp = niche
        n = int(sys.argv[4]) if len(sys.argv) > 4 else 25
    for r in sorted(grp, key=lambda r: -(r['med'] or 0))[:n]:
        b = r['best']
        news = '' if r['news'] is None else f"haber %{round(100*r['news'])} | "
        print(f"{r['ad'][:26]:26} | {r['dil']} | {round(r['yas']) if r['yas'] else '?':>5} g | abone {k(r['abone']):>7} | medyan {k(r['med']):>7} | 30g {r['up30']:2} | {round(r['dur']) if r['dur'] else '–':>3} dk | {r['fmt']:12} | {news}en iyi: {(b['baslik'][:50] if b else '')} {k(b['izlenme']) if b else ''}")
        print(f"      https://www.youtube.com/channel/{r['id']}")
