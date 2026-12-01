import { syncExternalAI, setExternalAIView } from "./external-ai-panel.js";
import * as gorseldb from "../lib/gorseldb.js";
import { flowProjeCoz } from "../lib/flow-url.js";
import * as promptlar from "../lib/promptlar.js";
import { BASLIK_SECIM_ADEDI, MONTAJ_DURUMLARI, ARTIFACT_YENILE_DURUM, ALTYAZI_PRESETLERI, ALTYAZI_ANIMASYONLARI, ALTYAZI_MODLARI, MEDYA_MODLARI, JOB_PATCH_ALANLARI } from "../lib/sozlesme.js";
import { REWIND_POLITIKASI, ekSahneEklenebilir, altyaziyaDonulebilir } from "../lib/rewind.js";
import { staleDurumu } from "../lib/artifact.js";
import * as saglayici from "../lib/saglayici.js";
import { kanalUygula, kanalBolumleri } from "../lib/ayarlar.js";
// Format varsayılanları TEK KAYNAKTAN. Ekran kendi kopyasını tuttuğu sürece kanal dili
// değiştiğinde burası eskide kalıyordu (bkz. lib/format.js).
import { VARSAYILAN as FORMAT_VARSAYILAN, kareSayisiHesapla } from "../lib/format.js";

const STEPS = [
  { key: "konu", label: "Konu", states: ["SIRADA", "KONU_BULMA", "ONAY_BEKLIYOR_KONU"] },
  { key: "research", label: "Araştırma", states: ["ARASTIRMA_YAPILIYOR"] },
  { key: "narrative", label: "Anlatı", states: ["ANLATI_HAZIRLANIYOR"] },
  { key: "senaryo", label: "Senaryo", states: ["SENARYO_YAZILIYOR"] },
  { key: "kalite", label: "Kalite", states: ["GEMINI_KONTROL", "GEMINI_ONAY_BEKLIYOR", "SENARYO_DUZELTILIYOR"] },
  { key: "paket", label: "Yayın paketi", states: ["BASLIK_VE_PAKET", "ONAY_BEKLIYOR_BASLIK"] },
  { key: "gorsel", label: "Görseller", states: ["GORSEL_PROMPT", "ONAY_BEKLIYOR_PROMPT", "MEDYA_PLAN", "FLOW_URETIM", "ONAY_BEKLIYOR_GORSEL", "GORSEL_DEGISTIRME", "EK_GORSEL_YAZILIYOR"] },
  { key: "ses", label: "Ses", states: ["SESLENDIRME", "ACIKLAMA_YAZILIYOR", "ONAY_BEKLIYOR_VIDEO"] },
  { key: "montaj", label: "Montaj", states: ["FFMPEG_MONTAJ", "TAMAM"] }
];

// Ücretli adımlar: UI'da onay dialog'u gösterilir.
const REWIND_MALIYET_UI = { SESLENDIRME: "tts", FLOW_URETIM: "flow" };

// Her pipeline adımı → geri dönülebilecek hedef(ler).
const ADIM_REWIND = {
  konu:    [{ hedef: "ONAY_BEKLIYOR_KONU",  etiket: "↩ Konuya dön" }],
  senaryo: [{ hedef: "SENARYO_YAZILIYOR",   etiket: "↩ Senaryoyu yenile" }],
  kalite:  [{ hedef: "GEMINI_KONTROL",      etiket: "↩ Kalite kontrolü" }],
  paket:   [{ hedef: "BASLIK_VE_PAKET",     etiket: "↩ Başlıkları yenile" }],
  gorsel:  [
    { hedef: "GORSEL_PROMPT", etiket: "↩ Promptları yenile" },
    { hedef: "FLOW_URETIM",   etiket: "↩ Görseli yeniden üret ⚠" },
  ],
  ses:     [{ hedef: "SESLENDIRME",   etiket: "↩ Sesi yenile ⚠" }],
  montaj:  [{ hedef: "FFMPEG_MONTAJ", etiket: "↩ Yeniden render" }],
};

const STATUS = {
  SIRADA: ["Sırada", "İş kuyruğa alındı"], KONU_BULMA: ["Konu aranıyor", "Claude kanal arşivini tarıyor"],
  ONAY_BEKLIYOR_KONU: ["Seçim bekliyor", "15 fikirden birini seç"],
  ARASTIRMA_YAPILIYOR: ["Araştırma yapılıyor", "Konu için kanıt ve belirsizlikler çıkarılıyor"],
  ANLATI_HAZIRLANIYOR: ["Anlatı hazırlanıyor", "Vaat, açı ve mekanizma planı kuruluyor"],
  SENARYO_YAZILIYOR: ["Senaryo yazılıyor", "Anlatı kuruluyor"],
  // Durum ADLARI şema göçü riski yüzünden GEMINI_* kaldı, ama kullanıcı metni
  // sağlayıcıya göre değişmeli: kaliteyi Claude yapıyorken "Gemini incelemesinde"
  // yazmak yalan olur. {saglayici} çalışma anında doldurulur (bkz. durumMetni).
  GEMINI_KONTROL: ["Kalite kontrolü", "{saglayici} editör incelemesinde"],
  GEMINI_ONAY_BEKLIYOR: ["Kalite bulguları", "Operatör kararı bekleniyor"],
  SENARYO_DUZELTILIYOR: ["Senaryo düzeltiliyor", "Claude editör notlarına göre yeniden yazıyor"],
  ONAY_BEKLIYOR_BASLIK: ["Başlık seçimi", "A/B testi için 3 başlık seç"],
  BASLIK_VE_PAKET: ["Başlık önerileri", "Claude 20 başlık + kapak yazısı hazırlıyor"],
  ACIKLAMA_YAZILIYOR: ["Açıklama yazılıyor", "Altyazıdan bölümlendirme çıkarılıyor"],
  GORSEL_PROMPT: ["Sahneler yazılıyor", "Storyboard promptları hazırlanıyor"], ONAY_BEKLIYOR_PROMPT: ["Prompt onayı", "Flow üretimi için onay bekliyor"],
  MEDYA_PLAN: ["Medya planı", "Sahne başına kaynak kararlaştırılıyor"],
  FLOW_URETIM: ["Görseller üretiliyor", "Flow kareleri sırayla hazırlıyor"], ONAY_BEKLIYOR_GORSEL: ["Görsel onayı", "Storyboard revizyonu bekliyor"], SESLENDIRME: ["Seslendiriliyor", "Anlatım ve altyazı hazırlanıyor"],
  ONAY_BEKLIYOR_VIDEO: ["Montaj onayı", "Storyboard son kontrolü bekliyor"], FFMPEG_MONTAJ: ["Montaj", "CapCut projesi kuruluyor"],
  GORSEL_DEGISTIRME: ["Görsel yenileniyor", "Flow tek kare üretiyor (kredi harcar)"],
  EK_GORSEL_YAZILIYOR: ["Sahneler ekleniyor", "Claude yeni görsel promptları yazıyor"],
  TAMAM: ["Yayın hazır", "MP4 başarıyla oluşturuldu"], HATA: ["Akış durdu", "Müdahale gerekiyor"], IPTAL: ["İptal", "İş durduruldu"]
};

// Durum adı iki motorda da FFMPEG_MONTAJ (şema göçü riski alınmadı) ama ekranda öyle
// görünmesi yanlış bilgi: CapCut turunda operatör "ffmpeg'e attı" diye okudu. Etiket
// motora ve aşamaya göre konuşur; durum adı depoda aynı kalır.
//
// export_bekliyor özellikle önemli: orada akış BEKLEMİYOR, İŞ OPERATÖRDE. "Render alınıyor"
// yazmak, kullanıcıyı hiç gelmeyecek bir sonucu beklerken oturtuyordu.
const CAPCUT_ASAMA_METNI = {
  hazirlik: ["Proje hazırlanıyor", "CapCut draft'ı kuruluyor"],
  medya_yukleniyor: ["Medya yükleniyor", "Görseller ve ses CapCut'a taşınıyor"],
  export_bekliyor: ["CapCut'ta Export bekleniyor", "Projeyi aç ve 1080p/30fps export et — çıktı kendiliğinden yakalanır"],
  cikti_yaziliyor: ["Export yazılıyor", "CapCut dosyayı diske yazıyor"],
};
function durumMetni(job) {
  if (job.external_ai && job.external_ai_wait) return ["AI cevabı bekliyor", "AI Stüdyo veya MCP üzerinden cevap gönder."];
  if (job.durum === "TAMAM" && job.elle_bitirildi) {
    const asama = (STATUS[job.elle_bitirildi.durum] || [job.elle_bitirildi.durum])[0];
    return ["Elle bitirildi", `${asama} aşamasında operatör bitirdi — kalan adımlar atlandı`];
  }
  const temel = STATUS[job.durum] || [job.durum, "Akış devam ediyor"];
  if (job.durum !== "FFMPEG_MONTAJ") return job.external_ai ? temel.map(x => String(x).replace(/Claude/g, "Dış AI").replace("{saglayici}", "Dış AI")) : temel;
  if (job.render_motoru === "capcut") return CAPCUT_ASAMA_METNI[job.render_asama] || ["CapCut montajı", "Proje hazırlanıyor"];
  return ["Montaj", "CapCut projesi kuruluyor"];
}

const $ = (id) => document.getElementById(id);

// Görsel üretiminde neredeyiz: flow_index işlenen prompt sayısı. Ekranda ÜÇ yerde aynı
// metin (kuyruk satırı, durum kartı, storyboard başlığı) — yüzde tek başına "kaçta" demiyordu.
function gorselIlerleme(job) {
  const n = (job.gorsel_promptlar || []).length;
  if (!n) return null;
  const uretilen = Math.min(n, Number(job.flow_index) || 0);
  if (job.durum === "FLOW_URETIM") return { uretilen, n, metin: `${uretilen}/${n} kare üretildi · %${Math.round((uretilen / n) * 100)}` };
  if (job.durum === "GORSEL_DEGISTIRME") {
    const sirada = Array.isArray(job.gorsel_degistir_kuyruk) ? job.gorsel_degistir_kuyruk.length : 1;
    const yenilenen = ((job.gorsel_degistir_sonuc || {}).yenilenen || []).length;
    return { uretilen, n, metin: sirada + yenilenen > 1
      ? `${yenilenen}/${sirada + yenilenen} kare yeniden üretildi · sıradaki ${(Number(job.gorsel_degistir_idx) || 0) + 1}. kare`
      : `${(Number(job.gorsel_degistir_idx) || 0) + 1}. kare yeniden üretiliyor (${uretilen}/${n})` };
  }
  if (job.durum === "EK_GORSEL_YAZILIYOR") return { uretilen, n, metin: `${uretilen}/${n} üretildi · yeni sahneler yazılıyor` };
  return { uretilen, n, metin: null };
}
let jobs = [];
let selectedId = null;
let objectUrls = [];
let renderToken = 0;
let toastTimer;
let activeView = "home";
let logFiltre = "";
// İçerik bölümü varsayılan AÇIK (başlık/açıklama en çok bakılan yer); daraltma hatırlanır.
let contentOpen = (() => { try { return localStorage.getItem("ytp.contentOpen") !== "0"; } catch (e) { return true; } })();
// Storyboard 200+ karede sayfayı kilometrelerce uzatıyordu: varsayılan kısa görünüm.
const STORYBOARD_KISA = 12;
let storyboardAcik = false;
// Kanalın varsayılan altyazı stili (format.altyaziVarsayilan). Seçim yapılmamış işte taslak buradan
// başlar: eskiden "classic" (açık) başlıyordu ve altyazısız yayınlayan kanalda onay altyazılı gidiyordu.
let kanalAltyaziVarsayilan = null;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/'/g, "&#39;");
}

function toast(message, error = false) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").className = "toast show" + (error ? " error" : "");
  // Hata mesajları uzun ve önemli: 3 sn'de kaybolunca okunamıyordu.
  toastTimer = setTimeout(() => $("toast").className = "toast", error ? 7000 : 3200);
}

const iki = (n) => String(n).padStart(2, "0");

// Proje kimliğini yapıştırılan adresten çıkarır (Claude ve Flow aynı işlevi kullanır).
// ADRES BİÇİMİ DEĞİŞEN BİR ŞEY: Flow `labs.google/fx/tools/flow/project/<id>` altından
// `flow.google.com/project/<id>` adresine taşındı. Kural bu yüzden iki kademeli — önce
// "project/<uuid>", tutmazsa metindeki ilk uuid. Böylece operatör ister tam adresi ister
// çıplak kimliği yapıştırsın çalışır; yol bir daha değişse de kimlik yakalanır. Boş dönmek
// SESSİZ bir tuzaktı: adaptör "proje seçilmedi" diyor, oysa operatör adresi girmişti.
// (İki ekranda birebir aynı olması test/ayarlar.test.js'te denetleniyor.)
function projeUuidCikar(url) {
  const s = String(url || "");
  const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  return (s.match(new RegExp("project/(" + uuid.source + ")", "i")) || [])[1] || (s.match(uuid) || [])[0] || "";
}

let formatKareUst = null;
function formatOzetGuncelle() {
  const kelime = Number($("kelimeMin").value) || 3400;
  const sabit = Number($("gorselAdet").value) || FORMAT_VARSAYILAN.gorselAdet;
  const oran = Number($("kelimeBasinaKare")?.value) || FORMAT_VARSAYILAN.kelimeBasinaKare;
  const otomatik = $("gorselOtomatik")?.checked === true;
  // Akışın kullandığı formülün AYNISI (lib/format.js): eskiden burada 120 tavanı vardı, akış ise
  // 180'e (ya da profildeki kareUst'e) kadar gidiyordu — 4421 kelimede ekran 120, akış 201 dedi.
  const gorsel = otomatik ? kareSayisiHesapla(kelime, { kelimeBasinaKare: oran, gorselAdet: sabit, kareUst: formatKareUst }) : sabit;
  const dakika = kelime / 140;
  const sahneSn = Math.round((dakika * 60) / Math.max(1, gorsel));
  $("formatOzet").textContent = `≈ ${Math.round(dakika)} dk video · ${otomatik ? "sistem" : "sabit"} ${gorsel} görsel · her görsel ~${sahneSn} sn ekranda · ~${Math.round(kelime * 5.9 / 1000)}k TTS kredi`;
}

function setView(view) {
  activeView = view;
  $("emptyState").hidden = true;
  $("dashboard").hidden = view !== "home" || !jobs.length;
  $("settingsView").hidden = view !== "settings";
  $("promptsView").hidden = view !== "prompts";
  setExternalAIView(view === "external-ai");
  document.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  if (view === "settings") { ayarlariYukle(); kanalListesiYukle(); }
  if (view === "prompts") promptEkraniYukle();
  if (view === "home" && !jobs.length) $("emptyState").hidden = false;
}

function stageIndex(job) {
  if (job.durum === "HATA") {
    const found = STEPS.findIndex((s) => s.states.includes(job.hata_durum));
    return found < 0 ? 0 : found;
  }
  const found = STEPS.findIndex((s) => s.states.includes(job.durum));
  return found < 0 ? 0 : found;
}

function progress(job) {
  if (job.durum === "TAMAM") return 100;
  const base = stageIndex(job) / STEPS.length;
  let inside = .35;
  if (job.durum === "FLOW_URETIM" && (job.gorsel_promptlar || []).length) inside = (job.flow_index || 0) / job.gorsel_promptlar.length;
  return Math.max(3, Math.min(98, Math.round((base + inside / STEPS.length) * 100)));
}

function jobDot(job) {
  if (job.durum === "TAMAM") return "ok";
  if (job.durum === "HATA") return "err";
  if (job.durum === "IPTAL") return "";
  return "run";
}

// EXPORT KUYRUĞU. CapCut yolunda akış işi bitiremiyor: operatör Export'a basana kadar
// bekliyor. Tek iş akıtılırken bu belli oluyordu ama iki iş aynı anda beklediğinde hangi
// CapCut projesinin hangi videoya ait olduğunu ayırt etmenin yolu yoktu — proje adları
// eskiden hash'ti, şimdi başlıktan türese de listeyi görmek gerekiyor.
function sureMetni(ms) {
  const dk = Math.max(0, Math.round(ms / 60000));
  if (dk < 60) return dk + " dk";
  const sa = Math.floor(dk / 60);
  return sa + " sa " + (dk % 60) + " dk";
}

function renderExportKuyrugu() {
  const kart = $("exportKuyrukCard");
  if (!kart) return;
  const bekleyen = jobs.filter((j) => j.render_motoru === "capcut" && j.render_asama && j.render_asama !== "tamam");
  kart.hidden = bekleyen.length === 0;
  if (!bekleyen.length) return;

  const exportBekleyen = bekleyen.filter((j) => j.render_asama === "export_bekliyor").length;
  $("exportKuyrukOzet").textContent = exportBekleyen
    ? `${exportBekleyen} iş Export bekliyor`
    : "hazırlanıyor";

  $("exportKuyrukListe").innerHTML = bekleyen.map((job) => {
    const ad = job.baslik || job.konu || job.id.slice(-10);
    const asama = (CAPCUT_ASAMA_METNI[job.render_asama] || ["Hazırlanıyor"])[0];
    const bekleme = job.guncellendi ? sureMetni(Date.now() - new Date(job.guncellendi).getTime()) : "";
    return `<li class="export-satir">
      <span class="baslik">${escapeHtml(ad)}<br><span class="proje">${escapeHtml(job.capcut_proje || "—")}</span></span>
      <span class="asama">${escapeHtml(asama)}</span>
      <span class="sure">${escapeHtml(bekleme)}</span>
      <button class="quiet-button" data-kopyala="${escapeHtml(job.capcut_proje || "")}">Adı kopyala</button>
    </li>`;
  }).join("");
}

function renderJobs() {
  $("jobCount").textContent = String(jobs.length).padStart(2, "0");
  $("jobList").innerHTML = jobs.map((job, i) => {
    const label = job.baslik || job.konu || (job.konu_onerileri ? "Konu seçimi bekliyor" : "Yeni yayın");
    return `<button class="job-item ${job.id === selectedId ? "active" : ""}" data-job="${escapeHtml(job.id)}">
      <span class="job-num">${String(i + 1).padStart(2, "0")}</span><span><span class="job-name">${escapeHtml(label)}</span>
      <span class="job-meta"><i class="job-dot ${jobDot(job)}"></i>${escapeHtml(String(durumMetni(job)[0]).replace("{saglayici}", "").trim())} · ${gorselIlerleme(job)?.metin ? `<span class="job-ilerleme">${gorselIlerleme(job).uretilen}/${gorselIlerleme(job).n}</span>` : `%${progress(job)}`}</span></span></button>`;
  }).join("");
  $("jobList").querySelectorAll("[data-job]").forEach((el) => el.addEventListener("click", () => { selectedId = el.dataset.job; render(); }));
  // Kuyruk SEÇİLİ işten bağımsız: hiç iş seçili değilken de doğru görünmeli, çünkü
  // operatörün sıradaki işi tam olarak burada yazıyor.
  renderExportKuyrugu();
}

