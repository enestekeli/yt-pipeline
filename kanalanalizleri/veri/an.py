import json,re,csv,sys
R=json.load(open("raw.json",encoding="utf-8")); O=json.load(open("oe.json",encoding="utf-8"))
NON=re.compile(r"[áéíóúñãõçßäöüàèêâ¿¡]|\b(el|los|las|del|que|una|uno|mas|más|da|do|dos|das|der|die|und|des|les|du|ou|com|sobre|misterios|oscuro)\b",re.I)
def age_m(s):
    m=re.search(r"(\d+)\s+(hour|day|week|month|year)",(s or "").lower())
    if not m: return None
    n=int(m.group(1)); return {"hour":0,"day":n/30,"week":n/4.3,"month":n,"year":n*12}[m.group(2)]
rows=[];allv=[]
for name,ice,dem in R:
    en=[];non=0
    for v in ice:
        ot=(O.get(v["id"]) or [None])[0] or v["title"]
        v["orig"]=ot; v["am"]=age_m(v["age"])
        if NON.search(ot): non+=1; v["lang"]="xx"
        else: en.append(v); v["lang"]="en"
        allv.append((name,v))
    en.sort(key=lambda v:-v["views"])
    rec=[v for v in en if v["am"] is not None and v["am"]<12]
    b=en[0] if en else None; br=max(rec,key=lambda v:v["views"]) if rec else None
    dmax=max([v["views"] for v in dem] or [0])
    n100=sum(v["views"]>=100000 for v in en); n500=sum(v["views"]>=500000 for v in en)
    r100=sum(v["views"]>=100000 for v in rec)
    if n500>=2 or n100>=4: cls="DOLU"
    elif b and b["views"]>=100000: cls="KANITLI-AZ"
    elif dmax>=1000000: cls="BOS-TALEPLI"
    else: cls="BOS-BELIRSIZ"
    rows.append(dict(konu=name,sinif=cls,en_video=len(en),en_12ay=len(rec),en_100B=n100,en_500B=n500,en_12ay_100B=r100,yabanci=non,
      en_iyi=b["views"] if b else 0,en_iyi_baslik=b["orig"] if b else "",en_iyi_kanal=b["ch"] if b else "",en_iyi_yas=b["age"] if b else "",en_iyi_dk=round(b["dur"]/60) if b else 0,
      son12_en_iyi=br["views"] if br else 0,son12_baslik=br["orig"] if br else "",son12_kanal=br["ch"] if br else "",talep_max=dmax,
      talep_baslik=(max(dem,key=lambda v:v["views"])["title"] if dem else "")))
order={"DOLU":0,"KANITLI-AZ":1,"BOS-TALEPLI":2,"BOS-BELIRSIZ":3}
rows.sort(key=lambda r:(order[r["sinif"]],-r["en_iyi"],-r["talep_max"]))
w=csv.DictWriter(open("konu.csv","w",encoding="utf-8-sig",newline=""),fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
json.dump([dict(konu=n,**v) for n,v in allv],open("videolar.json","w",encoding="utf-8"),ensure_ascii=False)
from collections import Counter
print(Counter(r["sinif"] for r in rows))
for r in rows: print(f'{r["sinif"][:6]}|{r["konu"]}|n{r["en_video"]} 12a{r["en_12ay"]} 100B{r["en_100B"]} 500B{r["en_500B"]} r100{r["en_12ay_100B"]} xx{r["yabanci"]}|best {r["en_iyi"]//1000}K {r["en_iyi_kanal"]} {r["en_iyi_yas"]} {r["en_iyi_dk"]}dk|rec {r["son12_en_iyi"]//1000}K {r["son12_kanal"]}|dem {r["talep_max"]//1000}K')
