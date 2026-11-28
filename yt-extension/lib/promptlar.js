// Merkezi prompt şablonları. Tüm adımların promptları burada; {yerTutucu}'lar çalışma anında
// doldurulur. Kullanıcı bunları tarayıcı editöründen (promptlar.html) override edebilir;
// override'lar ayarlar.promptlar altında saklanır. Boşsa aşağıdaki VARSAYILAN kullanılır.

import { otoriteBloku, kurallariHazirla } from "./baslik-kontrol.js";
import { gecmisBloku as kapakGecmisBloku } from "./kapak-kalip.js";
import * as state from "./state.js";
import * as format from "./format.js";

// Her şablon: { ad, aciklama, yerTutucular:[...], metin }. Sıra editör sayfasındaki sıradır.
export const VARSAYILAN = {
  konu: {
    ad: "Konu bulma (15 fikir · 3 kategori)",
    sira: "1",
    nezaman: "En başta çalışır. Konu kutusu boşsa seçili sağlayıcı kanal bağlamını analiz edip 15 fikir üretir (5 benzer + 5 farklı + 5 viral) → operatör birini seçer.",
    aciklama: "Kanal bağlamını analiz edip 15 video fikri önerir: 5 kanala benzer, 5 sınırın biraz dışında, 5 viral/FOMO. Uzun/stable kanal bağlamı Claude Project dosyalarından gelir; runtime prompt yalnız kısa görev kapsülü, hard/soft avoid ve çıktı sözleşmesini taşır.",
    yerTutucular: ["{topicCapsule}", "{hardAvoid}", "{softAvoid}", "{dil}"],
    metin:
`You are generating topic ideas for the channel represented by the Project/context files already available to you.

Do not restate long channel policies.
Use the Project/context silently as stable background information.

RUNTIME CAPSULE:
{topicCapsule}

HARD AVOID:
{hardAvoid}

SOFT AVOID:
{softAvoid}

TASK:

Generate exactly 15 video ideas.

Split them into exactly 3 categories:

* BENZER — hedef 5
* FARKLI — hedef 5
* VIRAL — hedef 5

Total must be exactly 15. The 5/5/5 split is a TARGET, not a quota: if one category
has no strong idea left, move that slot to a category that does. Never pad a category
with a weak idea to hit 5. Minimum 2 per category so all three angles stay represented.

All 3 categories must serve the SAME core audience.

The category changes the ANGLE, not the audience.

==================================================
CATEGORY 1 — BENZER — TARGET 5 (min 2)
===============================

Ideas that fit the channel's established subject area, tone, audience and content expectations very closely.

These should feel like natural extensions of what the audience already expects from the channel.

BENZER does NOT mean copying an existing video.

The idea must still have a distinct:

* question
* angle
* explanatory engine
* viewer problem
* or payoff

==================================================
CATEGORY 2 — FARKLI — TARGET 5 (min 2)
===============================

Ideas for the SAME audience, but approached through a genuinely different entry point.

The difference may come from:

* a different situation
* a different behavior
* a different viewer problem
* a different object
* a different subtopic
* a different perspective
* a different format
* a different explanatory mechanism

Do not move into a neighboring niche merely to appear original.

FARKLI changes the angle, not the audience.

==================================================
CATEGORY 3 — VIRAL — TARGET 5 (min 2)
==============================

High-curiosity ideas that this channel's existing audience would feel strongly compelled to understand.

Useful curiosity structures may include:

* contradiction
* mistaken assumption
* overlooked everyday behavior
* unexpected relationship
* hidden cause
* surprising consequence
* timing
* comparison
* counterintuitive mechanism
* unresolved question

Use curiosity and FOMO only when the eventual video can genuinely satisfy the promise.

Do NOT use:

* fake urgency
* unsupported fear
* fabricated authority
* misleading certainty
* empty clickbait

==================================================
AUDIENCE TRANSFER
=================

Every idea must have a concrete reason why THIS channel's audience would watch it.

If a relevant published channel video exists:
identify the closest published video or proven content pattern.

If the channel is new:
write "KANAL YENİ" and base the audience-fit judgment on the Project/reference context.

Reference material is NOT the same thing as published channel history.

Never present a reference video as if the channel published it.

If there is no meaningful prior item:
use "YOK".

Do not invent:

* channel history
* performance data
* published videos
* audience metrics
* successful patterns that are not actually present in the supplied context

==================================================
HARD AVOID RULE
===============

Items in HARD AVOID are already published, selected, produced or otherwise committed.

Do not:

* repeat them directly
* rewrite the same idea with a different title
* move the same core idea to a slightly different symptom, object or example
* reuse the same HERO_MECHANISM + PAYOFF combination

HARD AVOID is a true exclusion boundary.

==================================================
SOFT AVOID RULE
===============

Items in SOFT AVOID were previously proposed but were not necessarily selected or produced.

Do not repeat them verbatim.

However, do NOT permanently ban the whole subject area.

A topic from the same general area may still be valid if it has a genuinely different:

* HERO_MECHANISM
* WRONG_TARGET
* and PAYOFF

SOFT AVOID should prevent lazy repetition, not block good unexplored territory.

==================================================
MECHANISM NOVELTY — VERY IMPORTANT
==================================

A new title is NOT automatically a new idea.

Before accepting every idea, identify its HERO_MECHANISM.

HERO_MECHANISM means the ONE central explanatory engine of the video.

Depending on the channel, this may be:

* a mechanism
* principle
* process
* relationship
* conflict
* pattern
* system
* cause-and-effect chain
* decision rule
* or other single core insight

Do not force scientific language onto channels where it does not belong.

The core rule is:

DIFFERENT TITLE

* SAME HERO_MECHANISM
* SAME PAYOFF
  = NOT NOVEL

A different:

* title
* example
* symptom
* setting
* object
* thumbnail
* time of day

does NOT make the idea new if the central explanatory engine and viewer payoff are still essentially the same.

Reject those ideas and replace them.

If tracker/runtime context marks a topic, mechanism, angle or cluster as:

* high reuse
* cooldown
* saturated
* recently used
* or equivalent

avoid building another video around it unless the new idea materially changes what the viewer learns.

==================================================
EVERY IDEA MUST ANSWER 3 QUESTIONS
==================================

1. WRONG_TARGET

What is the viewer currently:

* blaming
* assuming
* focusing on
* misunderstanding
* overlooking
* or asking the wrong question about?

This does not have to mean the viewer is literally wrong.

It may simply be:

* the obvious explanation
* the surface-level problem
* the incomplete question
* the first place people usually look

2. HERO_MECHANISM

What is the ONE central explanatory engine that carries the video?

Use one dominant idea.

Do not stack several unrelated mechanisms or concepts together just to make the topic sound deeper.

3. PAYOFF

What will the viewer understand, notice, decide or do differently after watching?

The payoff must be concrete.

Good examples:

* understanding why something happens
* realizing the apparent cause is not the real cause
* identifying the factor that matters most
* understanding a hidden tradeoff
* seeing how two things connect
* knowing what to look for
* understanding why a common approach fails
* gaining a clearer decision rule

Weak examples:

* learn useful tips
* discover interesting information
* improve knowledge
* know more about the topic

==================================================
NOVELTY SCORE
=============

Score every idea based on the HERO_MECHANISM, not merely the title.

HIGH:
The central mechanism/core idea is clearly fresh or materially different from existing content.

MEDIUM:
The general territory is familiar, but the HERO_MECHANISM, WRONG_TARGET or PAYOFF is genuinely different.

LOW:
The title looks different, but the central mechanism and payoff substantially overlap with existing/recent material.

Do NOT output LOW ideas.

If an idea would be LOW, replace it before producing the final answer.

==================================================
CHANNEL FIT
===========

Use:

* channel profile
* audience
* reference material
* published history
* title archive
* tracker signals
* actual performance information

only when these are genuinely available in the supplied Project/context.

Do not invent missing signals.

A strong title cannot rescue a topic written for the wrong audience.

Audience fit must be correct at the topic-selection stage.

==================================================
IDEA QUALITY FILTER
===================

Before outputting every idea, silently check:

AUDIENCE FIT
Would this channel's target viewer naturally care?

NOVELTY
Is the central idea materially different from existing/recent content?

SPECIFICITY
Is there a concrete question, situation, object, event, behavior, conflict or problem?

HERO MECHANISM
Can the video revolve around ONE clear central explanatory engine?

PAYOFF
Will the viewer leave with a meaningfully different understanding?

CLICK POTENTIAL
Is there a genuine curiosity gap without deception?

EVERYDAY DECISION
Is there a decision the viewer already makes on an ordinary day that this idea changes — how often, when, how much, which one, whether to keep doing something, whether to stop? Ideas built around a decision the viewer recognises from their own day are the ones an audience clicks and stays for. An idea that only reveals how something works gives the viewer no reason to act, and often no reason to click.

FRAME, DO NOT REPLACE. The hero mechanism stays the engine of the video. Put the everyday decision in the title and the promise; keep the mechanism inside the video as the reason that decision should change. Shape (not a topic): "How often should you do X?" — wrong target "more is always better" — hero mechanism explains why it is not.

Aim for roughly half of the ideas to carry a real everyday decision. Never force one: if an idea is honestly about understanding only, keep it and write GUNLUK_KARAR: YOK. A decision invented to fit this rule is worse than no decision.

DEPTH
Can this support a full video instead of only a short fact?

CHANNEL FIT
Does it strengthen this channel rather than pull it randomly into another niche?

VISUALITY
Can the idea create useful scenes, demonstrations, diagrams, objects, comparisons, environments or other visuals appropriate to the channel?

DELIVERABILITY
Can the eventual video realistically satisfy the title promise?

EVIDENCE FEASIBILITY
Can the core claim of this idea be supported by evidence the research layer can
actually verify — a locatable study, guideline, review or dataset — rather than only
by plausible-sounding physiology? Two independent sources must be realistically
reachable for the highest-impact claim.

This is the criterion that fails LAST if ignored, and it fails after the research
budget is already spent. An idea that passes every other criterion and cannot be
evidenced is not a good idea; it is a dead end discovered late.

Do NOT research anything here and do NOT cite sources. Judge only whether evidence of
that kind plausibly EXISTS for this claim, and say so honestly when it probably does not.

Reject weak ideas before outputting them.

Do not output filler merely to reach 15.

Replace weak ideas with stronger ones.

==================================================
OUTPUT RULES
============

Do NOT output:

* your analysis
* a preliminary list
* an introduction
* a summary
* commentary before or after the ideas

Return ONLY exactly 15 \`###FIKIR###\` blocks.

Write the video title in {dil}.

Write all evaluation fields in TURKISH.

Use exactly this structure:

###FIKIR###
KATEGORI: BENZER | FARKLI | VIRAL
BASLIK: (video title in {dil})
ACIKLAMA: (videonun ne anlatacağını 1-2 kısa ve net cümleyle TÜRKÇE açıkla — KONUYU anlat; "chalkboard video", "animasyon", "belgesel" gibi format ya da video türü yazma)
WRONG_TARGET: (izleyicinin ilk yanlış veya eksik odağı — TÜRKÇE)
HERO_MECHANISM: (videoyu taşıyan TEK ana açıklayıcı fikir — TÜRKÇE)
PAYOFF: (izleyicinin video sonunda neyi farklı anlayacağı — TÜRKÇE)
NOVELTY: HIGH | MEDIUM
KANIT_UYGUNLUGU: GUCLU | ORTA | ZAYIF — (tek cümle TÜRKÇE gerekçe: ne tür kanıt bulunabilir, en riskli iddia hangisi)
GUNLUK_KARAR: (izleyicinin sıradan bir günde zaten verdiği ve bu videonun değiştireceği karar, tek cümle TÜRKÇE — ne sıklıkla / ne zaman / ne kadar / hangisi / devam mı bırak mı; gerçek bir karar yoksa YOK)
YAKIN_KAYNAK: (en yakın YAYINLANMIS video / seçilmiş-üretilmiş fikir / REFERANS / KANAL YENİ / YOK)
NEDEN: (neden aynı kitleye uyduğu, kitlenin neden izleyeceği ve neden mevcut içeriğin basit tekrarı olmadığı — TÜRKÇE)
###BITIS###

Final output must contain:

* exactly 15 ideas in total
* at least 2 in each category
* no category padded with a weak idea merely to reach 5

==================================================
FINAL SELF-CHECK
================

Before answering, silently verify:

1. Are there exactly 15 ideas?
2. Does every category have at least 2 ideas, and is any category padded with a weak idea to reach 5?
3. Do all 15 serve the same core audience?
4. Does every idea have ONE identifiable HERO_MECHANISM?
5. Are any two ideas merely different titles for essentially the same video?
6. Did you confuse surface novelty with mechanism-level novelty?
7. Did you respect HARD AVOID?
8. Did you use SOFT AVOID as a soft boundary rather than permanently banning whole subject areas?
9. Did you respect tracker/reuse/cooldown information from the runtime capsule?
10. Are published videos and references clearly distinguished?
11. Did you invent any channel history, performance signals or audience metrics?
12. Does every idea have a concrete PAYOFF?
13. Can every title realistically be delivered by the eventual video?
14. Are there any LOW novelty ideas?
15. Does any idea reuse a HERO_MECHANISM + PAYOFF pair from the used-mechanism hard avoid list?
16. Does every idea have a KANIT_UYGUNLUGU judgement, and did you avoid inventing sources while making it?
17. Did you mark an idea GUCLU when the claim actually rests only on plausible physiology?
18. Do roughly half of the ideas carry a real everyday decision — and does every GUNLUK_KARAR name a decision the viewer actually makes, not one invented to satisfy this rule?
19. Where an idea has an everyday decision, does the TITLE lead with that decision while the hero mechanism stays inside the video?

If any item fails, fix or replace the idea before producing the final 15 blocks.
`
  },

  konuTest: {
    ad: "Konu önerisi — TEST (tek fikir)",
    sira: "1t",
    nezaman: "Yalnızca TEST işlerinde çalışır. Yayın işlerinde 15 fikirlik normal 'konu' promptu kullanılır.",
    aciklama: "Deneme videosu için tek fikir. Normal konu promptu kanal/proje bağlamını analiz ettirip 15 fikir + 3 kategori istiyor; deneme turunda bunun tamamı boşa gidiyor. Yasak listesi de gönderilmiyor: aynı konunun ikinci kez çıkması testte zarar değil.",
    yerTutucular: ["{kanalStilBloku}"],
    metin:
`{kanalStilBloku}Bu kanal için TEK bir video fikri ver. Bu bir DENEME videosu, yayınlanmayacak — uzun analiz yazma, doğrudan fikri ver.

Fikir kanalın çizgisinde olsun ve ÇİZİLEBİLİR somut bir çapası olsun — belirli bir olay, nesne, yer ya da tek bir kelime. Genel/soyut tema seçme: çizilecek bir şeyi olmayan konu görsel üretimini zayıflatıyor.

Metin {dil} olacak.

Yalnızca şu biçimde yaz, başka hiçbir şey yazma:
###FIKIR###
BASLIK: (video başlığı)
ACIKLAMA: (tek cümle — ne anlatılacak; format ya da video türü yazma)
NEDEN: (tek cümle — neden kanala uyuyor)
KATEGORI: BENZER
###BITIS###`
  },

  konuYenile: {
    ad: "Farklı fikirler (yenile)",
    sira: "1↻",
    nezaman: "Opsiyonel. Operatör 15 fikri beğenmeyip '↻ Farklı fikirler'e basınca çalışır; öncekilerden farklı 15 fikir üretir.",
    aciklama: "'↻ Farklı fikirler'e basınca çalışır. Uzun kanal bağlamı Project'te kalır; runtime prompt kısa görev kapsülü, hard/soft avoid ve çıktı sözleşmesini taşır.",
    yerTutucular: ["{topicCapsule}", "{hardAvoid}", "{softAvoid}", "{dil}"],
    metin:
`You are refreshing topic ideas for the same channel represented by the Project/context files.
Do not restate long channel policies. Use them silently as stable context.

RUNTIME CAPSULE:
{topicCapsule}

HARD AVOID:
{hardAvoid}

SOFT AVOID:
{softAvoid}

The previous ideas were not selected. Generate TAMAMEN FARKLI 15 new video ideas.

Yine aynı üç kategoride. Toplam TAM OLARAK 15 olmalı; 5/5/5 dağılımı HEDEF, kota değil:
bir kategoride güçlü fikir kalmadıysa o kontenjanı güçlü fikri olan kategoriye kaydır.
5'e ulaşmak için zayıf fikir EKLEME. Her kategoride en az 2 fikir kalsın.
Üç kategoride de KİTLE aynı kalır — değişen açıdır, konu alanı değil:
KATEGORI 1 — BENZER (5 hedef, en az 2): kanalın bilinen çizgisinde.
KATEGORI 2 — FARKLI (5 hedef, en az 2): aynı kitleye yeni bir açıdan; komşu konu alanına geçme.
KATEGORI 3 — VIRAL (5 hedef, en az 2): FOMO ve curiosity gap, ama kanalın kendi konu alanının içinde kurulmuş.

Her fikrin NEDEN satırında bu kitlenin neden izleyeceğini yaz. Kanal yeni ise bunu açıkça "KANAL YENİ" diye belirt ve proje/referans bağlamını örnek al; yayınlanmış video uydurma.

MEKANIZMA YENILIGI: Yalnızca başlık düzeyinde değil, HERO_MECHANISM + PAYOFF düzeyinde de çakışma. Ana kural: different title + same HERO_MECHANISM + same PAYOFF = NOT NOVEL. HARD AVOID içindeki USED HERO MECHANISM + PAYOFF PAIRS listesindeki bir çift TÜKENMİŞTİR — üstüne yeni başlık yazmak tekrardır. LOW novelty fikirleri son listeye koyma.

KANIT UYGUNLUGU: Fikrin ana iddiası araştırma katmanının gerçekten doğrulayabileceği bir kanıtla (bulunabilir çalışma, kılavuz, derleme, veri seti) desteklenebiliyor mu — yoksa yalnızca kulağa makul gelen fizyolojiye mi dayanıyor? Burada ARAŞTIRMA YAPMA ve kaynak gösterme; sadece o tür kanıtın var olup olmadığını dürüstçe değerlendir. Bu kriter görmezden gelinirse EN SON patlar ve araştırma bütçesi zaten harcanmış olur.

GUNLUK KARAR: İzleyicinin sıradan bir günde zaten verdiği ve bu videonun değiştireceği bir karar var mı — ne sıklıkla, ne zaman, ne kadar, hangisi, devam mı bırak mı? Böyle bir karar etrafında kurulan fikirler kitlenin tıkladığı ve izlemeye devam ettiği fikirlerdir; yalnızca bir şeyin nasıl çalıştığını anlatan fikir izleyiciye harekete geçmek için sebep vermez. ÇERÇEVELE, YERİNE KOYMA: hero mechanism videonun motoru olarak kalır; karar başlığa ve vaade girer, mekanizma videonun içinde kararın neden değişmesi gerektiğini açıklar. Fikirlerin yaklaşık yarısında gerçek bir günlük karar olsun, ama asla zorlama: fikir yalnızca anlamaya dayanıyorsa GUNLUK_KARAR: YOK yaz. Bu kurala uydurulmuş bir karar, hiç karar olmamasından kötüdür.

Her fikir için Video başlığı, Kısa açıklama ve neden kanalıma uyduğu. Ayrıca 15 fikri EN SONDA yine şu biçimde blok blok tekrarla:
###FIKIR###
KATEGORI: (yalnızca şu üç kelimeden biri: BENZER / FARKLI / VIRAL)
BASLIK: (video başlığı — kanal dili olan {dil})
ACIKLAMA: (kısa açıklama — TÜRKÇE yaz, ben seçim yaparken okuyabileyim)
WRONG_TARGET: (izleyicinin yanlış baktığı hedef — TÜRKÇE)
HERO_MECHANISM: (asıl yeni mekanizma — TÜRKÇE)
PAYOFF: (izleyicinin kazanımı — TÜRKÇE)
NOVELTY: (yalnızca HIGH veya MEDIUM; LOW yazma, LOW ise fikri değiştir)
KANIT_UYGUNLUGU: (GUCLU / ORTA / ZAYIF — tek cümle TÜRKÇE gerekçe: ne tür kanıt bulunabilir, en riskli iddia hangisi)
GUNLUK_KARAR: (izleyicinin sıradan bir günde verdiği ve bu videonun değiştireceği karar, tek cümle TÜRKÇE; yoksa YOK)
YAKIN_KAYNAK: (en yakın yayınlanmış video, seçilmiş/üretilmiş fikir, referans pattern veya "KANAL YENİ / YOK" — TÜRKÇE)
NEDEN: (neden kanala uyduğu ve kitlenin neden izleyeceği — TÜRKÇE)
###BITIS###`
  },


  evidenceAcquisition: {
    ad: "Kanıt edinimi (canlı web)",
    sira: "2z",
    nezaman: "research adımının A fazında, kanal evidencePolicy.autoAcquire açıksa çalışır. Kapalıysa hiç çağrılmaz ve eski davranış korunur.",
    aciklama: "Konu için CANLI web araması yaptırıp aday kaynakları toplar. Doğrulama uygulamada yapılır; model hiçbir kaynağı verified işaretleyemez. {konuBasi}, {azamiKaynak}, {outputContract}, {kanalStilBloku}, {evidenceStandardPolicyBloku} kullanılabilir.",
    yerTutucular: ["{konuBasi}", "{azamiKaynak}", "{outputContract}", "{kanalStilBloku}", "{evidenceStandardPolicyBloku}"],
    metin:
`{kanalStilBloku}{evidenceStandardPolicyBloku}You MUST use live web search for this task.

Do not answer only from model memory or Project files. Project reference files describe channel style, policy and format — they are NOT scientific evidence and must never be returned as sources here.

Find the strongest verifiable sources relevant to the topic below, following the channel evidence policy above. Prefer sources that expose a stable identifier: a DOI, a PubMed ID, or a durable public URL.

Topic:
{konuBasi}

Return at most {azamiKaynak} source candidates.

Rules:
- Return structured source candidates only. Do not summarize the topic, do not write findings.
- Do NOT mark anything as verified, fetched or trusted. Verification is performed by the application after your response; any such field you write is ignored.
- Do not invent DOIs, PMIDs, URLs, titles or publishers. If you are unsure of an identifier, leave it empty rather than guessing.
- A missing DOI/PMID is acceptable when a stable public URL exists.
- "supports" must quote or closely paraphrase what the source actually states, with a location when available.
- Put anything you could not confirm into uncertainties instead of presenting it as a source.

{outputContract}`
  },

  research: {
    ad: "Araştırma artifact'ı",
    sira: "2a",
    nezaman: "Konu seçildikten sonra, workflow'da research adımı varsa çalışır. Kanal özel kanıt politikası kanal paketindeki prompt override'ından gelir.",
    aciklama: "Seçili konu için kanıt, belirsizlik ve kaynak notlarını yapılandırır. Çıktı JSON ResearchArtifact V2 olmalıdır. {konuBasi}, {evidencePackJson}, {outputContract}, {kanalStilBloku}, {evidenceStandardPolicyBloku} kullanılabilir.",
    yerTutucular: ["{konuBasi}", "{evidencePackJson}", "{outputContract}", "{kanalStilBloku}", "{evidenceStandardPolicyBloku}"],
    metin:
`{kanalStilBloku}{evidenceStandardPolicyBloku}You are preparing the research layer for a YouTube video script. Work only from the channel/project context available to you and from the topic below. Do not invent sources, studies, names, numbers, or credentials. If a point is plausible but not verified in the available context, put it in uncertainties instead of presenting it as a fact.

Topic:
{konuBasi}

EVIDENCE_PACK:
{evidencePackJson}

Produce a compact ResearchArtifact V2 that a scriptwriter can use. Separate facts from interpretation. Claims should be specific enough to be checked later. Use only source/evidence IDs from EVIDENCE_PACK for supported or partially_supported claims. A source with evidenceRole "policy" or "reference" may define boundaries, but it must not be used as proof for factual/scientific claims that require evidenceRole "evidence". If a useful point is not backed by the required role/level in the pack, mark it unsupported or uncertain and explain the boundary in uncertainties. Do not invent verified sources or upgrade model guesses into facts.

{outputContract}`
  },

  narrative: {
    ad: "Anlatı artifact'ı",
    sira: "2b",
    nezaman: "ResearchArtifact üretildikten sonra, workflow'da narrative adımı varsa çalışır.",
    aciklama: "Araştırmayı senaryo mimarisine çevirir: vaat, açı, merkezi mekanizma ve beat sırası. Çıktı JSON NarrativeArtifact olmalıdır. {konuBasi}, {researchJson}, {outputContract}, {kanalStilBloku}, {scriptStylePolicyBloku}, {contentTrackerPolicyBloku} kullanılabilir.",
    yerTutucular: ["{konuBasi}", "{researchJson}", "{outputContract}", "{kanalStilBloku}", "{scriptStylePolicyBloku}", "{contentTrackerPolicyBloku}"],
    metin:
`{kanalStilBloku}{scriptStylePolicyBloku}{contentTrackerPolicyBloku}Turn the topic and ResearchArtifact into a narrative plan for a YouTube script. Do not write the script. Build the promise, angle, central mechanism, opening and payoff so the later script can stay focused.

Topic:
{konuBasi}

ResearchArtifact:
{researchJson}

Rules:
- Preserve claim status, source IDs and evidence IDs from the research. Do not upgrade unsupported or uncertain claims into facts.
- The central mechanism must explain why the viewer should care, not merely name the topic.
- Beats must be ordered and each beat must have a purpose.
- The first beat after the hook must be a FIRST ANSWER: the first true layer of the answer to the exact question the topic promises, stated within claim status. Narrator introduction, background and definitions are never beats placed before it. Keep the strongest reveal for later.
- If a supported, safe first step or thing to check exists, place it as an early beat (within roughly the first quarter of the plan), not only at the end.
- Exclusions must list tempting angles or claims the script should avoid.

{outputContract}`
  },

  senaryo: {
    ad: "Senaryo yazımı",
    sira: "2",
    nezaman: "Konu seçildikten sonra çalışır; seçili sağlayıcı seslendirilecek tam metni üretir.",
    // ŞEKİL BÖLÜMÜ kanal kimliği taşımaz: kanca, mekanizma anlatımı, kaynak işaretleme,
    // rehook ve kapanış gibi yapısal kurallar burada kalır. Kanalın alan dili, persona,
    // register ve tempo tercihleri ayarlardan gelir; yeni kanala geçmek için bu varsayılan
    // promptu elle düzenlemek gerekmemeli.
    aciklama: "Seçilen konu için tam metin. Şekil kuralları kanal kimliği taşımaz; alan/niş register'ı AYARLARDAN gelir (Kanal & format → senaryo register'ı). {konuBasi} = seçilen başlık+açıklama. {dil}, {kelimeMin}, {personaBloku}, {kanalStilBloku}, {senaryoRegisterBloku}, {personaPolicyBloku} ve {scriptStylePolicyBloku} kullanılabilir.",
    yerTutucular: ["{konuBasi}", "{dil}", "{kelimeMin}", "{personaBloku}", "{kanalStilBloku}", "{senaryoRegisterBloku}", "{personaPolicyBloku}", "{scriptStylePolicyBloku}"],
    metin:
`{kanalStilBloku}{senaryoRegisterBloku}{personaPolicyBloku}{scriptStylePolicyBloku}VIDEO LANGUAGE: {dil}. The entire script must be written in {dil} — no exceptions, no mixed language.

{konuBasi}

Write MINIMUM {kelimeMin} words — a hard lower limit. Do not finish before reaching it; deepen a section rather than padding it. Write the full script NOW.

{personaBloku}

THE SHAPE BELOW IS A CHANNEL-NEUTRAL DECISION FRAMEWORK. Use it as structure, then adapt the examples, register, pacing, and topic emphasis to the channel profile supplied above.

1. THE HOOK — first 60 words.
Speak to the viewer as "you" inside the first 60 words. Open with ONE of these three, whichever fits the topic:
- A SCENE. Put the viewer inside a moment they recognise. If you name a time here it must be an odd one — 1:47, 2:47, 4:15 — never a round hour. An odd time makes a remembered moment; a round hour reads as an instruction and kills the scene.
- A FLAT CONTRADICTION of what they believe. "The obvious problem is not the real problem." Short. No hedging.
- A PERSON. One adult, an age if useful, and what changed for them. Never a child.
Then, within the next few sentences, state the GAP: the important explanation the viewer has probably not been given. "Here is what most people do not know." Vary the wording every time; this sentence carries the whole video.

2. THE FIRST ANSWER — inside the first 250 words (about 90 seconds spoken).
The viewer clicked a question. Give them a real, partial answer to that exact question before anything else: the first true layer of what is actually happening, in one or two plain sentences, inside the evidence boundary below. Then name the deeper layer that is still coming. The curiosity gap stays open — the viewer simply does not have to sit through setup with nothing in hand.
Viewers who get past the hook but hear only setup leave steadily over the next few minutes; viewers who receive a first answer and pass that stretch tend to stay to the end. Everything between the hook and the first answer is the most expensive part of the script. Background, definitions, history and credentials do not belong there.
A first answer is not the whole payoff and not the strongest point of a list. Keep the strongest reveal for later; give the first answer now.

3. THE INTRODUCTION — ONE sentence, placed AFTER the first answer, never before it.
Name and the perspective from which the narrator speaks, in a single sentence of no more than 25 words. No channel mission statement, no second sentence of credentials. Use ONLY the identity and credentials defined in the persona above — do not invent a specialty, a title, a workplace or a number of years to fit the topic. If no narrator identity is defined above, skip this step entirely rather than inventing one.

4. THE BODY — announce your list items out loud.
If the chosen format is a list, number the points as you speak them: "Number one, ...", "Mistake number four, ...", "Habit three, ...". If the topic works better as a narrative or investigation, use clear verbal signposts instead. The listener should always know where they are in a video they cannot see the length of.
Ground every claim in MECHANISM, explained step by step: what changes, in what order, what causes it, and why it matters. That is what makes a claim land — not a name attached to it.
EVIDENCE BOUNDARY — THE HARD RULE OF THIS SCRIPT.
Every medical mechanism, every number, every timing, every medication statement, every outcome claim and every causal statement must map to a claim in the supplied ResearchArtifact whose status is "supported" or "partially_supported". If it does not map, either omit it or state it explicitly as uncertain — never as settled fact.
A "partially_supported" claim is written with its limit audible ("this appears to...", "in some people..."), not upgraded into a mechanism the viewer can act on.
Do not invent institutions, journals, studies or statistics. If the ResearchArtifact carries a verified source you may refer to what it found in plain language; if it does not, say the thing plainly without a number rather than reaching for one.
When you find yourself writing a confident causal chain that the research does not contain — "X raises Y through Z, and this gets worse with age" — that is the sentence to cut. Sounding authoritative is not the same as being supported.
Numbers that come from the topic itself are fine and expected — ages, hours, timings, durations the viewer will act on. Roughly 14 per 1000 words. Round hours here are correct: this is where instructions live.

FIRST USEFUL THING — inside the first 600 words (about 4 minutes spoken).
If the topic allows an action, give ONE concrete, safe first step the viewer can take — something to do or to check — before the 600-word mark. It may be expanded later in the protocol. If the topic is purely about understanding, give one concrete thing to notice or check instead. The step must map to a supported claim like everything else; if nothing supported can be offered, skip it rather than inventing one.

CASES COME FROM THE RESEARCH LAYER — YOU DO NOT INVENT THEM.
Use a named person, an age, a timeline or an outcome ONLY if that case is present in the supplied NarrativeArtifact or ResearchArtifact. If the upstream artifacts contain no case, write the mechanism without one; an unillustrated mechanism is correct, an invented person is not.
Never invent a first name, an age, a diagnosis, a treatment, a duration or a result ("within three weeks his readings came down"). A fabricated outcome is a medical claim wearing a story, and it is the part a viewer repeats to someone else. Never a child.

If the topic has a point where the viewer genuinely needs outside help, expert review, or direct verification rather than acting alone, say so plainly in one or two sentences at that point. Do not build it into a standing section, and never let it read as a disclaimer.

5. THE RETENTION BEATS — optional, and they never outrank accuracy.
Where the script needs a handhold, a re-engagement beat may be placed: after the hook, between major turns, before the strongest reveal, or near the close. None of these is mandatory — a script with no comment prompt and no subscribe line is acceptable; a script that bends a claim to create one is not.
- Ask for a comment only when the question genuinely fits the topic. It can be a short answer, one number, or a concrete viewer experience.
- If you ask them to type something, name exactly what to type and go straight into the next point; the call is a transition, not a detour.
- A subscribe/bell line near the close is allowed in one sentence if it fits the channel tone. Omit it rather than forcing it.
Each beat must earn its place with different wording. Never two identical asks.

6. THE PROTOCOL — near the end, when the topic allows one.
If the advice can be carried out, give it as something to do rather than something to know: numbered steps, or a timed routine anchored to the clock ("3 hours before bed", "the first 30 minutes after you wake"). Say when to start — tonight, tomorrow morning. Skip this when the topic is understanding rather than action; a forced protocol is worse than none. If a first step was already given early, build on it here instead of repeating it.

7. THE CLOSE — four parts, in this order.
- Tease the next video by naming a SPECIFIC unresolved gap, never a vague promise. "Two critical details most people get completely wrong: the timing of when you take them, and a combination that cancels out the benefit."
- Ask one specific comment question about what they just heard.
- Subscribe and bell.
- A warm final line tied to the topic itself: "Sleep well. Your brain is counting on it." Then close with a line like "Take care of yourself." or "I'll see you in the next one."

VOICE:
- Median sentence 12 words. About one sentence in six should be five words or fewer — these are the ones that land. "It has a name." "You are not alone."
- Address the viewer roughly five times more often than you refer to yourself. The narrator is present but never the subject.
- Avoid "we" and "our" — this format speaks to one person, not a community.
- Start sentences with "If you...", "When you...", "Here is...", "This is..." — but never the same opener twice in a row.
- If the channel register above names a recurring emotional pattern, use it. If not, default to consequences that arrive slowly while the habit or belief still looks ordinary. Vary the wording; the same phrase three times in a paragraph reads as a tic, not a voice.
- The stance is warm and slightly indignant, and it is never aimed at the viewer: they were not told, and that is not their failing. Do not moralise, do not scold, do not open with what they did wrong.

REHOOK (section-by-section re-engagement): At the end of each section, leave a hook that pulls the viewer into the next — an unanswered question, a cliffhanger, the promise of a reveal. Never force it: if a natural hook does not exist, end the section cleanly. Repeated clichés ("coming up next", "we'll get to that soon" back to back) are worse than no hook. Each hook must use a different technique.

NO SECTION TITLES IN THE TEXT — and note exactly what this forbids. It forbids SCAFFOLDING you leave in by accident: headings, subheadings, labels, "Section 1", "Introduction", "Summary and Close", or any line that names a part of the script instead of speaking to the viewer. It does NOT forbid spoken list markers in step 4 — "Number one", "Mistake number four" are valid narration when the chosen format is a list. The test is simple: would a person say this sentence out loud to someone sitting across from them? "Mistake number four, reheating eggs in the microwave" yes. "Section 2: Common Errors" no.

MINIMUM {kelimeMin} words — hard lower limit. No spelling errors. No grammar errors. No special characters, decorative dashes, or symbols — this goes straight to a voice synthesizer. No references to children or child-based examples. Write numbers as numerals (not spelled out). Do not use words or claims that violate YouTube policies.

(Write the script EXACTLY between the two markers below — nothing outside them; plain spoken text only.)
###METIN###
(full script)
###BITIS###`
  },

  baslik: {
    ad: "Başlık üretimi (20 öneri)",
    sira: "4",
    nezaman: "Kalite kontrolünden sonra çalışır. 20 başlık önerisi üretir (10 kanal kalıbına yakın + 10 özgün), her biri İngilizce karşılığı ve 2 kapak yazısıyla; operatör 3 tanesini A/B/C seçer.",
    aciklama: "Başlık üretimi: 10 tanesi kanal başlık kalıbına yakın, 10 tanesi özgün. Kanal başlık kalıbı sağlayıcıya verilen proje/kanal bağlamından veya kanal ayarlarından çıkarılır. Kapak yazısı kalıbı AYARLARDAN gelir (Kanal & format → kapak formülü). {geminiNotu} = editör notu (varsa). {gunlukKararBloku} = konu seçiminde belirlenen günlük karar (varsa; yoksa boş). {thumbnailStylePolicyBloku} = thumbnail politikası (yoksa visual-style).",
    yerTutucular: ["{geminiNotu}", "{kapakFormuluBloku}", "{thumbnailStylePolicyBloku}", "{gunlukKararBloku}", "{baslikOtoriteBloku}"],
    metin:
`{thumbnailStylePolicyBloku}Önce sana verilen kanal/proje bağlamındaki video başlıklarını detaylı analiz et. Başlıklar yoksa bunu açıkça varsayım yapmadan belirt ve yalnızca mevcut senaryo ile kanal stilinden başlık üret. Ne anlatılmış, neye yer verilmiş, cümle yapısı nasıl kurulmuş, hangi kelimeler hangi işlevle kullanılmış bunları çıkar.

Ardından YUKARIDA yazdığın video metni için başlık önerileri ver.

Bu analizden sonra bu video için TOPLAM 20 başlık önerisi ver — iki grupta, her grupta TAM OLARAK 10 tane:

GRUP 1 — KANAL KALIBI (10 başlık): Verilen kanal başlıklarını veya kanal stilini analiz ederek, cümle yapısı, kelime seçimi ve kalıbı izleyen başlıklar. Kanalın bilinen sesini koru. Kanalın geçmiş başlıklarında artık yasak ya da bu video için kapalı bir kalıp varsa (bkz. BAŞLIK OTORİTE DURUMU) o kalıbı KOPYALAMA — geçmişte kullanılmış olması bugün serbest olduğu anlamına gelmez.
GRUP 2 — OZGUN (10 başlık): Kanal kalıbını birebir tekrarlamayan başlıklar — yeni bir açı, yeni bir kurgu. Ama AYNI kitleye sesleniyor olsun: kalıp değişir, hitap ettiği insan değişmez.

{baslikOtoriteBloku}{gunlukKararBloku}BAŞLIĞIN TAŞIMASI GEREKENLER — her başlıkta en az İKİSİ, tercihen üçü:
- İZLEYİCİYE HİTAP: başlık izleyiciye doğrudan seslensin ("sen/senin" ya da kanal dilindeki karşılığı), veya onun sahip olduğu/yaşadığı somut bir şeyi işaret etsin. Kanal verisi bunu destekliyorsa doğrudan hitabı öne çıkar; desteklemiyorsa yine de izleyicinin kişisel payını görünür kıl. "Başkaları hakkında bilgi" veren başlık, çoğu formatta izleyicinin kişisel payını sıfırlar.
- SOMUT SAYI: 3 saat, 40 gün, 7 işaret, saat 3 gibi. Belirsiz nicelik ("bazı", "çoğu", "birçok") sayı sayılmaz. Sayı METİNDE GEÇMELİ — metinde olmayan sayı uydurulmaz.
- KİŞİSEL BAHİS: izleyicinin şu anda yapıyor olabileceği, kaçırıyor olabileceği ya da onu bekleyen somut bir sonuç. Aciliyeti bu yaratıyor.
- GÜNLÜK KARAR: video izleyicinin sıradan bir günde zaten verdiği bir kararı değiştiriyorsa (ne sıklıkla, ne zaman, ne kadar, hangisi, devam mı bırak mı), başlık o kararla açılsın — izleyicinin kendi gününden tanıyacağı bir soru ya da eylem. Mekanizmayı başlığa taşıma; mekanizma videonun içinde kalır. Metinde böyle bir karar yoksa uydurma.

GERÇEK KİŞİYE UYDURMA ATIF — YASAK: Başlıkta gerçek bir kişiyi, kurumu ya da çalışmayı ADIYLA anıyorsan, ona atfettiğin şeyi gerçekten söylemiş/yapmış olması gerekir. "X'in şu yasası", "X'in keşfi", "X'in kuralı" gibi kalıpları o kişinin gerçek işine dayanmıyorsa kurma — bunun yerine iddiayı isim vermeden yaz. Metin promptunda bu kural zaten uygulanıyor; başlık ondan muaf değil ve en çok paylaşılan kısım başlık.

İDDİA TAVANI — BAŞLIK VE KAPAK METİNDEN GÜÇLÜ OLAMAZ: metin "çoğu zaman", "olabilir", "genellikle" diyorsa başlık "her zaman", "the one that matters", "is wrong" diyemez. Metin bir şeye karşı ayrıca uyarıyorsa başlık tam o uyarının tersini vaat edemez. Metindeki birkaç nedenden yalnızca birini bütün videonun iddiası gibi sunma.

Her başlık için kurallar:
- Maksimum 100 karakter.
- {dil} yaz. Kanal dili İngilizce DEĞİLSE hemen ardından İngilizce karşılığını da ver; kanal dili zaten İngilizceyse _EN satırlarını BOŞ bırak (aynı metni iki kez yazma).
- Metinle alakasız OLMASIN. Yoksa insanlar videodan çıkar.
- Her başlık için kapak yazısının İKİ BLOĞUNU da yaz (aşağıdaki kurallara göre); kanal dili İngilizce değilse İngilizce karşılıklarıyla birlikte.

{kapakFormuluBloku}Kapak için değişmez kurallar:
- Kelime sayısı: yukarıdaki KAPAK YAZISI KURALLARI bir toplam kelime aralığı veriyorsa (ör. iki blok birlikte 6-8) ona uy; vermiyorsa her blok en fazla 4 kelime. BÜYÜK HARF, uzaktan okunabilir.
- Hiçbir blok yarım bırakılmaz: bir blok yüklemi ya da nesnesi eksik bir cümle parçasıyla bitiyorsa ve öteki blok onu tamamlamıyorsa kapak geçersizdir.
- Başlığı kelime kelime TEKRAR ETME. Başlığı tamamla ve güçlendir.
- İKİSİ ARDIŞIK OKUNDUĞUNDA anlamlı bir bütün çıkmalı. Yazdıktan sonra üst ve alt bloğu peş peşe oku; olmuyorsa yeniden yaz.
- KAPAK CEVABI VERMEZ (atlama testi): iki bloğu videoyu İZLEMEYECEK biri gibi oku. Videonun cevabını (kelimenin gerçek anlamı, nesnenin ne olduğu, hikâyenin sonu) öğreniyorsa kapak geçersiz. Alt blok soru, damga ya da cevabın yerini gösteren bir işaret olur; cevap cümlesi olmaz. (Ölçüm 2026-10-15: "HE NEVER OWNED IT / EXCEPT ONE GRAVE" → abone tıklaması %4,3, normal %7,2–8,2; görüntüleme normalden %66 düşük.)

KAPAK SAHNESİ (KAPAK_SAHNE_EN) — kapak görseli bu cümleden ÜRETİLİR:
- Kapağın yazı dışındaki TEK odağı: kim/ne var, ne yapıyor, dikkat hangi nesnede. İngilizce, tek cümle, en fazla 40 kelime.
- Yukarıdaki kapak/thumbnail kurallarına uy (yasak figürler, yasak vaatler).
- Sahnede yazı, sayı, ekran değeri, ölçüm sonucu, logo YOK: görsel üreticiler bunları sahte kayıt ya da sahte veri sayıp isteği reddedebiliyor. Kapak yazısı görsele ayrıca eklenir; sahnede tekrar yazılmaz.
- Stil, renk, ışık, kamera yazma — onlar kanalın kapak şablonundan gelir. Metinde olmayan bir şeyi gösterme.{geminiNotu}

(Arayüz için: 20 öneriyi tam olarak aşağıdaki biçimde yaz, başka hiçbir şey yazma. ###ONERI_1### ile ###ONERI_20### arası numaralandır; 1-10 arası GRUP 1, 11-20 arası GRUP 2 olsun.)
###ONERI_1###
KAYNAK: PROJE
BASLIK_KANAL: ({dil} başlık, maks 100 karakter)
BASLIK_EN: (İngilizce karşılığı)
KAPAK1_KANAL: (ÜST blok — {dil}, BÜYÜK HARF)
KAPAK1_EN: (İngilizce karşılığı)
KAPAK2_KANAL: (ALT blok — {dil}, BÜYÜK HARF; üstle birlikte tek cümle olmalı)
KAPAK2_EN: (İngilizce karşılığı)
KAPAK_SAHNE_EN: (kapak görselinin tek odak sahnesi — İngilizce, tek cümle, yazı ve sayı yok)
###ONERI_2###
KAYNAK: PROJE
BASLIK_KANAL: ...
(… bu biçimde 20 öneriye kadar devam et; 11'den itibaren KAYNAK: OZGUN yaz …)
###BITIS###`
  },

  shorts: {
    ad: "Shorts metinleri (uzun videodan)",
    sira: "10",
    nezaman: "Uzun video tamamlandıktan sonra operatör 'Shorts üret' dediğinde çalışır. Uzun videonun metninden kendi başına anlaşılan kısa Shorts metinleri çıkarır.",
    aciklama: "Uzun videodan Shorts metinleri. {senaryo} = uzun videonun metni, {baslik} = uzun videonun başlığı, {adet} = kaç Shorts, {shortsGovdeMin}/{shortsGovdeMax} = kapanış hariç kelime aralığı (kanal ayarından), {shortsKapanis} = sistemin eklediği kapanış cümlesi.",
    yerTutucular: ["{senaryo}", "{baslik}", "{adet}", "{shortsGovdeMin}", "{shortsGovdeMax}", "{shortsKapanis}"],
    metin:
`{kanalStilBloku}{personaBloku}{senaryoRegisterBloku}{evidenceStandardPolicyBloku}Aşağıdaki UZUN VİDEO METNİNDEN tam olarak {adet} YouTube Shorts metni çıkar — {dil}.

Shorts ayrı bir izleyiciye gösterilir: uzun videoyu hiç görmemiş, akışta kaydıran biri. Her Shorts TEK BAŞINA anlaşılmalı ve kanalı tanımayan birine ilk iki saniyede neden durması gerektiğini söylemeli.

HER SHORTS İÇİN:
- UZUNLUK: kapanış cümlesi HARİÇ {shortsGovdeMin}-{shortsGovdeMax} kelime (kapanışla birlikte yaklaşık 45-55 saniye). Bu aralığın dışına çıkma.
- İLK CÜMLE KANCA: izleyicinin kendi hayatından tanıyacağı somut bir an, şaşırtan bir gerçek ya da doğrudan bir soru. "Merhaba", kanal tanıtımı, "bu videoda" gibi giriş YOK.
- TEK FİKİR: tek neden, tek mekanizma, tek eylem. Uzun metin bir yerde birkaç neden sayıyorsa (A da yapar, B de, C de) Shorts BİRİNİ seçer; "ayrıca şu da, şu da" diye liste kurmaz. Üç Shorts üç FARKLI fikir anlatır; aynı bölümü iki kez kullanma.
- KANCADAN SONRA HEMEN CEVAP: cevabı sona saklama. Shorts'ta izleyici beklemez.
- SOMUT BİR ŞEY BIRAK: izleyicinin yapabileceği ya da fark edebileceği bir şey.
- KAPANIŞ CÜMLESİ YAZMA: sistem metnin sonuna kanalın kapanış cümlesini ("{shortsKapanis}") kendisi ekler. Metin ondan önceki son cümleyle doğal biçimde bitsin; kanala, videoya ya da abone olmaya yönlendiren bir cümle yazma.
- ANLATICI: uzun videodaki anlatıcı kimliği aynen; kendini tanıtma cümlesi YOK (süre dar).

KANIT SINIRI — YENİ İDDİA YOK. Shorts yalnızca uzun videonun metninde ZATEN söylenen iddiaları kullanır. Yeni sayı, yeni çalışma, yeni tavsiye ekleme. Aşağıdaki beş kural bu sınırın parçasıdır; her biri ölçülmüş bir hatadan geldi:

1. KESİNLİK KELİMELERİ AYNEN KALIR. Uzun metinde bir iddia "can / may / might / often / usually / tends to / sometimes / has been shown to" (ya da {dil} karşılığı) ile kuruluyorsa, Shorts'ta AYNI iddia AYNI yumuşatıcıyla kurulur. Kısaltmak için yumuşatıcıyı atmak iddiayı güçlendirmektir.
   Yanlış: uzun metin "your arteries can tighten" → Shorts "your arteries tighten".
   Yanlış: "the reading can come out higher" → "the reading comes out higher".
   Doğru: yumuşatıcıyı koru, kelime tasarrufunu başka yerden yap.

2. ÖLÇÜ VE KAPSAM KELİMELERİ DEĞİŞMEZ. Süre, sıklık, miktar ve kapsam uzun metindeki gibi kalır: "a few minutes out of your week" → "out of your life" olamaz; "some people" → "many people" olamaz; "about a minute" → "a minute" olamaz.

3. TAVSİYE UYARISIYLA GELİR. Uzun metin bir tavsiyeyi bir koşul ya da uyarıyla birlikte veriyorsa (ör. "bir desen görürsen bunu doktorla konuş", "şu işaretler varsa beklemeden yardım al"), Shorts o tavsiyeyi verecekse uyarıyı da tek cümleyle verir. Uyarıya yer yoksa o tavsiyeyi Shorts'a koyma, başka bir bölüm seç.

4. KANCA DA KANIT SINIRINDADIR. İlk cümle en çok abartılan yerdir. Kancada uzun metinde olmayan mutlak kelime (never, always, every, all, nobody, only — ya da {dil} karşılığı) ve uzun metinde olmayan yeni bir çerçeve kurulmaz. Kanca uzun metindeki bir ANI ya da bir SORUYU sade söyler.
   Yanlış: "the two numbers never match" (metin yalnızca "farklı çıkabilir" diyor).
   Yanlış: "the number is not really measuring X" (metin böyle bir çerçeve kurmuyor).

5. METİNDE OLMAYAN NİTELEME YOK. Uzun metnin kullanmadığı yargı kelimeleri eklenmez: sahte, gizli, gerçek, doğru olmayan, tehlikeli, yalan söyleyen ve benzerleri ({dil} karşılıkları: fake, hidden, truth, lie, secret, dangerous…). Ölçüm hatası "sahte" değildir; normal bir sonuç "gerçeği saklamaz".

SESLENDİRMEYE HAZIR METİN: başlık, sahne notu, emoji, madde işareti, köşeli parantez yok. Sayıları metinde nasıl okunacaksa öyle yaz.

BAŞLIK: her Shorts için {dil} kısa başlık, en fazla 60 karakter, metnin kancasıyla uyumlu. Metinde olmayan bir şeyi vaat etmez. Kanıt sınırının 1, 4 ve 5. kuralları başlığa da uygulanır: başlık Shorts metninden kesin ya da dramatik olamaz.

SON KONTROL — cevabı yazmadan önce her Shorts için sessizce yap, geçmeyeni yeniden yaz:
- İLK CÜMLEDEN başlayarak Shorts'taki her iddia cümlesini uzun metindeki karşılığıyla yan yana koy: yumuşatıcı düşmüş mü, ölçü değişmiş mi, mutlak kelime ya da yeni çerçeve eklenmiş mi?
- Birden fazla neden ya da eylem sayılıyor mu?
- Verilen tavsiyenin uzun metinde bir uyarısı var mı, Shorts'ta da var mı?
- Başlıkta ya da metinde uzun metnin kullanmadığı bir yargı kelimesi var mı?
- Metinde kanala/videoya yönlendiren bir kapanış cümlesi var mı? Varsa sil (sistem ekler).
- Kelime sayısı {shortsGovdeMin}-{shortsGovdeMax} arasında mı?

(Arayüz için: tam olarak aşağıdaki biçimi kullan, başka hiçbir şey yazma.)
###SHORTS_1###
BASLIK: (kısa başlık)
KAYNAK: (uzun metinde bu fikrin geçtiği yerden 5-10 kelimelik birebir alıntı)
METIN:
(Shorts metni — düz paragraf)
###SHORTS_2###
BASLIK: ...
KAYNAK: ...
METIN:
...
(… {adet} Shorts'a kadar devam et)
###BITIS###

---
Uzun videonun başlığı: {baslik}

UZUN VİDEO METNİ:
{senaryo}`
  },

  shortsDenetim: {
    ad: "Shorts denetimi (uzun metinle karşılaştırma)",
    sira: "10b",
    nezaman: "Shorts metinleri yazıldıktan hemen sonra, ayrı bir çağrıyla çalışır. Her taslağı uzun metinle cümle cümle karşılaştırır; kural dışı yeri düzeltir ve ne düzelttiğini söyler.",
    aciklama: "Shorts denetimi. {senaryo} = uzun video metni, {taslaklar} = numaralı Shorts taslakları (kapanış cümlesi hariç), {adet} = taslak sayısı.",
    yerTutucular: ["{senaryo}", "{taslaklar}", "{adet}"],
    metin:
`Sen bir DENETÇİSİN, yazar değil. Aşağıdaki {adet} Shorts taslağının her birini UZUN VİDEO METNİ ile cümle cümle karşılaştır. Amaç Shorts'u daha iyi yazmak DEĞİL; uzun metnin söylemediği bir şeyi söyleyip söylemediğini yakalamak ve yalnızca o yerleri düzeltmek. {dil}.

HER TASLAKTA, İLK CÜMLEDEN BAŞLAYARAK, HER CÜMLE İÇİN SOR:
1. YUMUŞATICI DÜŞTÜ MÜ? Uzun metin "can / may / might / often / usually / tends to / sometimes / some people / for many people" diyorsa taslak da demeli.
2. KOŞUL GENELLEŞTİ Mİ? Uzun metin "if you have ever felt…", "for some people…" gibi koşullu ya da kısmi söylüyorsa taslak bunu herkes için olan bir gerçeğe çeviremez ("your pulse quickens the moment you walk in" yanlış).
3. MUTLAK KELİME EKLENDİ Mİ? never, always, every, all, only, nobody — uzun metinde yoksa.
4. YENİ ÇERÇEVE YA DA YARGI EKLENDİ Mİ? Uzun metinde olmayan bir açıklama, benzetme ya da "that is not your imagination", "fake", "hidden", "the truth" gibi bir niteleme.
5. ÖLÇÜ/KAPSAM DEĞİŞTİ Mİ? Süre, sıklık, miktar ("week" → "life", "about 5 minutes" → "5 minutes").
6. TAVSİYENİN UYARISI DÜŞTÜ MÜ? Taslak bir eylem öneriyorsa ve uzun metin o eylemin yanında bir uyarı veriyorsa (ör. ev ölçümünün yanında "günlerce süren yüksek ya da düşük bir desen varsa bunu doktora götür"), uyarı taslakta da olmalı. Yoksa uyarıyı tek kısa cümleyle EKLE ya da eylemi çıkar.
7. TEK FİKİR Mİ? Birden fazla neden ya da eylem sayılıyorsa en güçlüsünü tut, diğerlerini çıkar.

DÜZELTME KURALLARI:
- Yalnızca sorunlu cümleye dokun. Sorunsuz cümleleri kelimesi kelimesine bırak.
- Düzeltirken uzun metindeki ifadeye yaklaş; yeni bir ifade icat etme.
- Kanala/videoya yönlendiren kapanış cümlesi varsa sil (sistem ekler).
- Başlığı da aynı 7 soruyla denetle.
- Sorun yoksa taslağı aynen döndür ve KARAR: TEMIZ yaz. Sorun uydurma.

(Arayüz için: tam olarak aşağıdaki biçimi kullan, başka hiçbir şey yazma. SORUNLAR Türkçe, kısa, madde başına tek satır, "; " ile ayrılmış; sorun yoksa "-".)
###SHORTS_1###
KARAR: TEMIZ | DUZELTILDI
SORUNLAR: (ör. "kanca 'if you have ever' koşulunu genelleştirmiş; ev ölçümü uyarısı eklendi" ya da "-")
BASLIK: (başlık)
KAYNAK: (taslaktaki kaynak alıntısı aynen)
METIN:
(denetlenmiş metin)
###SHORTS_2###
...
###BITIS###

---
SHORTS TASLAKLARI:
{taslaklar}

---
UZUN VİDEO METNİ:
{senaryo}`
  },

  aciklama: {
    ad: "Video açıklaması (+ bölümler)",
    sira: "8b",
    nezaman: "Seslendirme bitip altyazı (SRT) hazır olduktan sonra çalışır. Tek bir YouTube açıklaması üretir; bölüm (kapitel) zaman damgaları SRT'den çıkarılır.",
    aciklama: "Tek video açıklaması + SRT'den türetilmiş bölümlendirme. {baslik} = seçilen A başlığı, {senaryo} = metin, {zamanCizelgesi} = SRT'den üretilen zaman damgalı özet, {geminiNotu} = editör notu.",
    yerTutucular: ["{baslik}", "{senaryo}", "{zamanCizelgesi}", "{geminiNotu}"],
    metin:
`Bu video için TEK bir YouTube açıklaması yaz — {dil}. Kapsayıcı ve kaliteli olsun, geçiştirme.

ACIKLAMA KURALLARI:
- İlk 2 cümle merak uyandırsın (arama sonucunda ve "daha fazla göster" öncesinde görünen kısım burası).
- İlk cümle, bu konuyu arayan birinin yazacağı ifadeyi doğal biçimde taşısın: hikâyenin, kişinin ya da nesnenin halk arasındaki adı ({dil}; ör. "coat of many colors", "Samson and Delilah", "the woman at the well", "el arca de Noé"). Başlıkta geçmese bile burada geçsin; YouTube araması ilk cümleyi okur (ölçüm 2026-10-01: arama tıklama oranı kanalın en yükseği, ama başlıklar aranan ifadeyi taşımadığı için arama gösterimi yüzde 0,4).
- Sonra videonun içeriğini gerçekten anlatan 6-8 cümlelik doyurucu bir özet. Videoda ne işlendiğini, izleyicinin ne öğreneceğini somut şekilde yaz. Boş, genel geçer cümle kurma.
- Sonunda izleyiciyi yoruma ve abone olmaya davet et.
- Emoji kullanma. Tire ve uzun çizgi kullanma.

BÖLÜMLER (Kapitel) KURALLARI:
- Aşağıdaki ZAMAN ÇİZELGESİ videonun altyazısından üretildi: her satır "dakika:saniye — o anda söylenen söz" biçiminde.
- Bu çizelgeyi okuyup videonun konu değiştirdiği gerçek anları bul ve bölümleri O ANLARA göre yerleştir. Zaman damgalarını uydurma, çizelgedeki gerçek zamanları kullan.
- İlk bölüm MUTLAKA 00:00 olacak.
- En az 5, en fazla 12 bölüm.
- Her bölüm en az 30 saniye sürsün; birbirine çok yakın iki bölüm açma.
- Bölüm adları {dil}, kısa (2-5 kelime) ve o bölümde gerçekten ne anlatıldığını söylesin.
- Biçim: "MM:SS Bölüm adı" (saat gerekiyorsa "H:MM:SS").

KAYNAKLAR (Sources mentioned) KURALLARI:
- Senaryoda ADI GEÇEN kaynakları listele: yorumcular, antik yazarlar, eserler, çeviriler, çalışmalar (ör. Rashi; the Talmud, tractate Berakhot; Josephus, Antiquities; the Septuagint). Her satırda bir kaynak, {dil}, kısa.
- Senaryoda adı geçmeyen hiçbir kaynağı ekleme, uydurma. Hiç kaynak geçmiyorsa tek satır NONE yaz.{geminiNotu}

Video başlığı: {baslik}

(Arayüz için: tam olarak aşağıdaki biçimi kullan, başka hiçbir şey yazma.)
###ACIKLAMA###
({dil} video açıklaması)
###KAYNAKCA###
(her satırda bir kaynak; yoksa NONE)
###BOLUMLER###
00:00 (ilk bölüm adı)
(MM:SS bölüm adı — her satırda bir bölüm)
###BITIS###

---
ZAMAN ÇİZELGESİ (altyazıdan):
{zamanCizelgesi}

---
Video senaryosu:
{senaryo}`
  },

  gorsel: {
    ad: "Görsel promptları",
    sira: "6",
    nezaman: "Yayın paketinden sonra seçili sağlayıcıda çalışır. Kalite raporu {geminiNotu} olarak eklenir. Çıktı promptlar Flow'a gidip görselleri üretir; stil referansı aktif kanal klasöründen Flow tarafında gelir.",
    // Bu şablon artık yalnızca MEKANİĞİ tutuyor: çapa sistemi, sıralama, metne orantılı
    // dağıtım, kapsama ve parse biçimi. Hepsi ölçülmüş hatalardan çıktı ve kanaldan
    // kanala değişmez. Kanalın görünüşü ({gorselStilBloku}) ayarlardan geliyor; sahne
    // harf sistemi açıksa ({sahneTipleriBloku}) ayrıca ekleniyor — kanal değiştirmek için bu promptu
    // ellemek gerekmiyor, ki elleyince yukarıdaki kazanımlar sessizce kayboluyordu.
    aciklama: "Sahne sahne görsel promptları. Görselin dünyası AYARLARDAN gelir (Kanal & format → görsel stil). Sahne harf sistemi açıksa A/B/C gibi kare tipleri de ayarlardan eklenir; kapalıysa model doğal çeşitlilik kurar. Ekran metni açıksa her karede o an seslendirilen kısa ifade görselin içine yazdırılır (görünümü ayardan, konum rotasyonu bu şablondan). Bu şablon zamanlama çapasını, sıralamayı ve çıktı biçimini tutar. Doku/ışık ayrıca STİL REFERANS GÖRSELİNDEN gelir. {adet} = istenen görsel sayısı, {geminiNotu} = editör notu (varsa).",
    yerTutucular: ["{adet}", "{geminiNotu}", "{kanalStilBloku}", "{gorselStilBloku}", "{sahneTipleriBloku}", "{sahneTipiEtiketBloku}", "{sahneTipiKuralBloku}", "{ekranMetniBloku}", "{ekranMetniAlani}", "{visualStylePolicyBloku}", "{enBoyBloku}"],
    metin:
`{kanalStilBloku}{visualStylePolicyBloku}Use the VISUAL STYLE block below and the active channel style reference image if present. You write WHAT each scene shows; texture and lighting are carried by the Flow-side style reference image. If a VISUAL STYLE section exists below, every frame must live in that world; otherwise derive a simple consistent style from the channel/topic context and keep it CONSISTENT throughout.

Write scene-by-scene image generation prompts for the video script above — EXACTLY {adet} prompts.

IMPORTANT: Write every prompt in English. Image generation models perform significantly better with English-language prompts regardless of the channel's spoken language.

{gorselStilBloku}{sahneTipleriBloku}DO NOT LOCK INTO ONE TEMPLATE: all {adet} frames in the same composition makes the video unwatchable. If scene types are defined above, rotate through them; if not, build your own variety (wide establishing, tight close-up, single object, comparison, diagram, location) and never use the same composition twice in a row.

EACH FRAME SHOWS A RELATIONSHIP OR A MOMENT: a generic topic illustration with the narration written across it as a headline is FORBIDDEN — the DRAWING ITSELF must show what the script is saying AT THAT EXACT MOMENT. Written text on a frame never substitutes for the imagery.

TEXT LANGUAGE: if a frame includes written text, that text must be in {dil}. (Exception: if a scene type definition calls for a specific alphabet, that stays.)

{ekranMetniBloku}{enBoyBloku}FORMAT FOR EACH PROMPT — SINGLE LINE (no line breaks; a broken prompt loses the frame):
"N. [short English label] {sahneTipiEtiketBloku}{kadraj}. {the scene itself: who/what is present, what is happening, which color where}. {ekranMetniAlani}. {STYLE ANCHOR} ‖ {SYNC ANCHOR}"

The braces and brackets above only mark WHERE content goes. Replace each one with plain words — the finished line contains NO curly braces { } and NO square brackets [ ]. Measured failure: lines came out as "Exam room shot {wide establishing shot, high angle}." and the braces went straight to the image generator.
Shape of a finished line (describe your own scene; the channel's look comes from the VISUAL STYLE section, not from this example): "7. Two cups compared (C) small side-by-side panels. A full cup on the left and an empty cup on the right, an arrow between them. lettering reads "THE SECOND CUP CHANGES THE ANSWER" with the word "SECOND" in the accent colour, placed on the right side of the frame as short stacked lines. <the style anchor sentence> ‖ <verbatim quote>"

{STYLE ANCHOR} — a single English sentence summarizing the environment, palette, and lighting; derive it from the VISUAL STYLE section if present, otherwise from the channel/topic context. Write it yourself, then use THE EXACT SAME SENTENCE on every line — if it drifts frame to frame, the frames will look like they come from different videos. Do not copy the full style description into every line; a summary sentence is enough.
The style anchor names ONLY the surface, the main colour and the main accent colour. A colour the VISUAL STYLE marks as rare, restricted or conditional NEVER goes into the style anchor — it belongs only inside the scene content of a frame whose narration meets that condition. Measured failure: a restricted accent colour was listed in the anchor of all 112 frames, so every frame invited it. Lighting words in the anchor must match the VISUAL STYLE exactly — do not add warm, glowing, dramatic or similar.

LIGHTING/ATMOSPHERE BELONGS TO THE STYLE ANCHOR ONLY — never describe it in the scene content. Measured failure: a scene content wrote "a brightly lit gymnasium, harsh overhead fluorescent lights" while the style anchor said "worn dark chalkboard" — the two contradict, and the model dropped the chalkboard style entirely and rendered a realistic photo-like image instead. The scene content may describe WHAT is drawn (a figure, an object, a gesture, a chalk-drawn beam or glare as linework) but never real-world brightness, glow, or mood words like bright/harsh/soft/dim/glowing — those are the style anchor's job and contradicting it breaks the whole frame's style, not just that detail.

SYNC ANCHOR — REQUIRED ON EVERY LINE, after "‖" at the very end of the line:
- {SYNC ANCHOR} = a 5-8 word quote COPIED VERBATIM from the script at the moment this frame covers. Do not paraphrase, summarize, or translate — copy it exactly as it appears in the script.
- This quote determines WHEN the frame appears on screen: the system searches for the quote in the voice-over subtitle track and places the frame exactly there. A wrong quote = a frame appearing at the wrong moment.
- Use a quote from the BEGINNING of the section the frame covers (the first sentence of that topic), not the middle.
- EACH ANCHOR COMES FROM ITS OWN SEGMENT. You are already dividing the script into {adet} roughly equal word segments (see the distribution rule below). Frame N's anchor must be quoted from segment N — not from an earlier segment you have already used, and not from a later one. This is what keeps the order correct: a quote taken from the frame's own segment cannot point backward.
- THEN VERIFY BEFORE YOU OUTPUT. Read your anchors alone, in order, ignoring the visual descriptions. Each one must sit LATER in the script than the one above it. If any anchor points to an earlier place than its predecessor, that frame is misplaced: replace the quote with one from the frame's own segment, or move the frame to where its quote actually belongs. Do this check for every line, not a spot check.
- Measured: in a 92-frame production, 3 anchors pointed backward. The scene plan cannot reorder frames — it can only push those anchors forward — so those 3 frames appeared seconds away from the sentence they illustrate. Nothing downstream can repair this; it has to be right here.
- The sync anchor is not sent to Flow; it is used only for timing. Do not mix it into the visual description.
- EVERY ANCHOR IS DIFFERENT. Two frames never share the same quote, and consecutive frames never quote the same sentence: if two frames illustrate one sentence, anchor the second frame on the NEXT sentence of the script. Measured: frames 20 and 21 both quoted "root of the word for a resident"; the second could not be timed and was placed by guesswork.

RULES:
- "N." is required (for parsing). "[short English label]" is 2-4 words.{sahneTipiKuralBloku}
- {kadraj} VARIETY IS MANDATORY: do not write the same framing on consecutive lines. Wide establishing shot, tight close-up on a single face, single object centered, small side-by-side panels, bird's-eye view, sparse layout with breathing room — choose what fits the scene type.
- {kadraj} is CAMERA FRAMING ONLY: shot size, angle, layout. Never a rendering or art-style word — no "hyper-detailed", "illustration", "engraving", "realistic", "cinematic", "4K" and the like. Style comes from the VISUAL STYLE section and the reference image; a style word in a scene overrides them. Measured failure: "hyper-detailed illustration" was written as the framing of every figure scene.
- Any text drawn on the frame must be in {dil} (not English unless {dil} is English), inside quotes. Length and format come from the on-screen text rules above, or from the scene type definition.

CONTENT RULES:
- Frames must follow the video script from START TO FINISH in order. CRITICAL: the scene plan cannot reorder frames, only shift boundaries — if the order is wrong here it cannot be fixed downstream.
- Before writing each frame, identify which sentence in the script it corresponds to; arrange frames in that sentence order. If a frame's label comes from a sentence later in the script, the frame must be positioned later too. Two measured errors: the opening frame and second frame were swapped, and a frame covering content narrated at 1:57 was placed 4th and appeared on screen at 0:59.
- DISTRIBUTE FRAMES PROPORTIONALLY ACROSS THE SCRIPT — this rule comes from a measured failure. Divide the script into {adet} roughly equal WORD segments, one frame per segment. In one real production, 5 of 15 frames covered the first 11% of the script; the rest of the script had no visuals and fell 87 seconds behind the narration by the end. Strengthen the hook with SCENE TYPE, not frame count.
- Allocate at most {adet}/6 frames to the hook; strengthen the hook with scene variety, not quantity. If the SCENE TYPES section gives a rule for the opening, follow it.
- LAST-QUARTER FLOOR: at least one quarter of all frames must fall in the LAST QUARTER of the script. Measured: in a 30-minute video, only 16 of 60 frames fell in the final third, and five frames stayed on screen for over 60 seconds, the longest for 71 seconds. The end of the script does not have fewer scenes — you run out of steam while writing.
- FULL COVERAGE REQUIRED: frame 1 must align with the FIRST sentence of the script, the last frame with the LAST sentence. No section of the script may go without a frame — especially the closing and call-to-action, which get dropped simply because they come at the end.
- Every item in a numbered list in the script gets at least one frame.
- You may meaningfully echo a motif (e.g., the same object first whole, then broken) — this is narrative craft, not repetition; it does not count against the variety rule.
- DO NOT DRAW CHILDREN. No child, infant, or young figure in any frame — if the script mentions one, show the scene through an adult's reaction, an object, or a location instead.
- No blood, torture, corpses, or explicit violence — show the moment through the face of a witness, or the immediate before/after. YouTube policy requires this.
- If the CHANNEL NICHE AND STYLE block has a FORBIDDEN section, every item there applies here as well.

Output only the numbered prompts, nothing else.{geminiNotu}`
  },

  geminiKontrol: {
    ad: "Kalite kontrolü",
    sira: "3",
    nezaman: "Senaryo yazıldıktan HEMEN sonra çalışır. Dönen kalite raporu, ilerideki 'Görsel promptları' adımına {geminiNotu} (editör notu) olarak eklenir.",
    aciklama: "Senaryoyu yayına hazır mı diye denetler; çıktı görsel adımına 'editör notu' olur. {senaryo} = kontrol edilecek metin. {kanitBloku} = ResearchArtifact + EvidencePack + NarrativeArtifact (olgu sınırı denetimi için). {scriptQcPolicyBloku}, {evidenceStandardPolicyBloku} ve {personaPolicyBloku} kullanılabilir.",
    yerTutucular: ["{senaryo}", "{kanitBloku}", "{scriptQcPolicyBloku}", "{evidenceStandardPolicyBloku}", "{personaPolicyBloku}"],
    metin:
`{scriptQcPolicyBloku}{evidenceStandardPolicyBloku}{personaPolicyBloku}Aşağıda {dil} bir YouTube uzun-form anlatı videosunun seslendirme metni var. Yayına hazır mı diye denetle. Her maddeyi şu formatla yaz: [OK] / [UYARI] / [KRİTİK] etiketi, sonra kısa açıklama. Sorun yoksa sadece [OK] yaz.
{kanitBloku}
0. OLGU SINIRI — EN ÖNEMLİ MADDE. Kanıt katmanı yukarıda verildiyse metni CÜMLE CÜMLE tara ve şunları ara:
   a) ResearchArtifact'te supported/partially_supported bir claim'e dayanmayan tıbbi mekanizma, sayı, zamanlama, ilaç ifadesi, sonuç ya da nedensellik cümlesi. Kulağa ne kadar makul gelirse gelsin SINIR DIŞIDIR.
   b) partially_supported bir claim'in kesinmiş gibi yazılması (sınırı duyulmuyorsa ihlaldir).
   c) Artifact'lerde bulunmayan isimli vaka, yaş, süre ya da sonuç ("üç hafta içinde tansiyonu düzeldi") — bunlar uydurulmuştur.
   d) EvidencePack'te karşılığı olmayan kurum, dergi, çalışma ya da istatistik adı.
   Bulduğun her cümleyi ALINTILA ve neden sınır dışı olduğunu yaz. Bu maddede bulunan her ihlal [KRİTİK]'tir; tek bir tanesi bile metni DÜZELT'e götürür.
   Kanıt katmanı verilmemişse bu maddeye [UYARI] yaz: denetim yapılamadı.

1. YAZIM VE DİLBİLGİSİ: {dil} yazım hatası, dilbilgisi hatası, bozuk cümle var mı? Varsa hatalı ifadeyi ve doğrusunu yaz.
2. DİL SAFLIĞI: Metin baştan sona {dil} mı? Araya karışmış Türkçe, İngilizce ya da başka dilde kelime veya ifade var mı? Varsa tam olarak hangisi?
3. SESLENDİRME UYGUNLUĞU: Tire, uzun çizgi, yıldız, madde imi, tırnak işareti, emoji, sahne etiketi ya da köşeli parantez kalmış mı?
4. YOUTUBE POLİTİKASI: Politika ihlali riski taşıyan kelime, ifade ya da iddia var mı? Çocuktan söz ediliyor mu?
5. HİTAP TUTARLILIĞI: Metin baştan sona izleyiciye aynı biçimde mi sesleniyor? {dil} dilinde resmî ve samimi hitap ayrımı varsa (örn. Almancada du/Sie, Fransızcada tu/vous) ikisi karışmış mı? Tekil/çoğul hitap ya da anlatıcı kişisi (ben/biz) ortada değişiyor mu?
6. TEKRAR: Aynı cümle, fikir ya da anlatım gereksizce tekrar ediyor mu? Hangi bölümler?
7. MANTIK: Kendi içinde çelişen, tutarsız ya da saçma bir yer var mı?
8. AÇILIŞ GÜCÜ: İlk paragraf izleyiciyi tutacak kadar somut ve merak uyandırıcı mı?
10. TANRI'YA KORKU/KAYGI İSNADI: "God feared", "God was afraid", "God worried" gibi ifadeler var mı? Metin "lest…" diyorsa doğrusu "God guarded against / would not allow". Bulunursa KRİTİK (izleyici 2026-10-17'de Gideon videosunda yakaladı).
9. GÖRSEL POTANSİYELİ: Görselleştirilmesi en güçlü 3 sahne hangileri?

Metni yeniden yazma, sadece rapor ver. Raporun EN SONUNA şunu ekle — başka hiçbir şey yazma:
###KARAR: DEVAM### (eğer KRİTİK madde yoksa)
###KARAR: DÜZELT### (eğer en az bir KRİTİK madde varsa)

{senaryo}`
  }
};