function renderLogs(loglar) {
  const tumLoglar = loglar || [];
  const asamalar = [...new Set(tumLoglar.map((k) => k.asama).filter(Boolean))];
  const son = tumLoglar.filter((k) => !logFiltre || k.asama === logFiltre).slice(-90).reverse();
  const listeHtml = son.length ? son.map((k) => {
    const d = new Date(k.zaman || Date.now());
    const saat = `${iki(d.getHours())}:${iki(d.getMinutes())}`;
    const level = escapeHtml(k.seviye || "bilgi");
    return `<li><span class="time">${saat}</span><span class="step">${escapeHtml(k.asama || "")}</span><span>${escapeHtml(k.mesaj || "")}</span><span class="level ${level}">${level}</span></li>`;
  }).join("") : `<li><span class="time">—</span><span class="step">log</span><span>${logFiltre ? "Bu aşamada kayıt yok." : "Henüz kayıt yok."}</span><span class="level">—</span></li>`;

  [
    { filtreler: $("logFiltreler"), liste: $("logList") },
    { filtreler: $("emptyLogFiltreler"), liste: $("emptyLogList") },
  ].forEach(({ filtreler, liste }) => {
    if (filtreler) {
      filtreler.innerHTML = `<button class="log-filt${logFiltre === "" ? " aktif" : ""}" data-filt="">Tümü</button>` +
        asamalar.map((a) => `<button class="log-filt${logFiltre === a ? " aktif" : ""}" data-filt="${escapeHtml(a)}">${escapeHtml(a.replace(/_/g, " "))}</button>`).join("");
      filtreler.querySelectorAll("[data-filt]").forEach((btn) => {
        btn.addEventListener("click", () => { logFiltre = btn.dataset.filt; renderLogs(tumLoglar); });
      });
    }
    if (liste) liste.innerHTML = listeHtml;
  });
}

function renderPipeline(job) {
  const active = stageIndex(job);
  $("pipeline").innerHTML = STEPS.map((step, i) => {
    const done = i < active || job.durum === "TAMAM";
    const aktif = i === active && job.durum !== "TAMAM";
    // Prompt onayında görsel adımı henüz "bitmiş" sayılmıyor ama promptlar bozuk gelmiş
    // olabilir (ölçüldü 2026-10-02: 272 karelik İspanyolca işte biçim, stil ve çapa yoktu).
    // Onay beklerken yalnızca "Promptları yenile" sunulur; Flow'a ileri sarma sunulmaz.
    const secenekler = done ? (ADIM_REWIND[step.key] || [])
      : (aktif && job.durum === "ONAY_BEKLIYOR_PROMPT" && step.key === "gorsel")
        ? (ADIM_REWIND.gorsel || []).filter((r) => r.hedef === "GORSEL_PROMPT")
        : [];
    const rewindHtml = secenekler.map((r) => {
      const paid = (REWIND_MALIYET_UI[r.hedef] || "yok") !== "yok";
      return `<button class="pipe-rewind${paid ? " paid" : ""}" data-rewind="${escapeHtml(r.hedef)}">${escapeHtml(r.etiket)}</button>`;
    }).join("");
    const ilerleme = aktif && step.key === "gorsel" && gorselIlerleme(job)?.metin ? ` ${gorselIlerleme(job).uretilen}/${gorselIlerleme(job).n}` : "";
    return `<div class="pipe-step ${done ? "done" : ""} ${aktif ? "active" : ""}"><span>${String(i + 1).padStart(2, "0")}</span><b>${step.label}${ilerleme}</b>${rewindHtml}</div>`;
  }).join("");

  $("pipeline").querySelectorAll("[data-rewind]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const hedef = btn.dataset.rewind;
      const maliyet = REWIND_MALIYET_UI[hedef] || "yok";
      if (maliyet === "flow" && !confirm("Bu adım yeni Flow görsel kredisi harcar. Mevcut görseller korunur.\nDevam etmek istiyor musun?")) return;
      if (maliyet === "tts" && !confirm("Bu adım yeni TTS seslendirme kredisi harcar.\nDevam etmek istiyor musun?")) return;
      await action({ tip: "adimaDon", id: selectedId, hedef }, `${hedef} adımına döndü.`);
    });
  });
}

function renderIdeas(job) {
  const ideas = job.konu_onerileri || [];
  // Yalnızca konu seçimi beklenirken göster: konu_onerileri işte kalıcı olduğu için panel
  // eskiden akışın sonuna kadar ekranda duruyor, seçim yapılmış işte de tıklanabiliyordu.
  $("ideasSection").hidden = !ideas.length || job.durum !== "ONAY_BEKLIYOR_KONU";
  if ($("ideasSection").hidden) return;
  // Kategori rozeti: BENZER / FARKLI / VIRAL. Eski işlerde kategori yoksa sadece numara yazılır.
  const KATEGORI_ETIKET = { benzer: "BENZER", farkli: "ÇİZGİ DIŞI", viral: "VİRAL · FOMO" };
  $("ideaGrid").innerHTML = ideas.map((idea, i) => {
    const baslik = typeof idea === "string" ? idea : idea.baslik;
    const aciklama = typeof idea === "object" && idea.aciklama ? idea.aciklama : "";
    const detaylar = typeof idea === "object" ? [
      idea.wrongTarget ? `<small><b>Yanlış hedef:</b> ${escapeHtml(idea.wrongTarget)}</small>` : "",
      idea.heroMechanism ? `<small><b>Mekanizma:</b> ${escapeHtml(idea.heroMechanism)}</small>` : "",
      idea.viewerPayoff ? `<small><b>Kazanım:</b> ${escapeHtml(idea.viewerPayoff)}</small>` : "",
      idea.closestPrior ? `<small><b>Yakın referans:</b> ${escapeHtml(idea.closestPrior)}</small>` : "",
      idea.novelty ? `<small><b>Yenilik:</b> ${escapeHtml(idea.novelty)}</small>` : "",
      idea.kanitUygunlugu ? `<small><b>Kanıt uygunluğu:</b> ${escapeHtml(idea.kanitUygunlugu)}</small>` : "",
      idea.gunlukKarar ? `<small><b>Günlük karar:</b> ${escapeHtml(idea.gunlukKarar)}</small>` : "",
    ].filter(Boolean).join("") : "";
    const kategori = typeof idea === "object" ? idea.kategori : null;
    const selected = job.secilen_konu && (job.secilen_konu.baslik || job.secilen_konu) === baslik;
    const gorunenBaslik = aciklama || baslik;
    const altyazi = aciklama ? `<small class="idea-de">${escapeHtml(baslik)}</small>` : "";
    const rozet = KATEGORI_ETIKET[kategori] || `FİKİR ${String(i + 1).padStart(2, "0")}`;
    return `<button class="idea-card ${selected ? "selected" : ""} ${kategori ? "kat-" + kategori : ""}" data-idea="${i}"><span class="idea-no">${rozet}</span><strong>${escapeHtml(gorunenBaslik)}</strong>${altyazi}${detaylar}<small>${selected ? "SEÇİLDİ" : "SEÇMEK İÇİN TIKLA →"}</small></button>`;
  }).join("");
  $("ideaGrid").querySelectorAll("[data-idea]").forEach((el) => el.addEventListener("click", async () => {
    if (!confirm("Bu konu seçilsin ve senaryo üretimi başlasın mı?")) return;
    await action({ tip: "konuSec", id: job.id, indeks: Number(el.dataset.idea) }, "Konu seçildi; senaryo kuyruğu başladı.");
  }));
}

// Başlık seçimi: Claude öneri üretir, operatör A/B testi için TAM 3 tanesini seçer.
// Seçim sırası anlamlıdır — ilk seçilen A, ikinci B, üçüncü C olur.
//
// Seçim modül kapsamında tutulur, DOM'da değil: dashboard her storage değişiminde yeniden
// çiziliyor ve DOM'da tutulan seçim her çizimde silinirdi.
let baslikSecim = { jobId: null, indeksler: [] };
let geminiRaporAcik = false;

function baslikOnayDurumu() {
  const btn = $("baslikOnayla");
  if (!btn) return;
  const n = baslikSecim.indeksler.length;
  btn.disabled = n !== BASLIK_SECIM_ADEDI;
  btn.textContent = `Seç ve devam et (${n}/${BASLIK_SECIM_ADEDI})`;
}

// Başlık önerisi artık nesne: { baslikDe, baslikEn, kapaklar:[{de,en}], kaynak }.
// Eski işlerde düz string kalmış olabilir — ekran ikisini de okuyabilmeli.
function baslikMetni(b) {
  return typeof b === "string" ? b : String((b && b.baslikDe) || "");
}

// Kapak yazılarını "DE (EN)" satırları olarak yazdırır; yoksa boş döner.
// Başlık kural kontrolü (lib/baslik-kontrol.js). "yasak" kırmızı, "uyari" sarı. Seçimi
// ENGELLEMEZ — son karar operatörün — ama kural dışı öneri gözden kaçmasın.
function kontrolSatiri(b) {
  const k = b && b.kontrol;
  if (!k) return "";
  const rozet = `<span class="baslik-kalip">${escapeHtml(k.kalip === "-" ? "çerçevesiz" : k.kalip)} · kapak ${k.kapakKelime} kelime</span>`;
  const uyarilar = (k.uyarilar || []).map((u) =>
    `<span class="baslik-uyari ${u.seviye === "yasak" ? "yasak" : ""}">${escapeHtml(u.mesaj)}</span>`).join("");
  return `<span class="baslik-kontrol">${rozet}${uyarilar}</span>`;
}

function kapakSatirlari(b) {
  const kapaklar = (b && b.kapaklar) || [];
  if (!kapaklar.length) return "";
  return `<span class="baslik-kapaklar">` + kapaklar.map((k, ki) =>
    `<em>Kapak ${ki + 1}: ${escapeHtml(k.de || "")}${k.en ? ` <i>(${escapeHtml(k.en)})</i>` : ""}</em>`
  ).join("") + `</span>`;
}

// --- Senaryo düzenleme ---------------------------------------------------
// Taslak modül kapsamında tutulur, DOM'da değil: dashboard her storage değişiminde yeniden
// çiziliyor. Metin doğrudan textarea'dan okunsaydı, arka planda bir adım ilerlediği anda
// (ör. log yazımı) kullanıcının yazdıkları silinirdi — başlık seçiminde yaşanan hatanın aynısı.
let senaryoTaslak = { jobId: null, metin: null };

// Senaryodan sonra üretilen ve metin değişince geçersizleşen adımlar.
// jobPatch zaten artifact.invalidate ile bunları stale işaretliyor; buradaki uyarı
// kullanıcıya BEDELİ önceden söylemek için — ses yeniden üretmek kredi harcar.
const SENARYO_SONRASI = {
  ses: "Ses zaten üretilmiş — metni kaydedersen mevcut seslendirme metinle uyumsuz kalır. Yeni ses üretmek KREDİ harcar.",
  gorselPromptlar: "Görsel promptları bu metinden yazılmıştı — kaydedince eskimiş sayılacaklar.",
  gemini: "Kalite raporu bu metne aitti — kaydedince eskimiş sayılacak."
};

function senaryoUyariMetni(job) {
  if (job.ses_task_id || job.altyazi_srt) return SENARYO_SONRASI.ses;
  if ((job.gorsel_promptlar || []).length) return SENARYO_SONRASI.gorselPromptlar;
  if (job.gemini_notu) return SENARYO_SONRASI.gemini;
  return null;
}

function renderSenaryo(job) {
  const sec = $("senaryoSection");
  if (!sec) return;
  const kayitli = String(job.senaryo || "");
  sec.hidden = !kayitli;
  if (sec.hidden) { senaryoTaslak = { jobId: null, metin: null }; return; }

  const alan = $("senaryoAlan");
  // İş değiştiyse taslağı düşür — başka bir yayının metni taşınmasın.
  if (senaryoTaslak.jobId !== job.id) senaryoTaslak = { jobId: job.id, metin: null };
  // Gösterilecek metin: taslak varsa o, yoksa kayıtlı olan.
  const mevcut = senaryoTaslak.metin === null ? kayitli : senaryoTaslak.metin;
  // Yazarken bu bir no-op'tur (input handler ikisini eşit tutuyor), dolayısıyla imleç kaymaz.
  // Yalnızca dışarıdan bir değişiklik olduğunda ya da başarısız kayıttan sonra taslak geri
  // yüklenirken gerçekten yazar.
  if (alan.value !== mevcut) alan.value = mevcut;

  const kirli = mevcut !== kayitli;
  const kelime = mevcut.trim() ? mevcut.trim().split(/\s+/).length : 0;
  $("senaryoSayac").textContent = `${kelime.toLocaleString("tr-TR")} kelime${kirli ? " · kaydedilmedi" : ""}`;
  $("senaryoSayac").classList.toggle("kirli", kirli);
  $("senaryoKaydet").disabled = !kirli;
  $("senaryoGeriAl").hidden = !kirli;

  const uyari = kirli ? senaryoUyariMetni(job) : null;
  $("senaryoUyari").hidden = !uyari;
  if (uyari) $("senaryoUyari").textContent = uyari;
}

// Kapak görselleri (Flow). Blob URL'leri ayrı tutulur: storyboard yeniden çizilince iptal edilmesin.
let kapakUrls = [];
let kapakCizim = 0;
let kapakSonImza = "";
async function renderKapaklar(job) {
  const panel = $("kapakPanel");
  if (!panel) return;
  const paketler = Array.isArray(job.baslik_paketleri) ? job.baslik_paketleri : [];
  panel.hidden = !paketler.length;
  if (!paketler.length) return;
  const ku = job.kapak_uretim || {};
  const durumMetni = {
    uretiliyor: "Flow'da üretiliyor… (sonuç gelmediyse Flow projesine bak)",
    indirme_bekliyor: "Üretildi, indirilemedi — tekrar basınca yalnız indirilir (kredi harcamaz)",
    tamam: `Hazır: son üretimde ${ku.adet || 0} kapak`,
    hata: "Hata: " + String(ku.hata || "").slice(0, 160),
  }[ku.durum] || "Her A/B/C paketi için bir kapak üretilir (Flow kredisi harcar).";
  $("kapakDurum").textContent = durumMetni;
  $("kapakUret").textContent = ku.durum === "indirme_bekliyor" ? "Kapakları indir" : ku.durum === "tamam" ? "Yeni kapak seti üret" : "Kapakları Flow'da üret";
  // Kapak kayıtları yalnız üretim durumu değişince yeniden okunur (storyboard ile aynı gerekçe).
  const imza = JSON.stringify([job.id, ku]);
  if (imza === kapakSonImza && kapakUrls.length) return;
  const cizim = ++kapakCizim;
  let kayitlar = [];
  try { kayitlar = await gorseldb.kapaklar(job.id); } catch (e) { console.warn(e); }
  if (cizim !== kapakCizim) return;
  kapakSonImza = imza;
  kapakUrls.forEach(URL.revokeObjectURL);
  kapakUrls = kayitlar.map((k) => URL.createObjectURL(k.blob));
  $("kapakGrid").innerHTML = kayitlar.slice().reverse().map((k, ri) => {
    const i = kayitlar.length - 1 - ri;
    const harf = ["A", "B", "C"][k.paket] || "?";
    const uzanti = /png/.test(k.mime || "") ? "png" : "jpg";
    return `<figure class="kapak-kart">
      <img src="${kapakUrls[i]}" alt="Kapak ${harf}">
      <figcaption>${harf} · üretim ${escapeHtml(String(k.uretim ?? "?"))}
        <a href="${kapakUrls[i]}" download="kapak-${escapeHtml(job.id)}-${harf}-${k.sira}.${uzanti}">indir</a></figcaption>
    </figure>`;
  }).join("");
}

function renderShorts(job) {
  const sec = $("shortsSection");
  if (!sec) return;
  const taslak = job.shorts_taslaklari;
  sec.hidden = !(job.durum === "TAMAM" || taslak);
  if (sec.hidden) return;
  const yaziliyor = job.shorts_yaziliyor && Date.now() - Number(job.shorts_yaziliyor) < 10 * 60 * 1000;
  $("shortsYaz").disabled = !!yaziliyor || job.durum !== "TAMAM";
  $("shortsYaz").textContent = taslak ? "Yeniden yaz" : "Shorts metinlerini yaz";
  $("shortsDurum").textContent = yaziliyor ? "Metinler yazılıyor…"
    : job.shorts_hata ? "Hata: " + job.shorts_hata
    : taslak ? `${taslak.liste.length} taslak · ${taslak.aralik[0]}-${taslak.aralik[1]} kelime hedefi · ${new Date(taslak.olusturuldu).toLocaleString("tr-TR")}`
    : "Uzun videonun metninden kendi başına anlaşılan kısa metinler çıkarılır. Kredi harcamaz.";
  const liste = (taslak && taslak.liste) || [];
  const cocuklar = jobs.filter((x) => x.ana_is_id === job.id && x.tur === "shorts");
  $("shortsGrid").innerHTML = liste.map((x, i) => {
    const cocuk = cocuklar.find((c) => c.shorts_sira === i && c.durum !== "IPTAL");
    const durum = cocuk ? `<small>İş: ${escapeHtml(cocuk.durum)}</small>` : `<button class="replace-button shorts-ac" data-shorts-sira="${i}">Bu Shorts'u üret</button>`;
    return `<article class="shorts-kart">
    <span class="baslik-no">SHORTS ${i + 1}</span>
    <strong>${escapeHtml(x.baslik || "(başlık yok)")}</strong>
    <p>${escapeHtml(x.metin)}</p>
    <small class="${x.araliktaMi ? "" : "shorts-uyari"}">${x.kelime} kelime · ~${Math.round(x.kelime / 2.5)} sn${x.araliktaMi ? "" : " · aralık dışında"}</small>
    ${x.denetim === "duzeltildi" ? `<small>Denetim düzeltti: ${escapeHtml(x.denetimNotu || "")}</small>`
      : x.denetim === "yapilamadi" ? `<small class="shorts-uyari">Denetim yapılamadı — metni uzun metinle elle karşılaştır${x.denetimNotu ? " (" + escapeHtml(x.denetimNotu) + ")" : ""}</small>`
      : x.denetim === "temiz" ? `<small>Denetim: temiz</small>` : ""}
    ${x.kaynak ? `<small>Kaynak: “${escapeHtml(x.kaynak)}”</small>` : ""}
    ${durum}
  </article>`;
  }).join("");
  $("shortsGrid").querySelectorAll("[data-shorts-sira]").forEach((el) => {
    el.addEventListener("click", () => {
      const sira = Number(el.dataset.shortsSira);
      if (!window.confirm(`Shorts ${sira + 1} için dikey video işi açılacak. Görsel promptları yazılır; Flow ve ses kredisi onay kapılarından sonra harcanır. Devam?`)) return;
      action({ tip: "shortsIsAc", id: job.id, sira }, "Shorts işi açıldı; iş listesinde görünür.");
    });
  });
}

