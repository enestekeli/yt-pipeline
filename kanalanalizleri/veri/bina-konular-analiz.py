"""Bina sırları — konu başına talep / çakışma (bina-konular-2026-11-10.json)."""
import json, re, sys
sys.stdout.reconfigure(encoding='utf-8')
B = r'C:\Users\Tekeli\Desktop\Youtube Pipeline\kanalanalizleri\veri'
topics = json.load(open(B + r'\bina-konular.json', encoding='utf-8'))
d = json.load(open(B + r'\bina-konular-2026-11-10.json', encoding='utf-8'))
EXPL = re.compile(r'\bwhy\b|\bhow\b|history|explain|reason|disappear|truth|secret|story|purpose', re.I)
BIG = {'Stewart Hicks', 'Daniel Titchener', 'Nick Lewis', 'Reynard Lowell', 'Half as Interesting',
       'Wendover Productions', 'Tom Scott', 'Vox', 'Insider', 'Business Insider', 'Technology Connections',
       'Not Just Bikes', 'This Old House', 'Architectural Digest', 'Ask This Old House'}


def k(n):
    return '–' if not n else (f"{n/1e6:.1f} M".replace('.', ',') if n >= 1e6 else f"{round(n/1000)} B")


rows = []
for t in topics:
    rx = re.compile(t['rx'], re.I)
    vids = [v['card'] for v in d['videolar'] if any(q.startswith(t['q'] + ' [') for q in v['queries'])]
    rel = [c for c in vids if rx.search(c['title'])]
    expl = [c for c in rel if EXPL.search(c['title']) and (c.get('durationSec') or 0) >= 240]
    best = max(rel, key=lambda c: c.get('viewsApprox') or 0, default=None)
    rec = [c for c in expl if (c.get('publishedAgeDays') or 9999) <= 365]
    rec_best = max(rec, key=lambda c: c.get('viewsApprox') or 0, default=None)
    big = sorted({c['channelName'] for c in expl if c['channelName'] in BIG})
    demand = (best or {}).get('viewsApprox') or 0
    if rec_best and (rec_best.get('viewsApprox') or 0) >= 500_000 or len(rec) >= 4:
        karar = 'ÇIKAR'
    elif demand >= 200_000 and len(rec) <= 1:
        karar = 'YAP'
    else:
        karar = 'DENE'
    rows.append((t, demand, best, len(expl), rec, rec_best, big, karar))

order = {'YAP': 0, 'DENE': 1, 'ÇIKAR': 2}
for t, demand, best, ne, rec, rb, big, karar in sorted(rows, key=lambda r: (order[r[7]], -r[1])):
    print(f"{karar:5} | {t['n']:2}. {t['konu'][:62]:62} | talep {k(demand):>7} | açıklama videosu {ne:2} | son 1 yıl {len(rec)} (en iyi {k((rb or {}).get('viewsApprox'))}) | büyük: {', '.join(big) or '-'}")
    if best:
        print(f"        en iyi: {best['title'][:70]} · {best['channelName']} · {round(best.get('publishedAgeDays') or 0)} g")
print()
from collections import Counter
print(Counter(r[7] for r in rows))