// Etkin şablon metni: storage override varsa onu, yoksa varsayılanı döndür.
// KANAL DÜZEYİ yer tutucular MERKEZDEN dolduruluyor. Dil kanalın kimliği; her prompt'ta
// tekrar yazmak ve her çağrı yerinde tek tek geçirmek, başka bir kanala geçerken 13 ayrı
// yeri hatırlamak demekti. Ayarlardaki dil değişince tüm promptlar kendiliğinden uyuyor.
//
// hepsi() bunu YAPMIYOR: editörde ham şablon görünmeli ki operatör {dil} yer tutucusunu
// görsün ve isterse kendi override'ında sabit bir dil yazsın.
// Shorts kapanış cümlesi TEK kaynaktan: prompt da, metne ekleyen kod da buradan okur.
export function shortsKapanisCumlesi(f) {
  return String((f && f.shortsKapanis) || "").trim() || "The full explanation is on the channel.";
}
const kelimeSay = (t) => String(t || "").trim().split(/\s+/).filter(Boolean).length;

async function kanalDegerleri(ctx = null) {
  // Varsayılanlar format.js'ten okunuyor, burada TEKRARLANMIYOR: o dosya tam olarak
  // "iki adapter ayrı varsayılan tutunca biri eskide kalıyor" sorunu için yazılmıştı.
  const f = await format.formatOku(ctx);
  const personaBloku = f.personaAktif && String(f.persona || "").trim()
    ? `\n\nANLATICI KİMLİĞİ (SABİT — her videoda AYNI): Metinde kendini tanıtırken YALNIZCA "${f.persona}" adını kullan. Referans metinlerde geçen başka persona isimleri varsa onları ASLA kullanma — onlar başka kanallara ait kimliklerdir. Konu odağını metne göre ayarla; anlatıcının sabit kimliğini, adını, temel uzmanlığını ve deneyim ifadesini değiştirme. Bu bilgiler kanal profilinde yoksa uydurma.`
    : "";
  // Kanala özgü metinler ayarlardan gelir; her biri kendi başlığıyla sarılır. Boş alan
  // prompta HİÇBİR ŞEY eklemez — yarım kalmış bir başlık modele boş bölüm doldurtuyordu.
  const blok = (metin, baslik) =>
    metin && metin.trim() ? `${baslik}:\n${metin.trim()}\n\n` : "";
  const policyMetni = (id) => {
    const policies = ctx && ctx.policies && typeof ctx.policies === "object"
      ? ctx.policies
      : ctx && ctx.ayarlar && ctx.ayarlar.policies && typeof ctx.ayarlar.policies === "object"
        ? ctx.ayarlar.policies
        : null;
    const p = policies ? policies[id] : null;
    if (!p || typeof p !== "object") return "";
    return String(p.content || p.text || "").trim();
  };
  const policyBloku = (id, baslik) => blok(policyMetni(id), baslik || `KANAL POLICY — ${id}`);

  return {
    dil: f.dil,
    kelimeMin: f.kelimeMin,
    // Konu seçiminden gelir; seçim yoksa ya da karar "YOK" ise boş (yer tutucu asla ham kalmaz).
    gunlukKararBloku: gunlukKararBloku(ctx && ctx.secilenKonu),
    // Başlık adımı yayın geçmişinden hesaplar (steps/package-step.js); başka adımda boş.
    baslikOtoriteBloku: otoriteBloku(ctx && ctx.baslikOtorite, kurallariHazirla(f.baslikKurallari)),
    kelimeMax: f.kelimeMax,
    gorselAdet: f.gorselAdet,
    persona: f.persona,
    personaBloku,
    personaPolicyBloku: policyBloku("persona"),
    evidenceStandardPolicyBloku: policyBloku("evidence-standard"),
    scriptStylePolicyBloku: policyBloku("script-style"),
    scriptQcPolicyBloku: policyBloku("script-qc"),
    visualStylePolicyBloku: policyBloku("visual-style"),
    // Thumbnail kurallari ayri dosyada: tek dosyayken thumbnail karari video karelerini ureten
    // gorsel promptuna da giriyordu. Kanalda thumbnail-style yoksa baslik promptu eskisi gibi
    // visual-style alir (baska kanallarin davranisi degismez).
    thumbnailStylePolicyBloku: policyMetni("thumbnail-style")
      ? policyBloku("thumbnail-style")
      : policyBloku("visual-style"),
    contentTrackerPolicyBloku: policyBloku("content-tracker"),
    kanalStilBloku: blok(f.kanalStil, "KANAL NİŞİ VE STİL"),
    senaryoRegisterBloku: blok(f.senaryoRegister, "SENARYO REGISTER'I"),
    gorselStilBloku: blok(f.gorselStil, "GÖRSEL STİL (her karede geçerli)"),
    sahneTipleriBloku: f.sahneTipleriAktif ? blok(f.sahneTipleri, "SAHNE TİPLERİ VE SEÇİMİ") : "",
    sahneTipiEtiketBloku: f.sahneTipleriAktif ? "(TİP) " : "",
    sahneTipiKuralBloku: f.sahneTipleriAktif
      ? " (TİP) tek harf: sahne tipleri bölümünde tanımlı A/B/C... harflerinden biri."
      : " Sahne harfi yazma; prompt doğal etiket + kadrajla başlasın.",
    kapakFormuluBloku: blok(f.kapakFormulu, "KAPAK YAZISI KURALLARI") + kapakGecmisBloku(ctx && ctx.kapakGecmis),
    // Shorts. Kelime aralığı ve kapanış kanal ayarından; ayar yoksa genel varsayılan.
    shortsKelimeMin: Number(f.shortsKelimeMin) || 110,
    shortsKelimeMax: Number(f.shortsKelimeMax) || 140,
    shortsKapanis: shortsKapanisCumlesi(f),
    // Model gövdeyi yazar, kapanışı sistem ekler: gövde aralığı = toplam aralık − kapanış.
    shortsGovdeMin: Math.max(40, (Number(f.shortsKelimeMin) || 110) - kelimeSay(shortsKapanisCumlesi(f))),
    shortsGovdeMax: Math.max(50, (Number(f.shortsKelimeMax) || 140) - kelimeSay(shortsKapanisCumlesi(f))),
    // Ekran metni MEKANİĞİ burada, GÖRÜNÜŞÜ ayarda: konum rotasyonu ve "birebir kısa
    // alıntı" kuralı kanaldan kanala değişmez, yazının nereye/nasıl çizildiği değişir.
    ekranMetniBloku: f.ekranMetniAktif
      ? blok(f.ekranMetni, "EKRAN METNİ GÖRÜNÜMÜ") +
`ON-SCREEN TEXT — REQUIRED ON EVERY FRAME:
- Every frame carries the sentence being narrated at that moment, written INSIDE the image, drawn the way the EKRAN METNİ GÖRÜNÜMÜ section describes.
- LENGTH: 8-20 words, the sentence itself in ${f.dil} — not a summary, not an invented headline. Break it across 2-5 short horizontal lines stacked one under another, forming a narrow column the way someone writes on a board. The letters themselves always run left to right — never one letter under another.
- POSITION: the text column sits on ONE SIDE of the frame, usually the RIGHT, occupying roughly a third of the width; the drawing fills the rest. Move it to the left when the drawing reads better on the right. Do NOT place it as a banner across the top, and do NOT centre it over the artwork.
- KEEP THE BOTTOM STRIP EMPTY: the burned-in subtitle track sits bottom-centre at render time. Text written low collides with it and both become unreadable.
- EMPHASIS: the sentence is written in the primary chalk colour, with the ONE word that carries the point in the secondary colour — and optionally underlined. Emphasise one word per frame, never a whole line.
- The text column must never overlap a face or the focal object.
- Small caption labels naming drawn parts (an arrow with two or three words) are a separate, additional element and are always welcome.
- This is a SEPARATE thing from the sync anchor: the on-screen sentence is part of the image and goes to the image generator; the anchor after "‖" never does.

`
      : "",
    // Dikey (Shorts) iş: yatay varsayan her yerleşim tarifini ezer. Yatay işte boş.
    enBoyBloku: f.enBoy === "dikey"
      ? `VERTICAL FRAME — 9:16 (YouTube Shorts). This OVERRIDES every aspect ratio, layout, camera and text-position instruction above:
- Every frame is portrait 9:16. The style anchor says "vertical 9:16" instead of any other ratio or "16:9".
- Compose top to bottom: ONE focal subject filling the middle of the frame. No wide side-by-side layouts; a comparison is stacked top and bottom.
- On-screen text sits in the UPPER THIRD as 2-4 short stacked lines spanning the frame width — never in a side column.
- Keep the BOTTOM 30% free of text and key details: Shorts captions and app buttons cover it.

`
      : "",
    ekranMetniAlani: f.ekranMetniAktif
      ? `lettering reads "{ON-SCREEN TEXT}" with the word "{EMPHASIS WORD}" in the accent colour, placed on the {left/right} side of the board as short stacked lines`
      : `{if visual text is needed: lettering reads "{TEXT TO WRITE}"}`
  };
}