function renderBaslikler(job) {
  const sec = $("baslikSection");
  if (!sec) return;
  const bekliyor = job.durum === "ONAY_BEKLIYOR_BASLIK";
  const secilenler = (job.secilen_basliklar || []).filter(Boolean);
  const paketler = Array.isArray(job.baslik_paketleri) ? job.baslik_paketleri : [];
  // Kalıcı görünüm paketlerden okunur; paket yoksa (henüz kurulmadıysa) seçimden.
  const kalici = paketler.length
    ? paketler.map((p) => ({ baslikDe: p.baslik, baslikEn: p.baslikEn, kapaklar: [{ de: p.kapakYazisi, en: p.kapakYazisiEn }, { de: p.kapakYazisi2, en: p.kapakYazisi2En }].filter((k) => k.de) }))
    : secilenler;
  const gorunur = bekliyor || kalici.length;
  sec.hidden = !gorunur;
  renderKapaklar(job);
  renderShorts(job);
  if (!gorunur) return;

  const baslikEl = sec.querySelector(".section-title h2");
  const onayBtn = $("baslikOnayla");
  if (baslikEl) baslikEl.textContent = bekliyor ? "A/B testi için 3 başlık seç" : "Seçilen A/B/C başlıklar";
  if (onayBtn) onayBtn.hidden = !bekliyor;

  if (!bekliyor) {
    $("baslikGrid").innerHTML = kalici.map((b, i) => {
      const de = baslikMetni(b);
      return `<article class="baslik-card selected readonly">
      <span class="baslik-no">SEÇİM ${["A", "B", "C"][i] || i + 1}</span>
      <strong>${escapeHtml(de)}</strong>
      ${b && b.baslikEn ? `<span class="baslik-en">${escapeHtml(b.baslikEn)}</span>` : ""}
      ${kapakSatirlari(b)}
      <small>${de.length} karakter · seçili başlık</small>
    </article>`;
    }).join("");
    return;
  }

  // Background BASLIK_VE_PAKET adımında baslik_onerileri yazar.
  const secenekler = (job.baslik_onerileri || []).filter(Boolean);
  if (baslikSecim.jobId !== job.id) baslikSecim = { jobId: job.id, indeksler: [] };
  // Öneriler yenilenirse (yeniden üretim) sınır dışı kalan seçimleri düşür.
  baslikSecim.indeksler = baslikSecim.indeksler.filter((i) => i < secenekler.length);

  if (!secenekler.length) {
    $("baslikGrid").innerHTML = `<p class="baslik-bos">Başlık önerileri henüz üretilmedi. Akış ilerleyince seçenekler burada görünecek.</p>`;
    baslikOnayDurumu();
    return;
  }

  $("baslikGrid").innerHTML = secenekler.map((b, i) => {
    const sira = baslikSecim.indeksler.indexOf(i);
    const secili = sira >= 0;
    const de = baslikMetni(b);
    const kaynak = b && b.kaynak === "ozgun" ? "ÖZGÜN" : "PROJE";
    const etiket = secili ? `SEÇİM ${["A", "B", "C"][sira] || sira + 1}` : `${kaynak} ${String(i + 1).padStart(2, "0")}`;
    return `<button class="baslik-card ${secili ? "selected" : ""}" data-baslik-idx="${i}">
      <span class="baslik-no">${etiket}</span>
      <strong>${escapeHtml(de)}</strong>
      ${b && b.baslikEn ? `<span class="baslik-en">${escapeHtml(b.baslikEn)}</span>` : ""}
      ${kapakSatirlari(b)}
      ${kontrolSatiri(b)}
      <small>${de.length} karakter · ${secili ? "SEÇİMDEN ÇIKAR ←" : "SEÇMEK İÇİN TIKLA →"}</small>
    </button>`;
  }).join("");

  $("baslikGrid").querySelectorAll("[data-baslik-idx]").forEach((el) => {
    el.addEventListener("click", () => {
      const i = Number(el.dataset.baslikIdx);
      const yeri = baslikSecim.indeksler.indexOf(i);
      if (yeri >= 0) baslikSecim.indeksler.splice(yeri, 1);
      else if (baslikSecim.indeksler.length >= BASLIK_SECIM_ADEDI) {
        toast(`En fazla ${BASLIK_SECIM_ADEDI} başlık seçilebilir. Önce birini seçimden çıkar.`, true);
        return;
      } else baslikSecim.indeksler.push(i);
      renderBaslikler(job);
    });
  });
  baslikOnayDurumu();
}

// Storyboard'u belirleyen alanların imzası. Depodaki HER değişim (log satırı, montaj
// ilerlemesi, tik kaydı) paneli yeniden çiziyor ve her çizim IndexedDB'den bütün kareleri
// çekip yeniden blob URL üretiyordu — 140 karelik işte Flow üretimi boyunca saniyede birkaç
// kez. İmza aynıysa kareler yerinde kalır; yalnız kare üretimi/değişimi yeniden çizdirir.
// Kısa görünümde hangi kareler çizilir: üretim sürerken ÜRETİM NOKTASININ çevresi (yeni
// kareler görünsün), diğer durumlarda baştan STORYBOARD_KISA kare.
function storyboardPenceresi(job, count) {
  if (storyboardAcik || count <= STORYBOARD_KISA) return [0, count];
  const uretimde = job.durum === "FLOW_URETIM" || job.durum === "GORSEL_DEGISTIRME";
  const nokta = uretimde ? Math.min(count, Number(job.flow_index) || 0) : 0;
  const bas = uretimde ? Math.max(0, Math.min(nokta - (STORYBOARD_KISA - 4), count - STORYBOARD_KISA)) : 0;
  return [bas, Math.min(count, bas + STORYBOARD_KISA)];
}

function storyboardImzasi(job) {
  const stale = Object.entries((job.artifacts && job.artifacts.images) || {})
    .filter(([, v]) => v && v.stale).map(([k]) => k).join(",");
  return JSON.stringify([
    job.id, job.image_generation ?? null, job.flow_index || 0, job.durum, storyboardAcik,
    (job.gorsel_promptlar || []).length, (job.gorsel_promptlar || []).join("\u0001").length,
    job.gorsel_haric || [], job.gorsel_revizyonlar || {},
    (job.video_urller || []).filter(Boolean).length, stale,
  ]);
}
let storyboardSonImza = "";

async function renderStoryboard(job, token) {
  const imza = storyboardImzasi(job);
  if (imza === storyboardSonImza && objectUrls.length) return;
  let records = [];
  try { records = await gorseldb.jobGorselleri(job.id, job.image_generation ?? null); } catch (e) { console.warn(e); }
  if (token !== renderToken) return;
  storyboardSonImza = imza;
  objectUrls.forEach(URL.revokeObjectURL); objectUrls = [];
  const images = new Map(records.filter((r) => r.tur !== "ses").map((r) => [Number(r.idx), r]));
  const prompts = job.gorsel_promptlar || [];
  const count = Math.max(prompts.length, images.size);
  const excluded = new Set((job.gorsel_haric || []).map(Number));
  $("readyCount").textContent = images.size;
  $("producedCount").textContent = Math.min(prompts.length, Number(job.flow_index) || 0);
  $("totalCount").textContent = prompts.length;
  $("excludedCount").textContent = excluded.size;
  $("usedCount").textContent = Math.max(0, images.size - [...excluded].filter((i) => images.has(i)).length);

  const toggle = $("storyboardToggle");
  if (!count) {
    storyboardSonImza = ""; // boş panel imza tutmasın: ilk kare gelince çizilsin
    $("storyboard").innerHTML = `<div class="frame-card"><div class="frame-media"><div class="frame-placeholder">PROMPTLAR BEKLENİYOR</div></div><div class="frame-body"><span class="frame-no">STORYBOARD</span><p class="frame-prompt">Görseller üretildikçe burada gerçek zamanlı görünecek.</p></div></div>`;
    if (toggle) toggle.hidden = true;
    return;
  }

  const [pBas, pSon] = storyboardPenceresi(job, count);
  if (toggle) {
    toggle.hidden = count <= STORYBOARD_KISA;
    toggle.textContent = storyboardAcik
      ? `Daralt (${STORYBOARD_KISA} kare göster)`
      : `${pBas + 1}–${pSon}. kareler görünüyor · tümünü göster (${count} kare)`;
  }

  $("storyboard").innerHTML = Array.from({ length: pSon - pBas }, (_, k) => {
    const idx = pBas + k;
    const rec = images.get(idx);
    let media = `<div class="frame-placeholder">${idx < (job.flow_index || 0) ? "DOSYA BEKLENİYOR" : "ÜRETİM SIRASINDA"}</div>`;
    if (rec && rec.blob) {
      const url = URL.createObjectURL(rec.blob);
      objectUrls.push(url);
      media = `<img src="${url}" alt="Storyboard kare ${idx + 1}" loading="lazy">`;
    } else if (job.video_urller && job.video_urller[idx]) {
      const fbUrl = escapeHtml(job.video_urller[idx]);
      media = `<img src="${fbUrl}" alt="Storyboard kare ${idx + 1}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><div class="frame-placeholder" style="display:none">URL süresi dolmuş</div>`;
    }
    const revision = Number((job.gorsel_revizyonlar || {})[idx] || 0);
    return `<article class="frame-card ${excluded.has(idx) ? "excluded" : ""}" data-frame="${idx}">
      <div class="frame-media">${media}<button class="frame-toggle" data-toggle="${idx}" title="${excluded.has(idx) ? "Render'a geri al" : "Render'da kullanma"}">${excluded.has(idx) ? "↩" : "×"}</button></div>
      <div class="frame-body"><div class="frame-top"><span class="frame-no">KARE ${String(idx + 1).padStart(2, "0")}</span><span class="frame-state ${rec ? "" : "wait"}">${rec ? (revision ? `REVİZYON ${revision}` : "HAZIR") : "BEKLİYOR"}</span></div>
      <p class="frame-prompt" title="${escapeHtml(prompts[idx] || "")}">${escapeHtml(prompts[idx] || "Prompt henüz oluşmadı")}</p>
      <button class="replace-button" data-replace="${idx}" ${rec && prompts[idx] ? "" : "disabled"}>Bu görseli değiştir</button></div></article>`;
  }).join("");

  $("storyboard").querySelectorAll("[data-toggle]").forEach((el) => el.addEventListener("click", async () => {
    const idx = Number(el.dataset.toggle); const use = excluded.has(idx);
    await action({ tip: "gorselKullanimi", id: job.id, indeks: idx, kullan: use }, use ? "Görsel render'a geri alındı." : "Görsel render dışında bırakıldı.");
  }));
  $("storyboard").querySelectorAll("[data-replace]").forEach((el) => el.addEventListener("click", async () => {
    const idx = Number(el.dataset.replace);
    if (!confirm(`${idx + 1}. görsel aynı promptla yeniden üretilsin mi? Bu işlem Flow kredisi kullanır.`)) return;
    el.disabled = true; el.textContent = "Flow üretiyor…";
    await action({ tip: "gorselDegistir", id: job.id, indeks: idx }, `${idx + 1}. görsel değiştirildi.`);
  }));
}

async function renderGeminiGate(job) {
  const gate = $("geminiGate");
  if (!gate) return;
  const bekliyor = job.durum === "GEMINI_ONAY_BEKLIYOR";
  const notu = job.gemini_notu || "";
  gate.hidden = !notu;
  if (!notu) return;

  const satirlar = notu.split("\n").filter((s) => s.trim());
  const kritikler = satirlar.filter((s) => s.includes("[KRİTİK]"));
  const uyarilar = satirlar.filter((s) => s.includes("[UYARI]"));
  const karar = job.gemini_karar || (kritikler.length ? "DÜZELT" : "DEVAM");
  const kaliteAdi = job.external_ai ? "Dış AI" : saglayici.saglayiciEtiketi(await saglayici.saglayiciAl("kalite"));
  const duzeltAdi = saglayici.saglayiciEtiketi(await saglayici.saglayiciAl("senaryo"));

  $("geminiKritikSayi").textContent = kritikler.length;
  $("geminiUyariSayi").textContent = uyarilar.length;

  // Başlık ve alt metin: karar durumuna göre
  const baslikEl = $("geminiGateBaslik");
  const altMetinEl = $("geminiGateAltMetin");
  if (baslikEl) baslikEl.textContent = karar === "DÜZELT" ? `${kaliteAdi} kritik sorun buldu` : `${kaliteAdi} raporu incelendi`;
  if (altMetinEl) altMetinEl.textContent = bekliyor
    ? `devam et veya ${duzeltAdi}'ye düzeltmeye gönder.`
    : "rapor kayıtlı kaldı.";

  const aksiyonlar = gate.querySelector(".gemini-gate-actions");
  if (aksiyonlar) aksiyonlar.hidden = !bekliyor;
  const duzeltBtn = $("geminiDuzeltBtn");
  const onayBtn = $("geminiOnaylaBtn");
  if (duzeltBtn) duzeltBtn.hidden = !bekliyor;
  if (onayBtn) onayBtn.hidden = !bekliyor;
  if (duzeltBtn) duzeltBtn.textContent = `${duzeltAdi} düzeltsin →`;

  // Raporu maddeler halinde HTML'e çevir
  const maddeHtml = satirlar.map((s) => {
    const trimmed = s.trim();
    if (!trimmed) return "";
    let cls = "gmadde";
    if (trimmed.includes("[KRİTİK]")) cls += " kritik";
    else if (trimmed.includes("[UYARI]")) cls += " uyari";
    else if (trimmed.includes("[OK]")) cls += " ok";
    return `<div class="${cls}">${escapeHtml(trimmed)}</div>`;
  }).join("");
  $("geminiRaporIcerik").innerHTML = maddeHtml || escapeHtml(notu);

  // Aç/kapat durumunu uygula (storage yenilemesinde kullanıcı seçimi korunur)
  gate.classList.toggle("rapor-acik", geminiRaporAcik);
  const toggleBtn = $("geminiRaporToggle");
  if (toggleBtn) toggleBtn.textContent = geminiRaporAcik ? "Kapat ↑" : "Raporu gör ↓";
}

async function renderDetails(job, montajDurum) {
  const script = String(job.senaryo || "");
  const words = script.trim() ? script.trim().split(/\s+/).length : 0;
  $("scriptStat").textContent = words ? `${words.toLocaleString("tr-TR")} kelimelik anlatı` : "Henüz hazırlanmadı";
  // Metnin tamamı artık yukarıdaki düzenleme bölümünde; burada yalnızca kısa bir özet kalır.
  // İkisinde birden tam metni göstermek sayfayı gereksiz uzatıyordu.
  $("scriptPreview").textContent = script
    ? script.slice(0, 180).trim() + (script.length > 180 ? "…" : "")
    : "Senaryo oluştuğunda burada kısa bir önizleme göreceksin.";
  const m = montajDurum && montajDurum.jobId === job.id ? montajDurum : null;
  const renderProg = m && m.asama === "render" && m.yuzde != null;
  if (job.durum === "TAMAM") {
    $("renderStat").textContent = "MP4 hazır";
    $("renderPreview").textContent = job.final_video || "Video başarıyla tamamlandı.";
  } else if (job.render_asama && job.render_asama !== "tamam") {
    const [ust, alt] = CAPCUT_ASAMA_METNI[job.render_asama] || ["CapCut montajı", "Proje hazırlanıyor"];
    $("renderStat").textContent = ust;
    $("renderPreview").textContent = job.capcut_proje ? alt + " — " + job.capcut_proje : alt;
  } else {
    $("renderStat").textContent = "Montaj bekleniyor";
    $("renderPreview").textContent = job.hata || "Storyboard ve ses onayından sonra render başlayacak.";
  }
  const renderProgressEl = $("renderProgress");
  const renderBarFill = $("renderBarFill");
  if (renderProgressEl) renderProgressEl.hidden = !renderProg;
  if (renderBarFill && renderProg) renderBarFill.style.width = (m.yuzde ?? 0) + "%";
  await renderGeminiGate(job);
  const approve = ["ONAY_BEKLIYOR_PROMPT", "ONAY_BEKLIYOR_GORSEL", "ONAY_BEKLIYOR_VIDEO"].includes(job.durum);
  $("approvalGate").hidden = !approve;
  if (approve) {
    const promptOnayi = job.durum === "ONAY_BEKLIYOR_PROMPT";
    const gorselOnayi = job.durum === "ONAY_BEKLIYOR_GORSEL";
    const videoOnayi  = job.durum === "ONAY_BEKLIYOR_VIDEO";
    const timingReview = videoOnayi && job.video_health && job.video_health.timing === "degraded";
    $("approvalTitle").textContent = promptOnayi ? "Görsel promptlarını kontrol et" : gorselOnayi ? "Flow görsellerini kontrol et" : timingReview ? "Timing review gerekli" : "Storyboard montaja hazır";
    const kontrol = promptOnayi && job.gorsel_kontrol;
    $("approvalText").textContent = promptOnayi
      ? `Onay verdiğinde Flow ${(job.gorsel_promptlar || []).length} görseli üretmeye başlayacak${Number(job.flow_prompt_carpan) > 1 ? ` (her sahne x${Number(job.flow_prompt_carpan)} varyant)` : ""}.`
        + (kontrol ? (kontrol.sorunlu
          ? ` Kontrol: ${kontrol.sorunlu}/${kontrol.toplam} karede sorun — ` + Object.values(kontrol.ozet).map((k) => `${k.seviye === "yasak" ? "⛔" : "⚠"} ${k.mesaj}: ${k.adet}`).join(" · ")
            + ` (ör. kare ${kontrol.kareler.slice(0, 8).map((k) => k.kare).join(", ")})`
          : " Kontrol: sorun bulunmadı.") : "")
      : gorselOnayi
        ? "Kareleri değiştir veya render dışında bırak; onaydan sonra ses üretimi başlayacak."
        : timingReview
          ? "MP4 üretildi, fakat kanal timing policy bu zamanlamanın operatör tarafından kontrol edilmesini istiyor."
          : "Altyazı stilini seç; onaydan sonra MP4 render başlayacak.";
    $("approveButton").textContent = promptOnayi ? "Promptları onayla ve üretime geç" : gorselOnayi ? "Görselleri onayla ve sese geç" : timingReview ? "Uyarıyı gördüm, MP4'ü kabul et" : "Onayla ve render al";

    const timingPanel = $("timingReview");
    if (timingPanel) {
      timingPanel.hidden = !timingReview;
      if (timingReview) {
        $("timingReviewReason").textContent = job.video_health.reason || job.scene_plan_red_sebebi || "Timing fallback review gerektiriyor.";
        $("timingReviewMeta").textContent = `Actual timing: ${job.video_health.source || job.timing_kaynak || "?"}`
          + (job.video_health.revision || job.timing_rev ? ` · rev ${job.video_health.revision || job.timing_rev}` : "")
          + (job.scene_plan_timing_girdi ? ` · ${job.scene_plan_timing_girdi}` : "");
      }
    }

    // Medya stratejisi paneli: yalnızca prompt onayında göster
    const medyaPanel = $("medyaStratejisiPanel");
    if (medyaPanel) {
      medyaPanel.classList.toggle("aktif", promptOnayi);
      if (promptOnayi) renderMedyaSec(job);
    }

  }

  // Altyazı preset paneli: onay gate'inden bağımsız — remount mümkün her durumda göster
  // Ses/altyazı yokken (ör. konu aşamasında HATA) panel anlamsız; montaj onayı dışında da seçim
  // kaydedilmiyor, yalnız bir sonraki montaj onayında gönderiliyor — bunu açıkça söyle.
  const remountEligible = job.durum === "ONAY_BEKLIYOR_VIDEO" || altyaziyaDonulebilir(job);
  const presetDiv = $("altyaziPresetler");
  if (presetDiv) {
    presetDiv.classList.toggle("aktif", remountEligible);
    $("altyaziNot").hidden = !remountEligible || job.durum === "ONAY_BEKLIYOR_VIDEO";
    if (remountEligible) renderPresetKartlari(job);
  }
}

