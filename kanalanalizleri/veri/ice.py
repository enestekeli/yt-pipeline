import json,urllib.request,urllib.parse,re,csv,sys,time
from concurrent.futures import ThreadPoolExecutor
OUT=sys.argv[1]
ctx={"client":{"clientName":"WEB","clientVersion":"2.20251101.00.00","hl":"en","gl":"US"}}
def it(ep,body,tries=3):
    for t in range(tries):
        try:
            r=urllib.request.Request(f"https://www.youtube.com/youtubei/v1/{ep}?prettyPrint=false",data=json.dumps({"context":ctx,**body}).encode(),headers={"content-type":"application/json","user-agent":"Mozilla/5.0"})
            return json.load(urllib.request.urlopen(r,timeout=30))
        except Exception as e:
            time.sleep(2)
    return {}
def walk(o,k,out):
    if isinstance(o,dict):
        if k in o: out.append(o[k])
        for v in o.values(): walk(v,k,out)
    elif isinstance(o,list):
        for v in o: walk(v,k,out)
    return out
def num(s):
    s=(s or "").replace(",","")
    m=re.search(r"(\d+)",s); return int(m.group(1)) if m else 0
def secs(s):
    p=[int(x) for x in (s or "0").split(":") if x.isdigit()]
    t=0
    for x in p: t=t*60+x
    return t
def age_months(s):
    s=(s or "").lower()
    m=re.search(r"(\d+)\s+(hour|day|week|month|year)",s)
    if not m: return None
    n=int(m.group(1)); u=m.group(2)
    return {"hour":0,"day":n/30,"week":n/4.3,"month":n,"year":n*12}[u]
def vids(d):
    out=[]
    for v in walk(d,"videoRenderer",[]):
        out.append(dict(id=v["videoId"],title="".join(r["text"] for r in v["title"]["runs"]),views=num(v.get("viewCountText",{}).get("simpleText")),
            age=v.get("publishedTimeText",{}).get("simpleText",""),dur=secs(v.get("lengthText",{}).get("simpleText")),ch=v.get("ownerText",{}).get("runs",[{}])[0].get("text",""),
            chid=v.get("ownerText",{}).get("runs",[{}])[0].get("navigationEndpoint",{}).get("browseEndpoint",{}).get("browseId","")))
    return out
def search(q,pages):
    d=it("search",{"query":q}); res=vids(d)
    for p in range(pages-1):
        c=walk(d,"continuationCommand",[])
        if not c: break
        d=it("search",{"continuation":c[-1]["token"]}); res+=vids(d)
    return res
T=[("ocean","ocean|sea\b|aquatic|marine"),("deep sea","deep sea|deep ocean|abyss"),("Mariana Trench","mariana|trench"),("shipwrecks","shipwreck|wreck|ship"),("Titanic","titanic"),("ghost ships","ghost ship"),
("space","space"),("universe","universe|cosmos|cosmic"),("solar system","solar system|planet"),("black holes","black hole"),("Mars","\bmars\b"),("moon","\bmoon"),
("weird animals","animal"),("deep sea creatures","creature"),("extinct animals","extinct"),("dinosaurs","dinosaur|prehistoric"),("insects","insect|\bbug"),("sharks","shark"),("birds","bird"),("plants","plant|tree"),("fungi","fung|mushroom"),
("Antarctica","antarctic"),("Amazon rainforest","amazon|rainforest|jungle"),("desert","desert|sahara"),("caves","cave"),("volcanoes","volcan"),("islands","island"),("North Sentinel Island","sentinel"),("Mount Everest","everest"),("Siberia","siberia"),("Arctic","arctic|greenland|north pole"),
("Earth","earth"),("natural phenomena","phenomen|natur"),("weather","weather|storm|tornado|hurricane"),("mountains","mountain"),("forests","forest"),("rivers and lakes","river|lake"),("Australia","australia"),("Africa","africa"),("Japan","japan"),
("lost cities","lost cit|city|cities"),("ancient civilizations","ancient|civiliz"),("ancient Egypt","egypt|pharaoh|pyramid"),("ancient Rome","rome|roman"),("Maya Aztec Inca","maya|aztec|inca|mesoameric"),("ancient technology","ancient tech|technolog"),("Atlantis","atlantis"),("Stonehenge","stonehenge|megalith"),("Easter Island","easter island"),("Pompeii","pompeii"),
("Vikings","viking"),("medieval","medieval|middle ages"),("archaeology","archaeolog|artifact|artefact|discover"),("lost treasures","treasure"),("history mysteries","histor"),("World War 2","ww2|wwii|world war"),("Cold War","cold war"),("inventions","invent"),("lost explorers","expedition|explor"),
("abandoned places","abandon"),("ghost towns","ghost town"),("weird places on Earth","place|location"),("Bermuda Triangle","bermuda"),("Chernobyl","chernobyl"),("national parks","national park"),
("human body","body|human"),("brain","brain|mind"),("sleep and dreams","sleep|dream"),("phobias","phobia"),("sounds","sound|noise"),("languages","language"),("food","food"),("geography","geograph|countr|map\b|border"),
]
def topic(t):
    name,kw=t
    rs=search(f"{name} iceberg",3)+search(f"{name} iceberg explained",2)
    seen=set(); ice=[]
    for v in rs:
        if v["id"] in seen: continue
        seen.add(v["id"])
        tl=v["title"].lower()
        if ("iceberg" in tl or "eisberg" in tl) and re.search(kw,tl) and v["dur"]>=300: ice.append(v)
    dem=[v for v in search(f"{name} mysteries",1) if v["dur"]>=480]
    return name,ice,dem
with ThreadPoolExecutor(6) as ex: R=list(ex.map(topic,T))
json.dump(R,open(OUT,"w",encoding="utf-8"),ensure_ascii=False)
print("ok",len(R),sum(len(r[1]) for r in R))