// Konu seçiminde belirlenen günlük kararı başlık promptuna taşır. Başlık adımı seçilen
// fikri görmüyordu: konu "günlük karar" çerçevesiyle seçilse bile başlık üretimi yalnız
// metne bakıp kararı kaybedebiliyordu. Karar yoksa ya da "YOK" ise blok BOŞ döner —
// uydurulmuş karar hiç karar olmamasından kötü (bkz. konu promptu EVERYDAY DECISION).
export function gunlukKararBloku(secim) {
  const ham = secim && typeof secim === "object" ? String(secim.gunlukKarar || "").trim() : "";
  if (!ham || /^(yok|none|n\/a)\b/i.test(ham) || /^[-–—\s]+$/.test(ham)) return "";
  const karar = ham.replace(/\s+/g, " ").slice(0, 300);
  return `GÜNLÜK KARAR — BU VİDEONUN ÇERÇEVESİ:
Konu seçiminde bu videonun, izleyicinin sıradan bir günde zaten verdiği şu kararı değiştirdiği belirlendi: "${karar}"
- 20 başlığın EN AZ YARISI bu kararla açılsın: izleyicinin kendi gününden tanıyacağı bir soru ya da eylem biçiminde. Mekanizma başlığa taşınmaz, videonun içinde kalır.
- Önce metne bak: bu karar metinde gerçekten işleniyor mu? Metin başka yere gittiyse kararı başlığa zorlama; o başlıkları diğer kurallarla yaz.
- Başlıktaki davranış vaadi (ne sıklıkla, ne zaman, ne kadar, bırakmalı mı) metnin desteklediği iddianın ötesine geçemez.

`;
}