// Preset listesi sozlesme.js'den — helper listesiyle tutarlılık test tarafından doğrulanır.
const PRESET_META = {
  classic:      { isim: "Classic",     aciklama: "66pt · Bold · Outline 2",         stil: "font-size:17px;font-weight:bold;text-shadow:-1px -1px 0 #000,1px -1px 0 #000,-1px 1px 0 #000,1px 1px 0 #000" },
  youtube_bold: { isim: "Bold",        aciklama: "56pt · Kalın hat · Yüksek kontrast", stil: "font-size:20px;font-weight:bold;text-shadow:-2px -2px 0 #000,2px -2px 0 #000,-2px 2px 0 #000,2px 2px 0 #000" },
  documentary:  { isim: "Documentary", aciklama: "32pt · İnce · Sinematik",          stil: "font-size:16px;font-weight:normal;text-shadow:1px 1px 3px #000" },
  impact:       { isim: "Impact",      aciklama: "68pt · Dramatik · Büyük",          stil: "font-size:24px;font-weight:bold;letter-spacing:1px;text-shadow:-2px -2px 0 #000,2px 2px 0 #000" },
  box:          { isim: "Box",         aciklama: "44pt · Opak arka plan kutusu",      stil: "font-size:18px;background:rgba(0,0,0,.72);padding:2px 7px;border-radius:3px" },
  minimal:      { isim: "Minimal",     aciklama: "26pt · İnce · Gölgeli",            stil: "font-size:14px;font-weight:normal;text-shadow:1px 1px 4px #000,0 0 8px #000" },
  neon:         { isim: "Neon",        aciklama: "50pt · Sarı · Neon glow",           stil: "font-size:19px;font-weight:bold;color:#ffff00;text-shadow:0 0 6px #ff0,0 0 12px #ff0,-1px -1px 0 #3c3c00,1px 1px 0 #3c3c00" },
};
const PRESET_BILGI = ALTYAZI_PRESETLERI.map((key) => ({ key, ...(PRESET_META[key] || { isim: key, aciklama: "" }) }));

// Renk dönüşümleri: CSS hex ↔ ASS AABBGGRR
function hexToAss(hex) {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return "&H00" + b.toString(16).padStart(2, "0").toUpperCase() + g.toString(16).padStart(2, "0").toUpperCase() + r.toString(16).padStart(2, "0").toUpperCase();
}
function assToHex(ass) {
  if (!ass || !/^&H[0-9A-Fa-f]{8}$/.test(ass)) return "#ffffff";
  const b = parseInt(ass.slice(2, 4), 16), g = parseInt(ass.slice(4, 6), 16), r = parseInt(ass.slice(6, 8), 16);
  return "#" + r.toString(16).padStart(2, "0") + g.toString(16).padStart(2, "0") + b.toString(16).padStart(2, "0");
}
const RENK_SWATCHI = [
  { etiket: "Beyaz",  ass: "&H00FFFFFF", hex: "#ffffff" },
  { etiket: "Sarı",   ass: "&H0000FFFF", hex: "#ffff00" },
  { etiket: "Cyan",   ass: "&H00FFFF00", hex: "#00ffff" },
  { etiket: "Turuncu",ass: "&H000080FF", hex: "#ff8000" },
];

// Taslak: storage'a dokunmaz, sadece "Onayla" anında gönderilir.
// Yarış koşulunu önler: preset, animation ve mode seçimleri birbirini ezmez.
let altyaziTaslak = { preset: "classic", animation: "none", mode: "phrase", fontSize: null, primaryColour: null, animasyonGiris: null, animasyonCikis: null };
// Katalog bir kez çekilip tutuluyor: liste operatör CapCut'ta yeni efekt indirmedikçe
// değişmiyor, her çizimde helper'a gitmek gereksiz.
let katalogAnimasyonlari = [];
let katalogCekildi = false;

// Katalog TEMBEL çekiliyor: altyazı paneli ilk çizildiğinde bir kez. Her çizimde helper'a
// gitmek gereksiz (liste ancak operatör CapCut'ta yeni efekt indirince değişir) ve helper
// kapalıyken her çizimde hata üretirdi.
async function katalogCek(yenidenCiz) {
  if (katalogCekildi) return;
  katalogCekildi = true;
  try {
    const r = await chrome.runtime.sendMessage({ tip: "capcutKatalog" });
    katalogAnimasyonlari = (r && r.metinAnimasyonu) || [];
  } catch (e) {
    katalogAnimasyonlari = [];
  }
  if (katalogAnimasyonlari.length && typeof yenidenCiz === "function") yenidenCiz();
}
let medyaTaslak = { mod: "full_flow" };

function varsayilanAltyaziAnimasyonu(preset) {
  return preset === "classic" ? "none" : "fade";
}

// Dosya adı: başlıktan türetilir. Türkçe karakterler ASCII'ye çevriliyor — dosya YouTube
// Studio'ya elle sürüklenecek ve bazı yükleyiciler ASCII dışı ada takılıyor.
const TR_ASCII = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", İ: "i", Ö: "o", Ş: "s", Ü: "u" };
function srtDosyaAdi(job) {
  const ham = String(job.baslik || job.konu || job.id || "altyazi");
  const slug = ham.replace(/[çğıöşüÇĞİÖŞÜ]/g, (h) => TR_ASCII[h])
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return (slug || "altyazi") + ".srt";
}

