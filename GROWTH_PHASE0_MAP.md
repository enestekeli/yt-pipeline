# Growth Engine Faz 0 - Mevcut Sistem Haritasi

Bu dokuman, repo'nun bugunku uretim hattini ve Growth Engine icin baglanti noktalarini
haritalar. Faz 0'in amaci kod davranisini degistirmek degil; sonraki fazlarda analytics,
retention mapping ve experiment lifecycle eklenirken hangi sozlesmelere dokunulacagini
netlestirmektir.

## 1. Mevcut Uretim Hatti

Kanal workflow'u `kanallar/dr-ernest-clyde/workflow.json` icinde generic adim kimlikleriyle
tanimli:

```text
topic
research
narrative
script
quality
package
visual
media
audio
description
render
```

Runtime tarafinda eski durum adlari hala kullaniliyor. Bu iki dunya arasindaki tek ceviri
katmani `yt-extension/steps/legacy-state.js`:

```text
KONU_BULMA           -> topic.uret
ARASTIRMA_YAPILIYOR -> research.uret
ANLATI_HAZIRLANIYOR -> narrative.uret
SENARYO_YAZILIYOR   -> script.uret
GEMINI_KONTROL      -> quality.uret
BASLIK_VE_PAKET     -> package.uret
GORSEL_PROMPT       -> visual.uret
MEDYA_PLAN          -> media.planla
FLOW_URETIM         -> media.uret
SESLENDIRME         -> audio.uret
ACIKLAMA_YAZILIYOR  -> description.uret
FFMPEG_MONTAJ       -> render.uret
```

Growth tarafinda yeni adim veya durum eklenirse once su ayrim korunmali:

- `steps/registry.js`: generic adim katalogu.
- `steps/legacy-state.js`: eski runtime durum eslemesi.
- `lib/workflow.js`: kanal workflow tanimi ve dogrulama.
- `lib/workflow-engine.js`: siradaki durumu workflow'a gore hesaplayan gecis katmani.

## 2. Job Modeli ve Kalici Alanlar

Isler `chrome.storage.local` icindeki `jobs` dizisinde tutuluyor. Yeni is `state.jobEkle()`
ile olusurken su buyuk gruplari aliyor:

```text
id
channelId / channelRevision / channelConfigHash / channelSnapshot
konu
durum
senaryo
gemini_notu
gorsel_promptlar
video_urller
final_video
medya_stratejisi
medya_plan
artifacts
olusturuldu / guncellendi
```

Growth icin dogal anahtarlar:

- `job.id`: pipeline ici is kimligi.
- `job.channelId`: kanal bazli ogrenme icin zorunlu.
- `job.channelSnapshot`: isin basladigi andaki kanal policy/prompt/workflow snapshot'i.
- `job.baslik_paketleri`: A/B/C package girdisi.
- `job.baslik`: su an fiili secilen ilk paket basligi.
- `job.final_video`: render sonucu.
- `job.scene_plan`, `job.altyazi_srt`, `job.kelime_zamanlari`: retention mapping icin zamanlama girdileri.
- `job.gorsel_promptlar`, `job.gorsel_capalar`, `job.medya_plan`: sahne ve creative feature girdileri.
- `job.research`, `job.narrative`, `job.evidencePack`: konu, vaat, mekanizma ve kanit baglami.

## 3. Artifact Sistemi

`yt-extension/lib/artifact.js` uretim ciktilarinin revizyonunu ve stale durumunu tutuyor.
Mevcut artifact adlari:

```text
evidence
research
narrative
senaryo
gemini
baslik
gorselPromptlar
images
ses
altyazi
aciklama
mp4
```

Bu sistem Growth icin onemli cunku analytics kaydi, hangi creative girdiden sonra olcumu
aldigini bilmek zorunda. Ilk Growth artifact'i icin aday adlar:

```text
publish
analytics
retention
learning
```

Ancak bunlar production render girdilerini stale yapmamali. Growth ciktilari render
sonrasi okuma/ogrenme katmani olmali; `mp4` uretimini geriye dogru bozacak bir DAG kenari
eklenmemeli.

## 4. Kanal Profili ve Is Arsivi

Kanal ayarlari diskte yasiyor:

```text
kanallar/<kanal>/ayarlar.json
kanallar/<kanal>/workflow.json
kanallar/<kanal>/promptlar/
kanallar/<kanal>/policies/
kanallar/<kanal>/evidence/
```

Extension tarafinda `kanal-istemci.js`, helper uzerinden bu profili okuyor ve `state.ayarlar()`
icin cache'e yaziyor. Is ciktilari da yine `kanal-istemci.arsivle()` ile kanal klasorune
dokuluyor.

Mevcut arsiv dosyalari:

```text
01-konu.txt
02a-evidence-pack.json
02b-research.json
02c-narrative.json
02-senaryo.txt
03-baslik-onerileri.json
03-secilen-basliklar.json
04-gorsel-promptlar.txt
05-aciklama.txt
06-final-video.txt
meta.json
```

Growth icin en temiz ilk ek:

```text
07-growth-record.json
08-analytics-48h.json
09-analytics-7d.json
10-analytics-28d.json
11-retention-map.json
12-learning-summary.json
```

Bu dosyalar is arsivinin yaninda tutulursa, ayni video icin uretim kararlari ve performans
sonuclari tek klasorde bulusur.

## 5. YouTube Katmani

Mevcut `yt-extension/adapters/youtube.js` yalnizca kanal videosu basliklarini ve video ID'lerini
topluyor:

```text
{ id: string | null, title: string }
```

Amaci duplicate topic uretimini engellemek. Analytics, retention veya publish lifecycle yok.
Fakat `id` alaninin varligi Growth icin kritik hazirlik sayilir: yayinlanmis video metrikleri
bu ID uzerinden eslestirilebilir.

Faz 1 icin beklenen yeni adapter:

```text
yt-extension/adapters/youtube-analytics.js
```

Ilk sorumluluklari:

- video ID ile temel metrikleri cekmek.
- 48h / 7d / 28d olcum snapshot'i uretmek.
- retention curve'u normalize edilmis zaman oranlariyla almak.
- traffic source ve subscribed status gibi segmentleri opsiyonel desteklemek.

## 6. A/B/C Package Durumu

`package-step.js`, operatorun sectigi uc basligi su yapida sakliyor:

```text
job.baslik_paketleri = [
  {
    baslik,
    baslikEn,
    kapakYazisi,
    kapakYazisiEn,
    kapakYazisi2,
    kapakYazisi2En
  }
]
```

Sonra fiili yayin basligi olarak ilk paket seciliyor:

```text
job.baslik = job.baslik_paketleri[0].baslik
```

Bu, experiment engine icin yari hazir durum:

- Varyantlar uretiliyor.
- Varyantlar arsivleniyor.
- Kazanan/sonuc lifecycle'i yok.
- YouTube A/B sonucu sisteme geri donmuyor.

Faz 1-2 icin onerilen minimum veri:

```text
experiment_id
video_id
variants
selected_initial_variant
youtube_test_id
status
winner
metric_basis
started_at
ended_at
```

## 7. Retention Mapping Icin Hazir Girdiler

Repo retention mapping'e beklenenden daha hazir:

- `job.altyazi_srt`: zaman damgali konusma.
- `job.kelime_zamanlari`: active word modu icin mikro timing.
- `job.scene_plan`: gorsel promptlarin zaman araliklariyla eslesmesi.
- `job.gorsel_promptlar`: sahne icerigi.
- `job.gorsel_capalar`: script icinde sahne anchor'lari.
- `job.medya_plan`: medya uretim planlamasi.
- `job.narrative.beats`: vaat, mekanizma, beat ve payoff yapisi.

Ilk Retention Mapper su iliskiyi kurmali:

```text
retention point -> timestamp -> SRT cue -> scene -> narrative beat -> creative role
```

Ilk surumde creative role basit kurallarla cikarilabilir:

```text
hook
intro
mechanism
case
cta
re-hook
reveal
protocol
close
```

## 8. Dashboard Durumu

Mevcut dashboard production kontrol masasi:

- is kuyrugu
- pipeline progress
- topic secimi
- kalite onayi
- baslik A/B/C secimi
- storyboard
- altyazi/render ayarlari
- akis kaydi
- ayarlar/prompt merkezi

Growth Lab icin dogal yer yeni bir topbar sekmesi:

```text
Kontrol | Ayarlar | Promptlar | Growth
```

Ilk Growth ekraninin minimum kapsami:

- video listesi
- 48h / 7d / 28d metrik kolonlari
- CTR/retention matrisi
- retention dip/spike listesi
- package winner bilgisi

## 9. Faz 0 Sonucu: Baglanti Noktalari

En dusuk riskli entegrasyon sirasi:

1. `kanal-istemci.arsivle()` benzeri bir Growth arsiv yazicisi ekle.
2. `TAMAM` olan ve `final_video` tasiyan islerden `growth record` olustur.
3. `job` modeline dogrudan cok fazla alan eklemek yerine, ilk etapta kanal is arsivinde
   `07-growth-record.json` tut.
4. YouTube publish/video ID eslesmesi netlesmeden analytics cekmeye baslama.
5. Analytics snapshot'lari production workflow'un parcasina koyma; render sonrasi ayri
   manuel/scheduled is olarak calistir.
6. Growth artifact'larini `mp4` upstream'ine baglama; production ciktilarini stale yapmasin.
7. Dashboard'a en son gir; once veri dosyalari ve CLI/manual rapor dogrulansin.

## 10. Faz 1 Icin Net Teknik Hedef

Faz 1'in tek hedefi:

```text
Her tamamlanan is icin, kanal arsivinde video_id bekleyen bir growth record olustur.
```

Ornek ilk schema:

```json
{
  "schemaVersion": 1,
  "jobId": "job_...",
  "channelId": "dr-ernest-clyde",
  "createdAt": "2026-09-12T00:00:00.000Z",
  "pipeline": {
    "workflowId": "dr-ernest-content-intelligence",
    "finalState": "TAMAM",
    "renderEngine": "ffmpeg"
  },
  "video": {
    "youtubeVideoId": null,
    "finalVideo": "ffmpeg. Cikti: ...",
    "publishedAt": null
  },
  "creative": {
    "topic": null,
    "title": null,
    "packages": [],
    "hookType": null,
    "thumbnailMode": null,
    "ctaTimestamps": [],
    "sceneCount": 0,
    "mainRevealTimestamp": null
  },
  "analytics": {
    "48h": null,
    "7d": null,
    "28d": null
  },
  "retention": {
    "curve": null,
    "mappedMoments": []
  },
  "learning": null
}
```

Bu schema bilincli olarak bos alanlara izin verir. Once uretim kararlarini kaybetmemek,
sonra publish/analytics entegrasyonunu eklemek daha guvenli.