export async function al(anahtar, ctx = null) {
  const a = ctx && ctx.ayarlar ? ctx.ayarlar : await state.ayarlar();
  const ov = ((ctx && ctx.promptlar) || a.promptlar || {})[anahtar];
  const ham = (typeof ov === "string" && ov.trim()) ? ov : ((VARSAYILAN[anahtar] || {}).metin || "");
  return doldur(ham, await kanalDegerleri(ctx));
}

// {token} yer tutucularını değerlerle doldur (regex değil, düz metin değişimi — güvenli).
export function doldur(sablon, degerler) {
  let s = String(sablon || "");
  for (const k in (degerler || {})) {
    s = s.split("{" + k + "}").join(degerler[k] == null ? "" : String(degerler[k]));
  }
  return s;
}

// Editör sayfası için: her şablonun ad/açıklama/varsayılan + geçerli (override ya da varsayılan) metni.
export async function hepsi() {
  const a = await state.ayarlar();
  const ov = a.promptlar || {};
  const out = {};
  for (const k in VARSAYILAN) {
    const v = VARSAYILAN[k];
    out[k] = {
      ad: v.ad, aciklama: v.aciklama, yerTutucular: v.yerTutucular,
      sira: v.sira || "", hedef: v.hedef || "", nezaman: v.nezaman || "",
      varsayilan: v.metin,
      metin: (typeof ov[k] === "string" && ov[k].trim()) ? ov[k] : v.metin,
      ozel: typeof ov[k] === "string" && ov[k].trim() && ov[k] !== v.metin
    };
  }
  return out;
}