// Altyazı YouTube'un KENDİ altyazı kanalına yüklenecekse SRT'yi dosya olarak vermek gerekiyor;
// sistemde başka çıkış yok (helper geçici .srt'yi render sonunda siliyor, CapCut yolunda hiç
// yazılmıyor). Kaynak job.altyazi_srt — motorların da beslendiği aynı metin.
function srtIndirmeKur(kap, job) {
  const srt = String(job.altyazi_srt || "");
  const not = document.createElement("span");
  not.className = "preset-animasyon-bas";
  not.textContent = "YOUTUBE ALTYAZISI";
  kap.appendChild(not);

  const btn = document.createElement("button");
  btn.className = "preset-anim-btn";
  if (!srt.trim()) {
    // Panel altyazı ADIMINDAN ÖNCE de açılabiliyor; sebebini söylemeyen ölü buton koymuyoruz.
    btn.className += " disabled";
    btn.disabled = true;
    btn.textContent = "SRT henüz üretilmedi";
    kap.appendChild(btn);
    return;
  }
  btn.textContent = "SRT indir";
  btn.title = "YouTube Studio → Altyazılar → Dosya yükle";
  btn.addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([srt], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = srtDosyaAdi(job);
    a.click();
    // Sekme açık kaldığı sürece blob bellekte tutulur; indirme başladıktan sonra bırakılabilir.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
  kap.appendChild(btn);
}

function renderPresetKartlari(job) {
  // İlk açılışta mevcut job stilini taslağa yükle
  const kayitliStil = job.altyazi_stili || kanalAltyaziVarsayilan || {};
  if (!altyaziTaslak._jobId || altyaziTaslak._jobId !== job.id) {
    const preset = kayitliStil.preset || "classic";
    altyaziTaslak = {
      _jobId:       job.id,
      preset,
      animation:    preset === "classic" ? "none" : (kayitliStil.animation || varsayilanAltyaziAnimasyonu(preset)),
      mode:         kayitliStil.mode      || "phrase",
      fontSize:     kayitliStil.fontSize  || null,
      animasyonGiris: kayitliStil.animasyonGiris || null,
      animasyonCikis: kayitliStil.animasyonCikis || null,
      primaryColour:kayitliStil.primaryColour || null,
      kapali:       kayitliStil.kapali === true,
    };
  }

  // Açık/Kapalı anahtarı. Kapalıyken stil seçicileri çizilmiyor: seçilebilir ama hiçbir
  // etkisi olmayan kontrol göstermek "seçtim ama olmadı"nın kaynağı.
  const acikGrid = $("altyaziAcikGrid");
  if (acikGrid) {
    acikGrid.innerHTML = "";
    for (const [deger, etiket] of [[false, "Açık"], [true, "Kapalı"]]) {
      const btn = document.createElement("button");
      btn.className = "preset-anim-btn" + (altyaziTaslak.kapali === deger ? " secili" : "");
      btn.textContent = etiket;
      btn.addEventListener("click", () => { altyaziTaslak.kapali = deger; renderPresetKartlari(job); });
      acikGrid.appendChild(btn);
    }
  }

  // SRT indirme YALNIZCA kapalıyken. Altyazı videoya yakılıyorsa YouTube'un kendi altyazı
  // kanalını da eklemek çift altyazı demek; buton orada bir işe yaramaz.
  const srtWrap = $("srtIndirWrap");
  if (srtWrap) {
    srtWrap.innerHTML = "";
    if (altyaziTaslak.kapali) srtIndirmeKur(srtWrap, job);
  }

  const stilKaplari = ["presetGrid", "animasyonGrid", "animasyonSecimWrap", "modGrid", "fontBoyutWrap", "renkGrid"];
  if (altyaziTaslak.kapali) {
    for (const id of stilKaplari) { const el = $(id); if (el) el.innerHTML = ""; }
    return;
  }

  const grid = $("presetGrid");
  if (!grid) return;
  grid.innerHTML = "";
  for (const p of PRESET_BILGI) {
    const btn = document.createElement("button");
    btn.className = "preset-kart" + (p.key === altyaziTaslak.preset ? " secili" : "");
    btn.dataset.preset = p.key;
    const onizlemeSatiri = p.stil
      ? `<span class="preset-kart-onizleme" style="${p.stil}">Aa</span>`
      : `<span class="preset-kart-onizleme">Aa</span>`;
    btn.innerHTML =
      `<span class="preset-kart-isim">${p.isim}</span>` +
      onizlemeSatiri +
      `<span class="preset-kart-aciklama">${p.aciklama}</span>`;
    btn.addEventListener("click", () => {
      altyaziTaslak.preset = p.key;
      altyaziTaslak.animation = varsayilanAltyaziAnimasyonu(p.key);
      renderPresetKartlari(job);   // sadece DOM güncelle, network yok
    });
    grid.appendChild(btn);
  }

  // Animasyon butonları — sozlesme.js ALTYAZI_ANIMASYONLARI listesinden dinamik üretilir
  const animGrid = $("animasyonGrid");
  if (animGrid) {
    animGrid.innerHTML = "";
    // "fade" içeride ANİMASYON ETKİN bayrağı gibi davranıyor: katalogdan Katlanma seçilse
    // bile animation "none" ise üretici animasyonu tamamen düşürüyor (semantik guard).
    // Kullanıcıya "Geçiş" deyip Katlanma oynatmak anlamsız olurdu.
    const ANIM_ETIKET = { fade: "Açık", none: "Kapalı" };
    for (const anim of ALTYAZI_ANIMASYONLARI) {
      const btn = document.createElement("button");
      btn.className = "preset-anim-btn" + (anim === altyaziTaslak.animation ? " secili" : "");
      btn.dataset.anim = anim;
      btn.textContent = ANIM_ETIKET[anim] ?? anim;
      btn.addEventListener("click", () => {
        altyaziTaslak.animation = anim;
        renderPresetKartlari(job);
      });
      animGrid.appendChild(btn);
    }
  }

  // Katalog seçicileri: giriş / çıkış animasyonu.
  //
  // Liste helper'dan geliyor ve YALNIZCA paketi diskte olanları içeriyor — katalogda 597
  // animasyon var ama indirilmiş olanı 8. Seçilip çalışmayan bir efekt göstermek, hatayı
  // operatörün üstüne yıkmak olurdu.
  const animSecWrap = $("animasyonSecimWrap");
  if (animSecWrap) {
    katalogCek(() => renderPresetKartlari(job));
    animSecWrap.innerHTML = "";
    const acik = altyaziTaslak.animation === "fade";
    const aktifKelime = altyaziTaslak.mode === "active_word";

    if (aktifKelime) {
      // Backend bunu zaten kapatıyor (her kelime ayrı segment; animasyon her kelimede
      // yeniden oynayıp titreme yaratıyor). Ekranın sessiz kalması "seçtim ama olmadı"ya
      // yol açardı.
      const not = document.createElement("p");
      not.className = "format-note";
      not.textContent = "Aktif kelime modunda animasyon kullanılmaz.";
      animSecWrap.appendChild(not);
    } else if (acik) {
      const kur = (alan, etiket) => {
        const sar = document.createElement("label");
        sar.className = "anim-secici";
        sar.textContent = etiket;
        const sec = document.createElement("select");
        const varsayilan = document.createElement("option");
        varsayilan.value = "";
        varsayilan.textContent = "Varsayılan (şablon)";
        sec.appendChild(varsayilan);
        for (const x of katalogAnimasyonlari) {
          const o = document.createElement("option");
          o.value = x.ad; o.textContent = x.ad;
          if (altyaziTaslak[alan] === x.ad) o.selected = true;
          sec.appendChild(o);
        }
        sec.addEventListener("change", () => { altyaziTaslak[alan] = sec.value || null; });
        sar.appendChild(sec);
        animSecWrap.appendChild(sar);
      };
      kur("animasyonGiris", "Giriş");
      kur("animasyonCikis", "Çıkış");
      if (!katalogAnimasyonlari.length) {
        const not = document.createElement("p");
        not.className = "format-note";
        not.textContent = "Helper kapalı ya da indirilmiş efekt yok. CapCut'ta bir animasyonu bir kez kullanırsan burada görünür.";
        animSecWrap.appendChild(not);
      }
    }
  }

  // Mod butonları — sozlesme.js ALTYAZI_MODLARI listesinden dinamik üretilir
  const modGrid = $("modGrid");
  if (modGrid) {
    modGrid.innerHTML = "";
    const MOD_ETIKET = { phrase: "Normal", active_word: "Aktif kelime" };
    for (const mod of ALTYAZI_MODLARI) {
      const btn = document.createElement("button");
      btn.className = "preset-anim-btn" + (mod === altyaziTaslak.mode ? " secili" : "");
      btn.dataset.mod = mod;
      btn.textContent = MOD_ETIKET[mod] ?? mod;
      btn.addEventListener("click", () => {
        altyaziTaslak.mode = mod;
        renderPresetKartlari(job);
      });
      modGrid.appendChild(btn);
    }
  }

  // Font boyutu
  const fontBoyutWrap = $("fontBoyutWrap");
  if (fontBoyutWrap) {
    fontBoyutWrap.innerHTML = "";
    const presetDefault = (PRESET_META[altyaziTaslak.preset] ? altyaziTaslak.preset : "classic");
    // Preset'e özgü varsayılan göster; server'dakiyle eşleşmeli.
    const PRESET_FONT = { classic: 66, youtube_bold: 56, documentary: 32, impact: 68, box: 44, minimal: 26, neon: 50 };
    const defaultSize = PRESET_FONT[presetDefault] || 32;
    const gosterge = document.createElement("span");
    gosterge.className = "font-boyut-gosterge";
    gosterge.textContent = (altyaziTaslak.fontSize ?? defaultSize) + "pt";
    const slider = document.createElement("input");
    slider.type = "range"; slider.min = 8; slider.max = 120; slider.step = 2;
    slider.className = "font-boyut-slider";
    slider.value = altyaziTaslak.fontSize ?? defaultSize;
    const sifirla = document.createElement("button");
    sifirla.className = "preset-anim-btn" + (altyaziTaslak.fontSize == null ? " secili" : "");
    sifirla.textContent = "Varsayılan";
    sifirla.title = "Preset varsayılanına dön";
    slider.addEventListener("input", () => {
      const v = Number(slider.value);
      altyaziTaslak.fontSize = v === defaultSize ? null : v;
      gosterge.textContent = v + "pt";
      sifirla.className = "preset-anim-btn" + (altyaziTaslak.fontSize == null ? " secili" : "");
    });
    sifirla.addEventListener("click", () => {
      altyaziTaslak.fontSize = null;
      slider.value = defaultSize;
      gosterge.textContent = defaultSize + "pt";
      sifirla.className = "preset-anim-btn secili";
    });
    fontBoyutWrap.append(slider, gosterge, sifirla);
  }

  // Renk swatchları
  const renkGrid = $("renkGrid");
  if (renkGrid) {
    renkGrid.innerHTML = "";
    for (const sw of RENK_SWATCHI) {
      const btn = document.createElement("button");
      btn.className = "renk-swatch" + (altyaziTaslak.primaryColour === sw.ass ? " secili" : "");
      btn.title = sw.etiket;
      btn.style.setProperty("--swatch-c", sw.hex);
      btn.addEventListener("click", () => {
        altyaziTaslak.primaryColour = altyaziTaslak.primaryColour === sw.ass ? null : sw.ass;
        renderPresetKartlari(job);
      });
      renkGrid.appendChild(btn);
    }
    // Özel hex renk girişi
    const renkInput = document.createElement("input");
    renkInput.type = "color";
    renkInput.className = "renk-custom-input";
    renkInput.title = "Özel renk";
    renkInput.value = altyaziTaslak.primaryColour ? assToHex(altyaziTaslak.primaryColour) : "#ffffff";
    renkInput.addEventListener("input", () => {
      altyaziTaslak.primaryColour = hexToAss(renkInput.value);
      // Swatchi güncelle
      renkGrid.querySelectorAll(".renk-swatch").forEach((b) => b.classList.remove("secili"));
    });
    // Beyaz → null (varsayılan)
    const sifirlaRenk = document.createElement("button");
    sifirlaRenk.className = "preset-anim-btn" + (altyaziTaslak.primaryColour == null ? " secili" : "");
    sifirlaRenk.textContent = "Preset";
    sifirlaRenk.title = "Preset rengine dön";
    sifirlaRenk.addEventListener("click", () => {
      altyaziTaslak.primaryColour = null;
      renkInput.value = "#ffffff";
      renderPresetKartlari(job);
    });
    renkGrid.append(renkInput, sifirlaRenk);
  }
}

function renderMedyaSec(job) {
  if (!medyaTaslak._jobId || medyaTaslak._jobId !== job.id) {
    medyaTaslak = {
      _jobId: job.id,
      mod:    job.medya_stratejisi?.mod || "full_flow",
    };
  }
  const grid = $("medyaGrid");
  if (!grid) return;
  grid.innerHTML = "";
  const MOD_ETIKET = { full_flow: "Full Flow", flow_foto: "Flow + Fotoğraf" };
  for (const mod of MEDYA_MODLARI) {
    const btn = document.createElement("button");
    const aktif = mod === "full_flow"; // flow_foto adapter henüz hazır değil
    btn.className = "preset-anim-btn" + (mod === medyaTaslak.mod ? " secili" : "") + (!aktif ? " disabled" : "");
    btn.dataset.mod = mod;
    btn.textContent = MOD_ETIKET[mod] ?? mod;
    if (!aktif) { btn.disabled = true; btn.title = "Yakında"; }
    btn.addEventListener("click", () => {
      if (!aktif) return;
      medyaTaslak.mod = mod;
      renderMedyaSec(job);
    });
    grid.appendChild(btn);
  }
}

const ALAN_ARTIFACT = { gemini_notu: "gemini", gorsel_promptlar: "gorselPromptlar", baslik_paketleri: "baslik" };
const PAKET_ALANLARI = [
  ["baslik", "Başlık (Almanca)", 2],
  ["baslikEn", "Başlık (İngilizce)", 2],
  ["kapakYazisi", "Kapak yazısı 1", 2],
  ["kapakYazisiEn", "Kapak yazısı 1 — İngilizce", 2],
  ["kapakYazisi2", "Kapak yazısı 2", 2],
  ["kapakYazisi2En", "Kapak yazısı 2 — İngilizce", 2]
];

async function jobPatchKaydet(job, degisiklikler, success) {
  const temiz = {};
  for (const [alan, deger] of Object.entries(degisiklikler || {})) {
    if (JOB_PATCH_ALANLARI.includes(alan)) temiz[alan] = deger;
  }
  if (!Object.keys(temiz).length) return toast("Kaydedilecek izinli alan yok.", true);
  const r = await action({ tip: "jobPatch", id: job.id, degisiklikler: temiz }, success || "İçerik kaydedildi.");
  return !!r;
}

async function metinKopyala(metin, mesaj = "Kopyalandı.") {
  try {
    await navigator.clipboard.writeText(String(metin || ""));
    toast(mesaj);
  } catch (e) {
    toast("Kopyalanamadı.", true);
  }
}

async function sorumlulukReddiOku() {
  try {
    const { ayarlar = {} } = await chrome.storage.local.get("ayarlar");
    return String(kanalUygula(ayarlar).format?.sorumlulukReddi || "");
  } catch {
    return "";
  }
}

// Kopyalanan açıklamadaki kaynak başlığı kanal dilinde: İngilizce/İspanyolca videoya "Kaynaklar:" yazılıyordu.
async function kaynakBasligi() {
  try {
    const { ayarlar = {} } = await chrome.storage.local.get("ayarlar");
    const dil = String(kanalUygula(ayarlar).format?.dil || "").toLowerCase();
    if (/t[üu]rk/.test(dil)) return "Kaynaklar:";
    if (/espa|spanish|ispanyol/.test(dil)) return "Fuentes mencionadas:";
    if (/deutsch|german|alman/.test(dil)) return "Erwähnte Quellen:";
    return "Sources mentioned:";
  } catch {
    return "Sources mentioned:";
  }
}

function contentStaleBadge(job, alan) {
  const artAdi = ALAN_ARTIFACT[alan];
  const stale = artAdi && job.artifacts && job.artifacts[artAdi] && job.artifacts[artAdi].stale;
  return stale ? '<span class="content-badge">BAYAT</span>' : "";
}

function metinContentKart(job, baslik, aciklama, alan, rows = 8) {
  const deger = String(job[alan] || "");
  return `<article class="content-card" data-content-card="${escapeAttr(alan)}">
    <div class="content-card-head"><h3>${escapeHtml(baslik)}${contentStaleBadge(job, alan)}</h3><span>${escapeHtml(aciklama || "")}</span></div>
    ${deger ? `<textarea class="content-textarea" data-content-field="${escapeAttr(alan)}" rows="${rows}" spellcheck="false">${escapeHtml(deger)}</textarea>` : `<p class="content-empty">— henüz üretilmedi —</p>`}
    <div class="content-actions">
      <button data-content-save="${escapeAttr(alan)}"${deger ? "" : " disabled"}>Kaydet</button>
      <button class="quiet-button" data-content-copy="${escapeAttr(alan)}"${deger ? "" : " disabled"}>Kopyala</button>
    </div>
  </article>`;
}

function paketContentKart(job) {
  const paketler = Array.isArray(job.baslik_paketleri) ? job.baslik_paketleri : [];
  if (!paketler.length) return `<article class="content-card wide"><div class="content-card-head"><h3>Yayın paketi (A / B / C)</h3><span>Başlıklar seçildikten sonra üretilir.</span></div><p class="content-empty">— henüz üretilmedi —</p></article>`;
  return `<article class="content-card wide" data-content-card="baslik_paketleri">
    <div class="content-card-head"><h3>Yayın paketi (A / B / C)${contentStaleBadge(job, "baslik_paketleri")}</h3><span>${paketler.length} başlık · her biri kapak yazısı önerileriyle</span></div>
    <div class="package-grid">
      ${paketler.map((p, ix) => `<div class="package-card">
        <div class="package-title"><b>${escapeHtml(["A", "B", "C"][ix] || String(ix + 1))}</b><button class="quiet-button" data-package-copy="${ix}">Başlık + kapak kopyala</button></div>
        ${PAKET_ALANLARI.map(([anahtar, etiket, rows]) => `<label>${escapeHtml(etiket)}<textarea data-package-index="${ix}" data-package-field="${escapeAttr(anahtar)}" rows="${rows}" spellcheck="false">${escapeHtml(p?.[anahtar] || "")}</textarea></label>`).join("")}
      </div>`).join("")}
    </div>
    <div class="content-actions"><button data-package-save>Paketleri kaydet</button></div>
  </article>`;
}

function aciklamaContentKart(job) {
  const bolumSayisi = String(job.bolumler || "").split("\n").filter(Boolean).length;
  const kaynakSayisi = String(job.kaynakca || "").split("\n").filter(Boolean).length;
  return `<article class="content-card wide" data-content-card="aciklama">
    <div class="content-card-head"><h3>Video açıklaması + bölümler</h3><span>${job.aciklama ? `${String(job.aciklama).length} karakter · ${bolumSayisi} bölüm · ${kaynakSayisi} kaynak` : "Seslendirmeden sonra altyazıdan üretilir."}</span></div>
    <div class="content-form-grid">
      <label>Açıklama<textarea data-content-field="aciklama" rows="8" spellcheck="false" placeholder="Henüz üretilmedi — elle de yazabilirsin.">${escapeHtml(job.aciklama || "")}</textarea></label>
      <label>Kaynakça<textarea data-content-field="kaynakca" rows="6" spellcheck="false" placeholder="Kaynak satırları varsa burada tutulur.">${escapeHtml(job.kaynakca || "")}</textarea></label>
      <label>Bölümler<textarea data-content-field="bolumler" rows="6" spellcheck="false" placeholder="00:00 Giriş">${escapeHtml(job.bolumler || "")}</textarea></label>
    </div>
    <div class="content-actions">
      <button data-description-save>Kaydet</button>
      <button class="quiet-button" data-description-copy>Açıklama + kaynakça + bölümler kopyala</button>
    </div>
  </article>`;
}

function gorselPromptContentKart(job) {
  const liste = Array.isArray(job.gorsel_promptlar) ? job.gorsel_promptlar : [];
  const uretilen = Number(job.flow_index || 0);
  const kilitli = uretilen > 0;
  const satirlar = liste.map((p, i) => `${i + 1}. ${p}`).join("\n");
  return `<article class="content-card wide" data-content-card="gorsel_promptlar" data-prompt-count="${liste.length}" data-count-locked="${kilitli ? "1" : "0"}">
    <div class="content-card-head"><h3>Görsel promptları${contentStaleBadge(job, "gorsel_promptlar")}</h3><span>${liste.length} prompt${kilitli ? ` · ${uretilen} kare üretildi, sahne sayısı kilitli` : " · satır ekleyip silebilirsin"}</span></div>
    ${liste.length ? `<textarea class="content-textarea mono" data-visual-prompts rows="12" spellcheck="false">${escapeHtml(satirlar)}</textarea>` : `<p class="content-empty">— henüz üretilmedi —</p>`}
    <div class="content-actions">
      <button data-visual-save${liste.length ? "" : " disabled"}>Kaydet</button>
      <button class="quiet-button" data-visual-anchor-refresh${liste.length ? "" : " disabled"}>Çapaları yenile</button>
      <button class="quiet-button" data-visual-copy${liste.length ? "" : " disabled"}>Tümünü kopyala</button>
    </div>
  </article>`;
}

function yayinEslesmesiContentKart(job) {
  const videoId = String(job.youtube_video_id || "");
  const publishedAt = String(job.published_at || "");
  const analytics = job.growth_analytics && typeof job.growth_analytics === "object" ? job.growth_analytics : {};
  const dolu = ["48h", "7d", "28d"].filter((p) => analytics[p]);
  const retentionVar = !!(job.growth_retention_curve && typeof job.growth_retention_curve === "object");
  const analyticsHazir = job.durum === "TAMAM";
  const guncellendi = job.growth_analytics_guncellendi
    ? new Date(job.growth_analytics_guncellendi).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "";
  const durum = dolu.length
    ? `${dolu.join(", ")}${retentionVar ? " + retention" : ""}${guncellendi ? ` · ${guncellendi}` : ""}`
    : (analyticsHazir ? "Otomatik eşleşme denenir; gerekirse elle doldur" : "Analytics için işin TAMAM olması bekleniyor");
  return `<article class="content-card wide" data-content-card="publish">
    <div class="content-card-head"><h3>Yayın eşleşmesi</h3><span>${escapeHtml(durum)}</span></div>
    <div class="content-form-grid">
      <label>YouTube video ID<input data-publish-field="youtube_video_id" type="text" maxlength="64" placeholder="11 karakter video ID" value="${escapeAttr(videoId)}"></label>
      <label>Yayın zamanı<input data-publish-field="published_at" type="datetime-local" value="${escapeAttr(datetimeLocalDegeri(publishedAt))}"></label>
    </div>
    <div class="content-actions">
      <button data-publish-save>Yayın eşleşmesini kaydet</button>
      <button class="quiet-button" data-analytics-fetch${analyticsHazir ? "" : " disabled"}>Analytics çek / otomatik bul</button>
    </div>
  </article>`;
}

function datetimeLocalDegeri(deger) {
  const s = String(deger || "").trim();
  if (!s) return "";
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function isoFromDatetimeLocal(deger) {
  const s = String(deger || "").trim();
  if (!s) return "";
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : "";
}

function gorselPromptSatirlariniAyir(metin, mevcutPromptlar = [], mevcutCapalar = []) {
  const satirlar = String(metin || "").split("\n")
    .map((x) => x.replace(/^\s*\d+\.\s*/, "").trim())
    .filter(Boolean);
  
  const satirSayisiAyni = satirlar.length === mevcutPromptlar.length;

  return satirlar.reduce((acc, satir, idx) => {
    const i = satir.indexOf("‖");
    if (i < 0) {
      acc.promptlar.push(satir);
      if (satirSayisiAyni) {
        // Satır sayısı değişmediyse, kullanıcı promptu tamamen değiştirse bile
        // o sıradaki çapayı koru (kullanıcı "‖" ayracını yanlışlıkla silse dahi).
        acc.capalar.push(String(mevcutCapalar[idx] || ""));
      } else {
        // Satır eklendi veya çıkarıldıysa indeksler kayacağı için
        // yalnızca eski metinle TAM olarak aynı kalan satırların çapasını tutabiliriz.
        acc.capalar.push(mevcutPromptlar[idx] === satir ? String(mevcutCapalar[idx] || "") : "");
      }
    } else {
      acc.promptlar.push(satir.slice(0, i).trim());
      acc.capalar.push(satir.slice(i + 1).trim());
    }
    return acc;
  }, { promptlar: [], capalar: [] });
}

function scenePlanContentKart(job) {
  const plan = job.scene_plan && job.scene_plan.plan;
  // Buton her durumda görünür: önbellekte plan, başarısız plan kaydı ya da yalnızca eski bir
  // final video olsa da operatör planı silip montajı yeniden kurdurabilmeli.
  if (!plan && !job.scene_plan_hatasi && !job.final_video && !job.altyazi_srt) return "";
  const buton = `<div class="content-actions"><button class="quiet-button" data-scene-plan-clear>Planı sil ve montaj onayına dön</button></div>`;
  if (plan) {
    const sahneSayisi = (plan.plan || []).length;
    const kaynak = job.scene_plan_kaynak === "capa" ? "çapa ile" : "LLM eşleştirmesiyle";
    return `<article class="content-card"><div class="content-card-head"><h3>Sahne planı</h3><span>${sahneSayisi} sahne · ${kaynak} · montaj eşleştirme önbelleği</span></div><p class="content-note">${job.scene_plan.onarildi ? "Süre ihlalleri en yakın altyazı zamanına kaydırılarak onarıldı." : "Plan montajda tekrar kullanılacak."}</p>${buton}</article>`;
  }
  if (job.scene_plan_hatasi) {
    return `<article class="content-card warning"><div class="content-card-head"><h3>Sahne planı kullanılamadı</h3><span>Montaj yine yapılır, eşleşme daha kaba olur.</span></div><p class="content-note">${escapeHtml(job.scene_plan_hatasi)}</p>${buton}</article>`;
  }
  return `<article class="content-card"><div class="content-card-head"><h3>Sahne planı</h3><span>önbellekte plan yok</span></div><p class="content-note">Bir sonraki montaj planı sıfırdan kurar.</p>${buton}</article>`;
}

function renderContent(job) {
  const section = $("contentSection");
  const grid = $("contentGrid");
  if (!section || !grid) return;
  // Henüz hiçbir içerik yoksa (konu seçimi aşaması) boş kartlar göstermenin anlamı yok.
  const icerikVar = !!(job.senaryo || job.aciklama || job.baslik || (job.baslik_paketleri || []).length || (job.gorsel_promptlar || []).length);
  // Bölüm içerik olunca hep görünür; daraltınca yalnız başlık kalır (kapanan bölümü yeniden bulmak zordu).
  section.hidden = !icerikVar;
  if (!icerikVar) return;
  grid.hidden = !contentOpen;
  const btn = $("contentClose");
  if (btn) btn.textContent = contentOpen ? "Daralt" : "Genişlet";
  if (!contentOpen) { grid.innerHTML = ""; return; }
  // Sıra: en çok bakılandan en aza — yayın paketi, açıklama, ana başlık, promptlar, rapor, teknik.
  grid.innerHTML = [
    paketContentKart(job),
    aciklamaContentKart(job),
    metinContentKart(job, "Başlık", "Seçilen ana başlık — montaj/arşiv adı olarak kullanılır.", "baslik", 3),
    gorselPromptContentKart(job),
    metinContentKart(job, "Kalite raporu", "Görsel adımına editör notu olarak eklenir.", "gemini_notu", 9),
    yayinEslesmesiContentKart(job),
    scenePlanContentKart(job)
  ].filter(Boolean).join("");
}

function contentScroll() {
  const section = $("contentSection");
  if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
}

function storyboardScroll() {
  const section = document.querySelector(".storyboard-section");
  if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function render() {
  renderJobs();
  const job = jobs.find((j) => j.id === selectedId) || jobs[0];
  if (!job) { syncExternalAI(jobs, null); setView(activeView); return; }
  selectedId = job.id; renderJobs();
  syncExternalAI(jobs, selectedId);
  if (activeView === "home") { $("emptyState").hidden = true; $("dashboard").hidden = false; }
  if (activeView === "external-ai") return;
  const index = jobs.indexOf(job) + 1;
  const pct = progress(job);
  // {saglayici} yer tutucusu çalışma anında doldurulur: durum adları GEMINI_* kalsa da
  // metin gerçek yönlendirmeyi söylemeli.
  const kaliteAdi = saglayici.saglayiciEtiketi(await saglayici.saglayiciAl("kalite"));
  const status = durumMetni(job).map((x) => String(x).replace("{saglayici}", kaliteAdi));
  $("jobIndex").textContent = `YAYIN ${String(index).padStart(2, "0")}`;
  $("jobId").textContent = job.id.slice(-10);
  $("jobTitle").textContent = job.baslik || job.konu || (job.konu_onerileri ? "Yeni konu masada" : "Başlık hazırlanıyor");
  // Test işi GÖRÜNÜR olmalı: başlık ve açıklama üretilmediği için yayına hazır sanılıp
  // yüklenmesi kolay bir hata olurdu.
  const testEk = job.test_modu ? "⚙ TEST İŞİ (başlık/açıklama/kalite atlandı) — " : "";
  $("jobSummary").textContent = testEk + (job.hata || (job.secilen_konu && job.secilen_konu.aciklama) || status[1]);
  $("progressValue").textContent = pct + "%"; document.querySelector(".status-orbit").style.setProperty("--progress", `${pct * 3.6}deg`);
  $("statusLabel").textContent = status[0]; $("statusDetail").textContent = gorselIlerleme(job)?.metin || status[1];
  const { duraksatildi = false, montajDurum = null } = await chrome.storage.local.get(["duraksatildi", "montajDurum"]);
  $("forceTick").textContent = duraksatildi ? "Devam ettir" : "Akışı şimdi ilerlet";
  $("systemState").textContent = duraksatildi ? "Sistem durdu" : job.durum === "HATA" ? "Müdahale gerekiyor" : job.external_ai_wait ? "AI cevabı bekleniyor" : job.durum === "TAMAM" ? "Yayın hazır" : "Akış canlı";
  $("lastUpdate").textContent = job.guncellendi ? `GÜNCEL ${new Date(job.guncellendi).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}` : "—";
  renderStaleBanner(job);
  renderPipeline(job); renderIdeas(job); renderSenaryo(job); renderContent(job); renderBaslikler(job);
  await renderDetails(job, montajDurum);
  renderJobActions(job);
  const token = ++renderToken; await renderStoryboard(job, token);
}

// Depolama doluluğu. Tamamlanan işlerin görsel/ses blob'ları re-montaj kredi harcamadan
// çalışabilsin diye KASITLI olarak silinmiyor — ama birikim hiç izlenmiyordu. Kota dolduğunda
// IndexedDB yazmaları sessizce patlar; operatörün "Biteni temizle" demesi gereken anı bilmesi lazım.
async function depoGostergesiGuncelle() {
  const el = $("depoGosterge");
  if (!el || !navigator.storage || !navigator.storage.estimate) return;
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    const gb = (b) => (b / 1073741824).toFixed(b >= 1073741824 ? 1 : 2);
    const oran = quota ? usage / quota : 0;
    el.textContent = `DEPO ${gb(usage)} GB${quota ? ` / ${gb(quota)} GB` : ""}`;
    el.classList.toggle("dolu", oran > 0.8);
    if (oran > 0.8) el.title = "Depolama doluyor — biten işleri temizlemeyi düşün (medya otomatik silinmez).";
  } catch (e) { /* kotaya erişilemedi; gösterge kozmetik */ }
}

// Bitmiş işler ayrı anahtarda (jobs_bitmis, bkz. lib/state.js) ve büyük (~15 MB): açık işler her
// adımda değişirken arşivi yeniden okumamak için önbellekte tutulur, yalnız kendisi değişince tazelenir.
let arsivOnbellek = null;
let arsivTazele = true;
async function load() {
  const anahtarlar = ["jobs", "loglar", "ayarlar"];
  if (arsivTazele || !arsivOnbellek) anahtarlar.push("jobs_bitmis");
  arsivTazele = false;
  const data = await chrome.storage.local.get(anahtarlar);
  if (anahtarlar.includes("jobs_bitmis")) arsivOnbellek = data.jobs_bitmis || [];
  jobs = [...arsivOnbellek, ...(data.jobs || [])]
    .sort((a, b) => String(a.olusturuldu || "").localeCompare(String(b.olusturuldu || "")));
  kanalAltyaziVarsayilan = (kanalUygula(data.ayarlar || {}).format || {}).altyaziVarsayilan || null;
  renderLogs(data.loglar || []);
  if (!selectedId || !jobs.some((j) => j.id === selectedId)) selectedId = jobs[0] && jobs[0].id;
  await render();
  depoGostergesiGuncelle();
}

const STALE_ETIKET = {
  gemini: "Kalite kontrolü", baslik: "Başlık/Paket", gorselPromptlar: "Görsel promptlar",
  ses: "Ses", altyazi: "Altyazı", images: "Görseller", mp4: "Video"
};
const STALE_SIRASI = ["gemini", "baslik", "gorselPromptlar", "images", "ses", "altyazi", "mp4"];

function renderStaleBanner(job) {
  const banner = $("staleBanner");
  if (!banner) return;
  const stale = staleDurumu(job);
  if (!stale.length) { banner.hidden = true; return; }

  const adlar = stale.map((s) =>
    s.ad === "images" ? `Görseller (${s.indeksler.length} kare)` : (STALE_ETIKET[s.ad] || s.ad)
  );
  $("staleDetay").textContent = adlar.join(", ");

  const gorselStale = stale.find((s) => s.ad === "images");
  // Stale görseller varken mp4 yenilenmez — FFmpeg eski blob'u tekrar render eder.
  // Önce stale görseller yenilenmelidir (storyboard → "Bu görseli değiştir").
  const ilk = STALE_SIRASI.find((ad) => {
    if (!stale.some((s) => s.ad === ad)) return false;
    if (!ARTIFACT_YENILE_DURUM[ad]) return false;
    if (ad === "mp4" && gorselStale) return false; // stale görsel varken mp4 regen engellendi
    return true;
  });
  const btn = $("staleYenileBtn");
  if (btn) {
    if (ilk) {
      btn.textContent = `Yeniden üret: ${STALE_ETIKET[ilk]}`;
      btn.onclick = () => action({ tip: "artifactYenile", id: job.id, dan: ilk }, `${STALE_ETIKET[ilk]} yeniden başlatıldı.`);
    } else if (gorselStale) {
      // Stale images ve mp4 var ama upstream regen yok — storyboard'a yönlendir.
      btn.textContent = `${gorselStale.indeksler.length} görseli storyboard'dan yenile`;
      btn.onclick = storyboardScroll;
    } else {
      btn.textContent = "Storyboard'dan yeniden üret";
      btn.onclick = storyboardScroll;
    }
  }
  // "Metadata Onar" butonu: gorsel stale varsa goster -- IndexedDB blob mevcutsa kredisiz onarir.
  const onarBtn = $("staleMedyaOnarBtn");
  if (onarBtn) {
    if (gorselStale && gorselStale.indeksler.length) {
      onarBtn.hidden = false;
      onarBtn.onclick = async () => {
        onarBtn.disabled = true;
        onarBtn.textContent = "Onarılıyor…";
        const r = await action({ tip: "artifactKurtar", id: job.id }, null);
        onarBtn.disabled = false;
        if (r && r.ok) {
          toast(`${r.onarilanlar.length} görsel artifact metadata onarıldı. Render'a devam edebilirsiniz.`);
        } else {
          const hata = r && r.hata ? r.hata : "Bilinmeyen hata";
          toast(`Onarım tamamlandı: ${hata}`);
        }
        onarBtn.textContent = "Metadata Onar (Kredisiz)";
      };
    } else {
      onarBtn.hidden = true;
    }
  }
  banner.hidden = false;
}

function renderJobActions(job) {
  $("retryJob").disabled = job.durum !== "HATA";
  $("flowGorselBagla").hidden = !(job.durum === "HATA" && job.flow_belirsiz && job.hata_durum === "FLOW_URETIM");
  $("sesTaskBagla").disabled = !(job.durum === "SESLENDIRME" || (job.durum === "HATA" && job.hata_durum === "SESLENDIRME"));
  // Render sürerken de açık: buton o durumda "render'ı durdurup altyazıya dön" anlamına gelir.
  const renderSuruyor = MONTAJ_DURUMLARI.includes(job.durum);
  // Ses/altyazı yokken basılırsa iş başlık/konu aşamasından doğrudan montaj onayına atlıyordu.
  $("remountJob").disabled = !(renderSuruyor || altyaziyaDonulebilir(job));
  $("remountJob").title = $("remountJob").disabled ? "Ses ve altyazı üretildikten sonra açılır" : "";
  $("remountJob").textContent = renderSuruyor ? "Montajı durdur + altyazı seç" : "Altyazı seç + CapCut projesi kur";
  // Silme her durumda açık: HATA'daki iş eskiden ne buradan ne "Biteni temizle"den silinebiliyordu.
  $("cancelJob").disabled = false;
  $("finishJob").disabled = ["TAMAM", "IPTAL"].includes(job.durum);
  $("finishJob").title = "İş bitmemiş olsa da TAMAM sayar: kalan adımlar atlanır, görseller/ses/metinler korunur";
  // "10 sahne ekle" iş FLOW_URETIM'e geçirir; başlık/prompt onayı beklenirken basılırsa o
  // kapıları atlayıp onaysız kredi harcıyordu. Yalnız görseller üretildikten sonra görünür.
  $("addScenes").hidden = !ekSahneEklenebilir(job);
}

async function action(message, success) {
  try {
    const result = await chrome.runtime.sendMessage(message);
    if (!result || !result.ok) throw new Error((result && result.hata) || "İşlem tamamlanamadı");
    toast(success || "İşlem tamamlandı."); await load(); return result;
  } catch (e) { toast(String(e && e.message || e), true); await load(); return null; }
}

function newJob() {
  action({ tip: "konuEkle", konu: "" }, "Yeni yayın kuyruğa eklendi.");
}

// Test işi: yayın için gereken adımlar (başlık paketi, açıklama, kalite raporu) atlanır.
// Bayrak İŞ ÜZERİNDE saklanır, ayarda değil — akış ortasında mod değişmesin.
function newTestJob() {
  action({ tip: "konuEkle", konu: "", testModu: true }, "Test işi eklendi — başlık/açıklama/kalite adımları atlanacak.");
}

$("newJob").addEventListener("click", newJob); $("emptyNewJob").addEventListener("click", newJob);
$("newTestJob")?.addEventListener("click", newTestJob);
// --- Sağlayıcı canary'leri ------------------------------------------------
// Sonuçlar DOM'a yazılır ama panel render() döngüsünün dışında: kontrol dakikalarca
// sürebilir ve arada gelen storage değişimi sonucu silmemeli.
function saglikYaz(sonuclar, calisiyor) {
  const liste = $("saglikListe");
  if (!liste) return;
  liste.innerHTML = sonuclar.map((s) => {
    // Üç durum: hata (kırmızı), uyarı (sarı — servis sağlam ama dikkat), tamam (yeşil).
    const durum = s.bekliyor ? "bekliyor" : !s.ok ? "hata" : s.uyari ? "uyari" : "ok";
    const isaret = s.bekliyor ? "…" : !s.ok ? "✕" : s.uyari ? "⚠" : "✓";
    return `<div class="saglik-satir ${durum}">
      <span class="saglik-isaret">${isaret}</span>
      <div class="saglik-govde">
        <strong>${escapeHtml(s.ad)}</strong>
        <small>${escapeHtml(s.adim)}</small>
        <span class="saglik-tani">${escapeHtml(s.tani || (s.bekliyor ? "kontrol ediliyor…" : ""))}</span>
      </div>
      ${s.sure != null ? `<span class="saglik-sure">${(s.sure / 1000).toFixed(1)} sn</span>` : ""}
    </div>`;
  }).join("");
  $("saglikBtn").disabled = !!calisiyor;
  $("saglikBtn").textContent = calisiyor ? "Kontrol ediliyor…" : "Sağlayıcıları kontrol et";
}

// Kuşak sayacı: zaman aşımına uğrayan canary arkada koşmaya devam ediyor ve operatör
// tekrar bastığında iki kontrol üst üste binebilir. Yalnızca EN SON başlatılan kontrolün
// sonucu ekrana yazılır; geç gelen eski sonuç sessizce atılır.
let saglikKusak = 0;

async function saglikCalistir() {
  const kusak = ++saglikKusak;
  $("saglikPanel").hidden = false;
  // Bekleme durumunu hemen göster: kontrol sekme açtığı için 10-20 sn sürebiliyor.
  saglikYaz([
    { ad: "Kanal profili", adim: "aktif kanal · disk profili · referans", bekliyor: true },
    { ad: "Kanal üretim ayarları", adim: "YouTube · Flow · provider bağlamı", bekliyor: true },
    { ad: "Claude", adim: "seçili Claude adımları", bekliyor: true },
    { ad: "Flow", adim: "görsel üretimi (KREDİLİ)", bekliyor: true },
    { ad: "GenAIPro", adim: "seslendirme · altyazı (KREDİLİ)", bekliyor: true },
    { ad: "Yardımcı (ffmpeg/ffprobe)", adim: "CapCut draft · ses ölçümü", bekliyor: true },
    { ad: "YouTube Analytics", adim: "Growth Record metrikleri", bekliyor: true },
  ], true);
  try {
    const r = await chrome.runtime.sendMessage({ tip: "saglikKontrol", externalAI: !!jobs.find(j => j.id === selectedId)?.external_ai });
    if (kusak !== saglikKusak) return; // daha yeni bir kontrol başladı — bu sonuç bayat
    if (!r || !r.ok) throw new Error((r && r.hata) || "kontrol başarısız");
    saglikYaz(r.sonuclar, false);
    if (!r.tumu) toast("Bazı sağlayıcılarda sorun var — panele bak.", true);
    else if (r.uyariVar) toast("Sağlayıcılar çalışıyor, bir uyarı var — panele bak.");
    else toast("Tüm sağlayıcılar hazır.");
  } catch (e) {
    if (kusak !== saglikKusak) return;
    saglikYaz([{ ad: "Kontrol", adim: "", ok: false, tani: String((e && e.message) || e) }], false);
    toast(String((e && e.message) || e), true);
  }
}

$("saglikBtn").addEventListener("click", saglikCalistir);
$("saglikKapat").addEventListener("click", () => { $("saglikPanel").hidden = true; });

$("refresh").addEventListener("click", load);
$("forceTick").addEventListener("click", () => action({ tip: "tik" }, "Akış ilerletildi."));
$("openSettings").addEventListener("click", () => setView("settings"));
$("openAnalytics")?.addEventListener("click", () => {
  const job = jobs.find((j) => j.id === selectedId);
  if (!job) return;
  contentOpen = true;
  try { localStorage.setItem("ytp.contentOpen", "1"); } catch (e) {}
  renderContent(job);
  const kart = document.querySelector('[data-content-card="publish"]');
  if (kart) kart.scrollIntoView({ behavior: "smooth", block: "center" }); else contentScroll();
});
$("openContent").addEventListener("click", () => {
  const job = jobs.find((j) => j.id === selectedId);
  if (!job) return;
  contentOpen = true;
  try { localStorage.setItem("ytp.contentOpen", "1"); } catch (e) {}
  renderContent(job);
  contentScroll();
});
$("contentClose")?.addEventListener("click", () => {
  contentOpen = !contentOpen;
  try { localStorage.setItem("ytp.contentOpen", contentOpen ? "1" : "0"); } catch (e) {}
  const job = jobs.find((j) => j.id === selectedId);
  if (job) renderContent(job);
});
$("storyboardToggle")?.addEventListener("click", async () => {
  storyboardAcik = !storyboardAcik;
  const job = jobs.find((j) => j.id === selectedId);
  if (!job) return;
  const token = ++renderToken;
  await renderStoryboard(job, token);
  if (!storyboardAcik) storyboardScroll();
});
$("contentGrid")?.addEventListener("click", async (ev) => {
  const job = jobs.find((j) => j.id === selectedId);
  if (!job) return;
  const grid = $("contentGrid");
  const btn = ev.target.closest("button");
  if (!btn || !grid.contains(btn)) return;

  const field = btn.dataset.contentSave || btn.dataset.contentCopy;
  if (field) {
    const textarea = grid.querySelector(`[data-content-field="${CSS.escape(field)}"]`);
    const value = textarea ? textarea.value : "";
    if (btn.dataset.contentSave) await jobPatchKaydet(job, { [field]: value.trim() }, "İçerik kaydedildi.");
    else await metinKopyala(value);
    return;
  }

  if (btn.hasAttribute("data-package-save")) {
    const mevcut = Array.isArray(job.baslik_paketleri) ? job.baslik_paketleri : [];
    const paketler = mevcut.map((p, ix) => {
      const temiz = {};
      for (const [alan] of PAKET_ALANLARI) {
        temiz[alan] = (grid.querySelector(`[data-package-index="${ix}"][data-package-field="${alan}"]`)?.value || "").trim();
      }
      return temiz;
    });
    await jobPatchKaydet(job, { baslik_paketleri: paketler }, "Yayın paketi kaydedildi.");
    return;
  }

  if (btn.dataset.packageCopy != null) {
    const ix = Number(btn.dataset.packageCopy);
    const baslik = grid.querySelector(`[data-package-index="${ix}"][data-package-field="baslik"]`)?.value || "";
    const kapak = grid.querySelector(`[data-package-index="${ix}"][data-package-field="kapakYazisi"]`)?.value || "";
    await metinKopyala([baslik.trim(), kapak.trim()].filter(Boolean).join("\n"));
    return;
  }

  if (btn.hasAttribute("data-description-save")) {
    await jobPatchKaydet(job, {
      aciklama: grid.querySelector('[data-content-field="aciklama"]')?.value.trim() || "",
      kaynakca: grid.querySelector('[data-content-field="kaynakca"]')?.value.trim() || "",
      bolumler: grid.querySelector('[data-content-field="bolumler"]')?.value.trim() || ""
    }, "Açıklama paketi kaydedildi.");
    return;
  }

  if (btn.hasAttribute("data-publish-save")) {
    const videoId = (grid.querySelector('[data-publish-field="youtube_video_id"]')?.value || "").trim();
    const publishedAt = isoFromDatetimeLocal(grid.querySelector('[data-publish-field="published_at"]')?.value || "");
    if (videoId && !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      toast("YouTube video ID 11 karakter olmalı.", true);
      return;
    }
    await jobPatchKaydet(job, { youtube_video_id: videoId, published_at: publishedAt }, "Yayın eşleşmesi kaydedildi.");
    return;
  }

  if (btn.hasAttribute("data-analytics-fetch")) {
    await action({ tip: "analyticsCek", id: job.id }, "Analytics güncellendi.");
    return;
  }

  // Önbellekteki sahne planı: ↺ onu korur. Bu yol planı ve final videoyu siler, iş montaj
  // onayına döner; bir sonraki montaj planı (çapa ya da LLM) yeniden kurar. Kredi harcamaz.
  if (btn.hasAttribute("data-scene-plan-clear")) {
    await action({ tip: "artifactYenile", id: job.id, dan: "mp4" }, "Sahne planı silindi — montajı yeniden onayla.");
    return;
  }

  if (btn.hasAttribute("data-description-copy")) {
    const sorumlulukReddi = await sorumlulukReddiOku();
    const aciklama = grid.querySelector('[data-content-field="aciklama"]')?.value.trim() || "";
    const kaynakca = grid.querySelector('[data-content-field="kaynakca"]')?.value.trim() || "";
    const bolumler = grid.querySelector('[data-content-field="bolumler"]')?.value.trim() || "";
    await metinKopyala([
      aciklama,
      kaynakca ? (await kaynakBasligi()) + "\n" + kaynakca : "",
      bolumler,
      sorumlulukReddi.trim()
    ].filter(Boolean).join("\n\n"), "Yayın açıklaması kopyalandı.");
    return;
  }

  if (btn.hasAttribute("data-visual-save")) {
    const card = btn.closest("[data-content-card]");
    const ta = grid.querySelector("[data-visual-prompts]");
    const { promptlar, capalar } = gorselPromptSatirlariniAyir(ta?.value || "", job.gorsel_promptlar || [], job.gorsel_capalar || []);
    if (card?.dataset.countLocked === "1" && promptlar.length !== Number(card.dataset.promptCount || 0)) {
      toast("Flow üretimi başladığı için prompt sayısı değişemez; yalnızca metinleri düzelt.", true);
      return;
    }
    await jobPatchKaydet(job, { gorsel_promptlar: promptlar, gorsel_capalar: capalar }, "Görsel promptları kaydedildi.");
    return;
  }

  if (btn.hasAttribute("data-visual-anchor-refresh")) {
    if (!confirm("Mevcut görsel promptları korunup yalnızca zamanlama çapaları yeniden yazılsın mı?")) return;
    await action({ tip: "gorselCapaYenile", id: job.id }, "Çapalar yenilendi; görsel promptları korunuyor.");
    return;
  }

  if (btn.hasAttribute("data-visual-copy")) {
    const ta = grid.querySelector("[data-visual-prompts]");
    await metinKopyala(ta?.value || "");
  }
});

$("senaryoAlan").addEventListener("input", () => {
  const job = jobs.find((j) => j.id === selectedId);
  if (!job) return;
  senaryoTaslak = { jobId: job.id, metin: $("senaryoAlan").value };
  renderSenaryo(job); // sayaç + Kaydet düğmesi anında güncellensin
});

$("senaryoGeriAl").addEventListener("click", () => {
  const job = jobs.find((j) => j.id === selectedId);
  if (!job) return;
  senaryoTaslak = { jobId: job.id, metin: null };
  $("senaryoAlan").value = String(job.senaryo || "");
  renderSenaryo(job);
});

$("senaryoKaydet").addEventListener("click", async () => {
  const job = jobs.find((j) => j.id === selectedId);
  if (!job || senaryoTaslak.jobId !== job.id || senaryoTaslak.metin === null) return;
  const metin = senaryoTaslak.metin.trim();
  if (!metin) { toast("Senaryo boş bırakılamaz.", true); return; }
  const uyari = senaryoUyariMetni(job);
  if (uyari && !confirm(`${uyari}\n\nYine de kaydedilsin mi?`)) return;
  $("senaryoKaydet").disabled = true;
  // Taslak ÖNCE düşürülür: action() kendi içinde load() çağırıyor ve taslak dururken
  // renderSenaryo kayıtlı metni göstermez. Kayıt başarısız olursa geri konur — kullanıcının
  // yazdığı metin, kaydedilemediği hâlde ekrandan silinmemeli.
  const yedek = senaryoTaslak;
  senaryoTaslak = { jobId: null, metin: null };
  const r = await action({ tip: "jobPatch", id: job.id, degisiklikler: { senaryo: metin } }, "Senaryo kaydedildi.");
  if (!r) {
    senaryoTaslak = yedek;
    renderSenaryo(job);
  }
});
$("renewIdeas").addEventListener("click", () => selectedId && action({ tip: "konuYenile", id: selectedId }, "15 yeni fikir hazırlandı."));
$("baslikOnayla").addEventListener("click", async () => {
  const job = jobs.find((j) => j.id === selectedId);
  if (!job || baslikSecim.jobId !== job.id) return;
  // Background indeks bekler: öneri nesnesi kapak yazılarını da taşıyor, metinden geri
  // eşleme yapılırsa o alanlar kaybolur.
  const indeksler = baslikSecim.indeksler.slice().sort((a, b) => a - b);
  const basliklar = indeksler.map((i) => baslikMetni((job.baslik_onerileri || [])[i])).filter(Boolean);
  if (basliklar.length !== BASLIK_SECIM_ADEDI) { toast(`Tam ${BASLIK_SECIM_ADEDI} başlık seçmelisin.`, true); return; }
  if (!confirm(`Bu 3 başlık A/B/C olarak kullanılsın mı?\n\nA: ${basliklar[0]}\nB: ${basliklar[1]}\nC: ${basliklar[2]}`)) return;
  $("baslikOnayla").disabled = true;
  const r = await action({ tip: "baslikSec", id: job.id, indeksler }, "Başlıklar seçildi; görsel promptlarına geçiliyor.");
  if (r) baslikSecim = { jobId: null, indeksler: [] };
  else baslikOnayDurumu();
});
$("approveButton").addEventListener("click", async (e) => {
  if (!selectedId) return;
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const job = jobs.find((j) => j.id === selectedId);
    // Video onayında altyazı taslağı atomik olarak gönder; diğer onay adımlarında taslak yoktur.
    const msg = { tip: "onayVer", id: selectedId };
    if (job && job.durum === "ONAY_BEKLIYOR_PROMPT") {
      msg.medyaStratejisi = { mod: medyaTaslak.mod };
      // Kural dışı prompt varsa background onayı reddeder; operatör gördükten sonra açıkça geçebilir.
      const on = await chrome.runtime.sendMessage(msg).catch((err) => ({ ok: false, hata: String(err && err.message || err) }));
      if (on && on.ok) { toast("Onay verildi; akış devam ediyor."); await load(); return; }
      if (on && on.kontrolEngel && window.confirm(on.hata + "\n\nFlow kredisi harcanacak. Yine de onaylansın mı?")) {
        await action({ ...msg, kontrolRagmen: true }, "Kontrol uyarısına rağmen onaylandı.");
      } else if (on && !on.kontrolEngel) toast(on.hata || "İşlem tamamlanamadı", true);
      await load();
      return;
    }
    if (job && job.durum === "ONAY_BEKLIYOR_VIDEO") msg.altyaziStili = { preset: altyaziTaslak.preset, animation: altyaziTaslak.animation, mode: altyaziTaslak.mode, fontSize: altyaziTaslak.fontSize, primaryColour: altyaziTaslak.primaryColour,
      ...(altyaziTaslak.kapali ? { kapali: true } : {}),
      // Animasyon KAPALIYKEN seçim gönderilmiyor: üretici zaten animasyonu düşürüyor, ama
      // kaydedilmiş bir ad sonradan "seçtim ama olmadı" karışıklığı yaratırdı.
      ...(altyaziTaslak.animation === "fade" && altyaziTaslak.mode !== "active_word" ? {
        ...(altyaziTaslak.animasyonGiris ? { animasyonGiris: altyaziTaslak.animasyonGiris } : {}),
        ...(altyaziTaslak.animasyonCikis ? { animasyonCikis: altyaziTaslak.animasyonCikis } : {}),
      } : {}) };
    await action(msg, "Onay verildi; akış devam ediyor.");
  } finally {
    btn.disabled = false;
  }
});
$("geminiRaporToggle").addEventListener("click", () => {
  geminiRaporAcik = !geminiRaporAcik;
  const gate = $("geminiGate");
  gate.classList.toggle("rapor-acik", geminiRaporAcik);
  $("geminiRaporToggle").textContent = geminiRaporAcik ? "Kapat ↑" : "Raporu gör ↓";
});
$("geminiOnaylaBtn").addEventListener("click", async (e) => {
  if (!selectedId) return;
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const kaliteAdi = saglayici.saglayiciEtiketi(await saglayici.saglayiciAl("kalite"));
    await action({ tip: "geminiOnayla", id: selectedId }, `${kaliteAdi} raporu onaylandı; devam ediyor.`);
  } finally { btn.disabled = false; }
});
$("geminiDuzeltBtn").addEventListener("click", async () => {
  if (!selectedId) return;
  const duzeltAdi = saglayici.saglayiciEtiketi(await saglayici.saglayiciAl("senaryo"));
  if (!confirm("Editörün bulduğu hatalar senaryo sağlayıcısına gönderilecek ve senaryo yeniden yazılacak. Devam?")) return;
  const btn = $("geminiDuzeltBtn");
  btn.disabled = true;
  try { await action({ tip: "geminiDuzelt", id: selectedId }, `Düzeltme kuyruğa alındı; ${duzeltAdi} yeniden yazıyor.`); }
  finally { btn.disabled = false; }
});
$("sesTaskBagla").addEventListener("click", () => {
  if (!selectedId) return;
  // Zaman aşımına düşen ya da işten silinmiş ama GenAIPro'da tamamlanmış sesi kurtarır.
  const taskId = (window.prompt("GenAIPro task id (ses görevinin kimliği):") || "").trim();
  if (taskId) action({ tip: "sesTaskAta", id: selectedId, taskId }, "Ses görevi işe bağlandı; ses ve altyazı bu görevden çekilecek.");
});
$("shortsYaz").addEventListener("click", () => {
  if (!selectedId) return;
  action({ tip: "shortsYaz", id: selectedId, adet: 3 }, "Shorts metinleri yazılıyor; hazır olunca burada görünecek.");
});
$("kapakUret").addEventListener("click", async () => {
  if (!selectedId) return;
  const job = jobs.find((j) => j.id === selectedId);
  const yalnizIndir = job && job.kapak_uretim && job.kapak_uretim.durum === "indirme_bekliyor";
  if (!yalnizIndir && !window.confirm("Her A/B/C paketi için Flow'da bir kapak görseli üretilecek. Flow kredisi harcanır. Devam edilsin mi?")) return;
  const msg = { tip: "kapakUret", id: selectedId };
  const r = await chrome.runtime.sendMessage(msg).catch((err) => ({ ok: false, hata: String(err && err.message || err) }));
  if (r && r.ok) { toast(yalnizIndir ? "Kapaklar indiriliyor." : "Kapak üretimi başladı; bitince burada görünecek."); await load(); return; }
  if (r && r.belirsiz && window.confirm(r.hata)) {
    await action({ ...msg, zorla: true }, "Kapak üretimi yeniden başladı.");
    return;
  }
  toast((r && r.hata) || "Kapak üretimi başlatılamadı", true);
});
$("retryJob").addEventListener("click", () => {
  if (!selectedId) return;
  const job = jobs.find((j) => j.id === selectedId);
  const flowBelirsiz = job?.flow_belirsiz && job.hata_durum === "FLOW_URETIM";
  if (flowBelirsiz && !window.confirm("Flow projesinde bu denemeye ait yeni görsel OLMADIĞINI kontrol ettiniz mi?\n\nDevam etmek bekleyen promptu yeniden gönderir ve Flow kredisi harcayabilir. Görsel oluştuysa İptal'e basın.")) return;
  action({ tip: "yenidenDene", id: selectedId, ...(flowBelirsiz ? { flowUretimiYokOnayi: true } : {}) },
    "İş kaldığı yerden yeniden denenecek.");
});
$("flowGorselBagla").addEventListener("click", async () => {
  if (!selectedId) return;
  const id = selectedId;
  const r = await chrome.runtime.sendMessage({ tip: "flowKurtarmaAdayi", id })
    .catch((e) => ({ ok: false, hata: String(e?.message || e) }));
  if (!r?.ok) { toast(r?.hata || "Flow görseli okunamadı", true); return; }
  const aciklama = r.caption ? `\nGörsel: ${r.caption}` : "";
  const hedef = r.adet > 1
    ? `Flow projesinin en üstündeki ${r.adet} görsel bu işin aynı anda gönderilmiş ${r.adet} sahnesine (alttan üste gönderim sırasıyla) bağlansın mı?`
    : "Flow projesinin en üstündeki görsel bu işin bekleyen sahnesine bağlansın mı?";
  if (!window.confirm(`${hedef}\nProje: ${r.projectId}${aciklama}\n\nYeni üretim yapılmaz. Görsellerin doğru sahnelere ait olduğunu kontrol edin.`)) return;
  await action({ tip: "yenidenDene", id, flowUretilenMediaId: r.mediaId, flowUretilenOnayi: true },
    "Üretilmiş Flow görseli işe bağlandı; yeniden üretilmiyor.");
});
$("remountJob").addEventListener("click", async () => {
  if (!selectedId) return;
  const job = jobs.find((j) => j.id === selectedId);
  if (!job) return;
  // Montaj sürüyorsa önce onu kes: görsel/ses korunur, kredi harcanmaz.
  if (MONTAJ_DURUMLARI.includes(job.durum)) {
    // export_bekliyor'da süren bir render YOK: iş CapCut'ta Export'a basmanı bekliyor.
    // "Süren render durdurulacak" demek operatörü yanıltıyordu.
    const mesaj = job.render_asama === "export_bekliyor"
      ? "CapCut export beklemesi bırakılacak ve altyazı seçimine dönülecek.\nYeni montaj turunda proje güncel şablonla yeniden kurulur.\nGörseller ve ses korunur, kredi harcanmaz. Devam?"
      : "CapCut proje hazırlığı durdurulacak ve altyazı seçimine dönülecek.\nGörseller ve ses korunur, kredi harcanmaz. Devam?";
    if (!confirm(mesaj)) return;
    await action({ tip: "renderIptal", id: selectedId }, "Render durduruluyor — altyazı seçimine dönülüyor.");
    return;
  }
  await action({ tip: "adimaDon", id: selectedId, hedef: "ONAY_BEKLIYOR_VIDEO" }, "Altyazı stilini seçip montajı onayla.");
});
$("finishJob").addEventListener("click", async () => {
  if (!selectedId) return;
  const job = jobs.find((j) => j.id === selectedId);
  if (!job) return;
  const asama = String(durumMetni(job)[0]).replace("{saglayici}", "").trim();
  const ek = job.durum === "FFMPEG_MONTAJ" && job.render_asama === "export_bekliyor"
    ? "\nCapCut export beklemesi bırakılır; videoyu CapCut'tan kendin aldıysan sorun yok."
    : "\nBu aşamadan sonraki adımlar (ses, montaj…) çalışmaz; MP4 üretilmez.";
  if (!confirm(`İş "${asama}" aşamasında. Yine de TAMAM sayılsın mı?${ek}\nGörseller, ses ve metinler korunur; silinmez.`)) return;
  const r = await action({ tip: "jobBitir", id: selectedId }, "İş bitirildi.");
  if (r && r.beklemede) toast("Süren adım bitince iş tamamlanacak (en geç birkaç dakika).");
});
$("cancelJob").addEventListener("click", async () => {
  const job = jobs.find((j) => j.id === selectedId);
  const uyari = job && job.durum === "TAMAM"
    ? "Bu iş ve tüm görsel/ses dosyaları silinecek; yeniden montaj yapılamaz. Silinsin mi?"
    : "Bu iş ve üretilmiş görsel/ses dosyaları silinecek. Silinsin mi?";
  if (!selectedId || !confirm(uyari)) return;
  await action({ tip: "jobIptal", id: selectedId }, "İş silindi.");
});
$("cleanDone").addEventListener("click", () => {
  // Tamamlanan işlerin görsel/ses dosyaları da silinir — kazara tıklama geri alınamaz.
  const n = jobs.filter((j) => j.durum === "TAMAM" || j.durum === "IPTAL").length;
  if (!n) { toast("Temizlenecek biten iş yok."); return; }
  if (!confirm(`${n} biten iş ve tüm görsel/ses dosyaları silinecek; yeniden montaj yapılamaz. Hata almış işlere dokunulmaz. Devam?`)) return;
  action({ tip: "gecmisiTemizle" }, "Biten işler temizlendi.");
});
$("openPromptEditor").addEventListener("click", () => setView("prompts"));
async function loglariTemizle() {
  await chrome.storage.local.set({ loglar: [] });
  renderLogs([]);
  toast("Akış kaydı temizlendi.");
}
$("clearLogs").addEventListener("click", loglariTemizle);
$("emptyClearLogs").addEventListener("click", loglariTemizle);
$("addScenes").addEventListener("click", async () => {
  if (!selectedId) return;
  // Kare sayısı işin PİNLİ çarpanından: x2 kapalı işte "20 görsel" yazmak yalan oluyordu.
  const job = jobs.find((j) => j.id === selectedId);
  const carpan = Math.max(1, Number(job && job.flow_prompt_carpan) || 1);
  const adet = 10;
  const kare = adet * carpan;
  if (!confirm(`Storyboard'a senaryoyla uyumlu ${adet} yeni sahne promptu eklensin mi? ${carpan > 1 ? `Flow x${carpan} aktif olduğu için ${kare} görsel üretilecek.` : `${kare} görsel üretilecek.`}`)) return;
  $("addScenes").disabled = true;
  const result = await action({ tip: "gorselPromptEkle", id: selectedId, adet }, `${kare} yeni görsel üretim kuyruğuna eklendi.`);
  $("addScenes").disabled = false;
  if (result) toast(`${result.eklenen || kare} yeni görsel sırayla Flow'da üretilecek.`);
});

async function ayarlariYukle() {
  // Diskten gelen kanal profili (önbellek) uygulanmış hâli göster: "Yükle" bölümün tamamını doldursun
  // (Claude/Flow/GenAIPro/port da kanalın). API anahtarları profilde yok, yerel değer kalır.
  const { ayarlar: hamAyarlar = {} } = await chrome.storage.local.get("ayarlar");
  const ayarlar = kanalUygula(hamAyarlar);
  const c = ayarlar.claude || {};
  $("claudeProjeUrl").value = c.projectUrl || "";
  $("claudeModel").value = c.model || "";
  const f = ayarlar.flow || {};
  $("flowProjeUrl").value = f.projectUrl || "";
  $("flowReferansId").value = f.referansMediaId || "";
  const t = ayarlar.genaipro || {};
  $("ttsApiKey").value = t.apiKey || "";
  $("ttsVoiceId").value = t.voiceId || "";
  $("ttsModel").value = t.modelId || "";
  $("ttsParcala").checked = t.parcala === true;
  const y = ayarlar.youtube || {};
  $("kanalUrl").value = y.kanalUrl || "";
  const ya = ayarlar.youtubeAnalytics || {};
  $("ytAnalyticsAccessToken").value = ya.accessToken || "";
  $("ytAnalyticsClientId").value = ya.clientId || "";
  $("ytAnalyticsClientSecret").value = ya.clientSecret || "";
  $("ytAnalyticsRefreshToken").value = ya.refreshToken || "";
  const fm = ayarlar.format || {};
  formatKareUst = fm.kareUst ?? null;
  $("yardimciPort").value = (ayarlar.ffmpeg && ayarlar.ffmpeg.port) || 8765;
  $("gorselAdet").value = fm.gorselAdet || "";
  $("kelimeBasinaKare").value = fm.kelimeBasinaKare || FORMAT_VARSAYILAN.kelimeBasinaKare;
  $("gorselOtomatik").checked = Number(fm.kelimeBasinaKare ?? FORMAT_VARSAYILAN.kelimeBasinaKare) > 0;
  $("kelimeMin").value = fm.kelimeMin || "";
  $("sesHizi").value = fm.sesHizi || "";
  $("cikisSure").value = fm.cikisSure == null ? "" : fm.cikisSure;
  $("zoomSon").value = fm.zoomSon != null ? fm.zoomSon : FORMAT_VARSAYILAN.zoomSon;
  formatOzetGuncelle();
}

async function promptFormatYukle() {
  const { ayarlar = {} } = await chrome.storage.local.get("ayarlar");
  const f = Object.assign({}, FORMAT_VARSAYILAN, ayarlar.format || {});
  $("promptDil").value = f.dil;
  $("promptGorselAdet").value = f.gorselAdet;
  $("promptKelimeMin").value = f.kelimeMin;
  $("promptKelimeMax").value = f.kelimeMax;
  $("promptGorselOtomatik").checked = Number(f.kelimeBasinaKare) > 0;
  $("promptKelimeBasinaKare").value = Number(f.kelimeBasinaKare) > 0 ? f.kelimeBasinaKare : FORMAT_VARSAYILAN.kelimeBasinaKare;
  $("promptFlowX2").checked = Number(f.flowCarpan) > 1;
  $("promptPersona").value = f.persona;
  $("promptSorumlulukReddi").value = f.sorumlulukReddi || "";
  $("promptPersonaAktif").checked = !!f.personaAktif;
  $("promptKanalStil").value = f.kanalStil || "";
  $("promptSenaryoRegister").value = f.senaryoRegister || "";
  $("promptGorselStil").value = f.gorselStil || "";
  $("promptSahneTipleriAktif").checked = !!f.sahneTipleriAktif;
  $("promptSahneTipleri").value = f.sahneTipleri || "";
  $("promptKapakFormulu").value = f.kapakFormulu || "";
  $("promptEkranMetniAktif").checked = !!f.ekranMetniAktif;
  $("promptEkranMetni").value = f.ekranMetni || "";
}

function promptDurum(el, metin) {
  el.textContent = metin;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 1500);
}

async function promptEkraniYukle() {
  await promptFormatYukle();
  const hepsi = await promptlar.hepsi();
  const anahtarlar = Object.keys(hepsi).sort((a, b) => {
    const na = parseFloat(hepsi[a].sira) || 0, nb = parseFloat(hepsi[b].sira) || 0;
    return na !== nb ? na - nb : String(hepsi[a].sira).length - String(hepsi[b].sira).length;
  });
  // Hedef sağlayıcı STATİK metadata'dan değil GERÇEK yönlendirmeden okunur; yoksa
  // "Kalite = Claude" seçiliyken kart "Gemini" yazmaya devam ediyordu.
  const hedefler = {};
  for (const k of anahtarlar) hedefler[k] = await saglayici.promptHedefi(k);
  $("promptList").innerHTML = anahtarlar.map((k) => {
    const p = hepsi[k];
    const vars = (p.yerTutucular || []).map((v) => `<span>${escapeHtml(v)}</span>`).join("");
    return `<article class="prompt-card" data-prompt="${escapeHtml(k)}">
      <h3>${escapeHtml(p.ad)}${p.ozel ? '<span class="prompt-badge">özel</span>' : ""}</h3>
      <div class="prompt-meta"><span>Adım ${escapeHtml(p.sira || "-")}</span><span>${escapeHtml(hedefler[k] || "-")}</span></div>
      <p>${escapeHtml(p.nezaman || p.aciklama || "")}</p>
      <div class="prompt-vars">${vars}</div>
      <textarea spellcheck="false">${escapeHtml(p.metin)}</textarea>
      <div class="prompt-actions"><button data-save="${escapeHtml(k)}">Kaydet</button><button data-reset="${escapeHtml(k)}">Varsayılana dön</button><span class="prompt-state"></span></div>
    </article>`;
  }).join("");
  $("promptList").querySelectorAll("[data-save]").forEach((btn) => btn.addEventListener("click", () => promptKaydet(btn.dataset.save, btn)));
  $("promptList").querySelectorAll("[data-reset]").forEach((btn) => btn.addEventListener("click", () => promptSifirla(btn.dataset.reset, btn)));
}

async function promptKaydet(key, btn) {
  const kart = btn.closest(".prompt-card");
  const ta = kart.querySelector("textarea");
  const durum = kart.querySelector(".prompt-state");
  const hepsi = await promptlar.hepsi();
  const p = hepsi[key];
  // null = "bu anahtarı varsayılana döndür" (birlestir null'ı yazar, promptlar.js boşu yok sayar).
  const deger = (!ta.value.trim() || ta.value === p.varsayilan) ? null : ta.value;
  const r = await chrome.runtime.sendMessage({ tip: "ayarPatch", yama: { promptlar: { [key]: deger } } }).catch(() => null);
  if (!r || !r.ok) { toast("Prompt kaydedilemedi: " + ((r && r.hata) || "cevap yok"), true); return; }
  promptDurum(durum, "kaydedildi");
}

async function promptSifirla(key, btn) {
  const kart = btn.closest(".prompt-card");
  const durum = kart.querySelector(".prompt-state");
  const r = await chrome.runtime.sendMessage({ tip: "ayarPatch", yama: { promptlar: { [key]: null } } }).catch(() => null);
  if (!r || !r.ok) { toast("Varsayılana dönülemedi: " + ((r && r.hata) || "cevap yok"), true); return; }
  const hepsi = await promptlar.hepsi();
  kart.querySelector("textarea").value = hepsi[key].varsayilan;
  promptDurum(durum, "varsayılana döndü");
}

$("saveSettings").addEventListener("click", async () => {
  let flowProje;
  try { flowProje = flowProjeCoz($("flowProjeUrl").value); }
  catch (e) { toast(e.message, true); return; }
  // genaipro nesnesi alan bazlı birleştirmede BÜTÜN olarak değişiyor: speed/stability/similarity/style
  // gibi arayüzde alanı olmayan değerler her kayıtta siliniyordu (2026-10-15). Mevcut nesne korunur.
  const { ayarlar: mevcut = {} } = await chrome.storage.local.get("ayarlar");
  // Bu ekran yalnızca KENDİ alanlarını gönderir; background alan bazlı birleştirir ve
  // dokunulmayan her şeyi (özellikle ayarlar.promptlar) korur. Nesneyi burada sıfırdan kurmak
  // Prompt Merkezi'ndeki tüm şablonları siliyordu.
  const yama = {
    // Motor SÜREN işe uygulanmaz: iş üzerinde sabitlenmiş durumda. Değişiklik ancak
    // yeni bir montaj turunda (↺) geçerli olur — montajTuruYenile() motoru düşürüyor.
    // Yardımcı portu: ayarlar.ffmpeg.port her yerde okunuyordu (helper-istemci.taban) ama
    // arayüzde alanı yoktu; ikinci kanalın yardımcısı 8766'da açılınca eklenti 8765'e takılıyordu.
    // Geçersiz değer varsayılana düşer, alan boş bırakılırsa da 8765.
    ffmpeg: { port: (() => { const p = parseInt($("yardimciPort").value, 10); return p >= 1024 && p <= 65535 ? p : 8765; })() },
    claude: { projectUrl: $("claudeProjeUrl").value.trim(), projectUuid: projeUuidCikar($("claudeProjeUrl").value.trim()), model: $("claudeModel").value.trim() || "claude-sonnet-5" },
    flow: { ...flowProje, referansMediaId: $("flowReferansId").value.trim() },
    genaipro: { ...(mevcut.genaipro || {}), apiKey: $("ttsApiKey").value.trim(), voiceId: $("ttsVoiceId").value.trim(), modelId: $("ttsModel").value.trim() || "eleven_multilingual_v2", parcala: $("ttsParcala").checked },
    youtube: { kanalUrl: $("kanalUrl").value.trim() },
    youtubeAnalytics: {
      accessToken: $("ytAnalyticsAccessToken").value.trim(),
      clientId: $("ytAnalyticsClientId").value.trim(),
      clientSecret: $("ytAnalyticsClientSecret").value.trim(),
      refreshToken: $("ytAnalyticsRefreshToken").value.trim(),
    },
    format: {
      gorselAdet: Number($("gorselAdet").value) || FORMAT_VARSAYILAN.gorselAdet,
      kelimeBasinaKare: $("gorselOtomatik").checked ? (Number($("kelimeBasinaKare").value) || FORMAT_VARSAYILAN.kelimeBasinaKare) : 0,
      kelimeMin: Number($("kelimeMin").value) || FORMAT_VARSAYILAN.kelimeMin,
      sesHizi: Math.min(1.2, Math.max(0.7, Number($("sesHizi").value) || FORMAT_VARSAYILAN.sesHizi)),
      cikisSure: $("cikisSure").value === "" ? FORMAT_VARSAYILAN.cikisSure : Math.min(40, Math.max(0, Number($("cikisSure").value) || 0)),
      zoomSon: Number($("zoomSon").value) || FORMAT_VARSAYILAN.zoomSon
    }
  };
  // Adres girilmiş ama içinden proje kimliği ÇIKMAMIŞSA sessiz kalma. Eskiden kayıt "tamam"
  // diyordu, kırılma ise saatler sonra akışın ortasında "proje seçilmedi" diye geliyordu —
  // operatör adresi girdiğinden emin olduğu için yanlış yerde arıyordu. Servisler adres
  // biçimini değiştirdikçe (Flow tam bunu yaptı) bu uyarı ilk savunma hattı.
  const kimliksiz = [["Claude", yama.claude.projectUrl, yama.claude.projectUuid],
                     ["Flow", yama.flow.projectUrl, yama.flow.projectId]]
    .filter(([, url, id]) => url && !id).map(([ad]) => ad);
  // kanalaYaz: kanal bölümleri aktif kanalın diskine de yazılır (disk asıl kaynak; yazılmasa diskten
  // gelen profil bu kaydı ezerdi). Anahtarlar ayrıca secrets/anahtarlar.json'a gider.
  const c = await chrome.runtime.sendMessage({ tip: "ayarPatch", yama, kanalaYaz: true });
  if (!(c && c.ok)) return toast("Ayarlar kaydedilemedi: " + ((c && c.hata) || "bilinmeyen"), true);
  if (c.kanalUyari || c.anahtarUyari) return toast("Kaydedildi ama " + [c.kanalUyari, c.anahtarUyari].filter(Boolean).join(" · "), true);
  toast(kimliksiz.length
    ? "Kaydedildi — ama " + kimliksiz.join(" ve ") + " adresinden proje kimliği çıkmadı, adresi kontrol et."
    : "Ayarlar kaydedildi.", kimliksiz.length > 0);
});

["gorselAdet", "kelimeMin", "kelimeBasinaKare"].forEach((id) => $(id).addEventListener("input", formatOzetGuncelle));
$("gorselOtomatik").addEventListener("change", formatOzetGuncelle);
$("promptFormatSave").addEventListener("click", async () => {
  const promptKelimeBasinaKare = (() => {
    const v = parseInt($("promptKelimeBasinaKare").value, 10);
    return Number.isFinite(v) && v > 0 ? v : FORMAT_VARSAYILAN.kelimeBasinaKare;
  })();
  const kayit = await chrome.runtime.sendMessage({ tip: "ayarPatch", yama: { format: {
    dil: $("promptDil").value.trim() || FORMAT_VARSAYILAN.dil,
    gorselAdet: parseInt($("promptGorselAdet").value, 10) || FORMAT_VARSAYILAN.gorselAdet,
    kelimeMin: parseInt($("promptKelimeMin").value, 10) || FORMAT_VARSAYILAN.kelimeMin,
    kelimeMax: parseInt($("promptKelimeMax").value, 10) || FORMAT_VARSAYILAN.kelimeMax,
    // 0 gecerli bir deger: "kapali" demek, o yuzden || ile varsayilana dusurulmez.
    // Kutu isareti carpana cevrilir: acik = 2 varyant, kapali = tek uretim.
    flowCarpan: $("promptFlowX2").checked ? 2 : 1,
    kelimeBasinaKare: $("promptGorselOtomatik").checked ? promptKelimeBasinaKare : 0,
    persona: $("promptPersona").value.trim(),
    personaAktif: $("promptPersonaAktif").checked,
    sorumlulukReddi: $("promptSorumlulukReddi").value.trim(),
    kanalStil: $("promptKanalStil").value.trim(),
    senaryoRegister: $("promptSenaryoRegister").value.trim(),
    gorselStil: $("promptGorselStil").value.trim(),
    sahneTipleriAktif: $("promptSahneTipleriAktif").checked,
    sahneTipleri: $("promptSahneTipleri").value.trim(),
    kapakFormulu: $("promptKapakFormulu").value.trim(),
    ekranMetniAktif: $("promptEkranMetniAktif").checked,
    ekranMetni: $("promptEkranMetni").value.trim()
  } } }).catch(() => null);
  if (!kayit || !kayit.ok) { toast("Prompt formatı kaydedilemedi: " + ((kayit && kayit.hata) || "cevap yok"), true); return; }
  await ayarlariYukle();
  toast("Prompt formatı kaydedildi.");
});
// --- Kanal klasörü ---
// Ayarların ASIL KAYNAĞI disk. Bu ekrandaki kutular son okunan hali gösterir; buradaki
// düzenleme ancak "Diske kaydet" ile kalıcı olur. Klasörü elle düzenleyip "Diskten yükle"
// demek de aynı kapıya çıkar — iki yön de destekleniyor.
function kanalDurum(metin, hata) {
  const el = $("kanalDurum");
  if (!el) return;
  el.textContent = metin || "";
  el.style.color = hata ? "var(--coral)" : "";
}

async function kanalListesiYukle() {
  const sec = $("kanalSecim");
  if (!sec) return;
  const r = await chrome.runtime.sendMessage({ tip: "kanalListe" });
  const kanallar = (r && r.kanallar) || [];
  const aktif = (r && r.aktif) || "";
  sec.innerHTML = '<option value="">— kanal seçilmedi —</option>' +
    kanallar.map((k) => `<option value="${escapeAttr(k)}"${k === aktif ? " selected" : ""}>${escapeHtml(k)}</option>`).join("");
  if (r && r.hata) kanalDurum("Yardımcı kapalı — kanal listesi okunamadı. Önbellekteki ayarlar kullanılıyor.", true);
  else if (!kanallar.length) kanalDurum("kanallar/ klasöründe kanal yok. Klasör açıp ayarlar.json koyabilirsin (bkz. kanallar/OKUBENI.md).");
  else kanalDurum(aktif ? "Aktif: kanallar/" + aktif + "/" : "Bir kanal seç ve 'Diskten yükle' de.");
}

$("kanalSecim")?.addEventListener("change", async (ev) => {
  const ad = ev.target.value;
  if (!ad) return;
  // Seçim TEK BAŞINA yüklemiyor: yanlışlıkla seçilen bir kanal ekrandaki düzenlenmemiş
  // ayarları sessizce değiştirmemeli. Yükleme açık bir eylem.
  kanalDurum("Seçildi: " + ad + " — uygulamak için 'Diskten yükle' de.");
});

$("kanalYukle")?.addEventListener("click", async () => {
  const ad = $("kanalSecim").value;
  if (!ad) { toast("Önce bir kanal klasörü seç.", true); return; }
  const r = await chrome.runtime.sendMessage({ tip: "kanalYukle", kanal: ad });
  if (!r || !r.ok) { kanalDurum("Yüklenemedi: " + ((r && r.hata) || "bilinmeyen hata"), true); toast("Kanal profili yüklenemedi.", true); return; }
  await ayarlariYukle();
  await promptEkraniYukle();
  kanalDurum(`Yüklendi: kanallar/${ad}/ — ${r.alanlar} format alanı, ${r.promptlar} özel prompt.`);
  toast("Kanal profili diskten yüklendi.");
});

$("kanalKaydet")?.addEventListener("click", async () => {
  const ad = $("kanalSecim").value;
  if (!ad) { toast("Önce bir kanal klasörü seç.", true); return; }
  // Diske kanala ait bölümlerin TAMAMI gider (format, promptlar, Claude/Flow/GenAIPro, port, YouTube);
  // API anahtarları ve aktif kanal gitmez. Değerler diskten gelen profil uygulanmış hâlden alınır:
  // uzantıdaki eski kopya diskteki (ör. Claude'un betikle yaptığı) düzenlemeyi geri almasın.
  // Yardımcı gelen bölümleri mevcut ayarlar.json'un üstüne birleştirir, gönderilmeyen alanı korur.
  const a = await chrome.storage.local.get("ayarlar");
  const mevcut = kanalUygula((a.ayarlar) || {});
  const r = await chrome.runtime.sendMessage({ tip: "kanalKaydet", kanal: ad, ayarlar: kanalBolumleri(mevcut) });
  if (!r || !r.ok) { kanalDurum("Kaydedilemedi: " + ((r && r.hata) || "bilinmeyen hata"), true); toast("Diske yazılamadı.", true); return; }
  kanalDurum("Diske yazıldı: " + (r.dizin || ("kanallar/" + ad + "/")));
  toast("Kanal profili diske kaydedildi.");
});

$("reloadPrompts").addEventListener("click", promptEkraniYukle);
// Kopyalama satırlar yeniden çizildiği için DELEGE ediliyor: her çizimde dinleyici bağlamak
// birikmiş dinleyici demek.
$("exportKuyrukListe")?.addEventListener("click", async (ev) => {
  const btn = ev.target.closest("[data-kopyala]");
  if (!btn || !btn.dataset.kopyala) return;
  try {
    await navigator.clipboard.writeText(btn.dataset.kopyala);
    toast("Proje adı kopyalandı: " + btn.dataset.kopyala);
  } catch (e) {
    toast("Kopyalanamadı — adı elle al: " + btn.dataset.kopyala, true);
  }
});
document.querySelectorAll("[data-view]").forEach((btn) => btn.addEventListener("click", () => { setView(btn.dataset.view); if (btn.dataset.view === "home") render(); }));
$("onerileriTemizleBtn")?.addEventListener("click", async () => {
  // Geri alınamaz ve sessiz bir etkisi var (liste Claude'a "bunları tekrarlama" diye
  // gidiyor), o yüzden ne olacağı açıkça yazılıyor.
  if (!confirm("Önerilmiş konu listesi sıfırlanacak.\n\nBu liste Claude'a 'bunları tekrarlama' diye gönderiliyor. "
    + "Yeni bir kanala geçtiysen sıfırlamalısın, yoksa eski kanalın fikirleri yeni kanalda da yasaklı kalır.\n\n"
    + "Üretilmiş videolara ve işlere dokunulmaz. Devam?")) return;
  const r = await chrome.runtime.sendMessage({ tip: "onerileriTemizle" });
  $("toolStatus").textContent = r && r.ok ? `Konu geçmişi sıfırlandı (${r.adet} başlık).` : "Sıfırlanamadı.";
});
$("ffmpegKontrolBtn").addEventListener("click", async () => {
  $("toolStatus").textContent = "Yardımcı kontrol ediliyor...";
  const { ayarlar = {} } = await chrome.storage.local.get("ayarlar");
  const port = (ayarlar.ffmpeg && ayarlar.ffmpeg.port) || 8765;
  try {
    const r = await fetch("http://127.0.0.1:" + port + "/health", { method: "GET" });
    const j = await r.json();
    $("toolStatus").textContent = j.ok && j.ffmpeg ? "Yardımcı çalışıyor (ffmpeg/ffprobe bulundu)." : "Yardımcı açık ama ffmpeg bulunamadı.";
  } catch (e) { $("toolStatus").textContent = "Yardımcı kapalı."; }
});
// Eklenti yerel program başlatamaz; Chrome'un yerel mesajlaşma sunucusu (ffmpeg-helper/native-host)
// portun başlatıcısını açar. Sunucu kurulu değilse Chrome "host not found" der: kurulum yolu yazılır.
$("yardimciBaslatBtn").addEventListener("click", async () => {
  const { ayarlar = {} } = await chrome.storage.local.get("ayarlar");
  const port = (ayarlar.ffmpeg && ayarlar.ffmpeg.port) || 8765;
  $("toolStatus").textContent = `Yardımcı başlatılıyor (port ${port})...`;
  let r;
  try {
    r = await chrome.runtime.sendNativeMessage("com.ytpipeline.helper", { istek: "baslat", port });
  } catch (e) {
    const m = String((e && e.message) || e);
    $("toolStatus").textContent = /not found|bulunamad/i.test(m)
      ? "Başlatıcı kurulu değil: ffmpeg-helper\\native-host\\kur-native-host.bat dosyasını bir kez çalıştır, sonra eklentiyi yeniden yükle."
      : "Başlatılamadı: " + m;
    return;
  }
  if (!r || !r.ok) { $("toolStatus").textContent = "Başlatılamadı: " + ((r && r.hata) || "cevap yok"); return; }
  $("toolStatus").textContent = r.zatenAcik
    ? `Yardımcı zaten açık (port ${port}).`
    : `Yardımcı açıldı (port ${port}, ${r.bat}). Konsol penceresini kapatma.`;
});
$("krediBtn").addEventListener("click", async () => {
  $("toolStatus").textContent = "Kredi sorgulanıyor...";
  const r = await chrome.runtime.sendMessage({ tip: "kredi" });
  $("toolStatus").textContent = r && r.ok ? Number(r.kalan).toLocaleString("tr-TR") + " kredi kaldı." : "Kredi sorgusu hata verdi.";
});

// Depo değişimleri KÜMELENİR. Tik 250 ms'de bir zincirleniyor ve her log satırı, her iş
// kaydı ayrı bir olay; her birinde tam çizim yapmak paneli üretim boyunca kasıyordu.
// Son olaydan 200 ms sonra tek çizim; arada gelenler o çizime katılır.
let yuklemeZamanlayici = null;
function yuklemeyiPlanla() {
  clearTimeout(yuklemeZamanlayici);
  yuklemeZamanlayici = setTimeout(() => { yuklemeZamanlayici = null; load(); }, 200);
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.jobs_bitmis) arsivTazele = true;
  if (changes.jobs || changes.jobs_bitmis || changes.montajDurum || changes.loglar) yuklemeyiPlanla();
});
window.addEventListener("beforeunload", () => objectUrls.forEach(URL.revokeObjectURL));
ayarlariYukle();
load();
