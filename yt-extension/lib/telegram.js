// Telegram Bot API köprüsü: onay mesajları gönderir, buton cevaplarını işler.
// Token/chat id popup'taki ayarlardan gelir, koda gömülmez (bkz. MIMARI.md 4.5).

import * as state from "./state.js";

export async function hazir() {
  const a = await state.ayarlar();
  return Boolean(a.botToken && a.chatId);
}

async function api(metod, params) {
  const a = await state.ayarlar();
  const res = await fetch(`https://api.telegram.org/bot${a.botToken}/${metod}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params || {})
  });
  const j = await res.json();
  if (!j.ok) throw new Error(`telegram ${metod}: ${j.description}`);
  return j.result;
}

async function mesaj(metin, butonlar) {
  const a = await state.ayarlar();
  const params = { chat_id: a.chatId, text: metin };
  if (butonlar) params.reply_markup = { inline_keyboard: [butonlar] };
  return api("sendMessage", params);
}

const ONAY_BUTONLARI = (jobId) => [
  { text: "✅ Onayla", callback_data: `onay|${jobId}` },
  { text: "❌ Reddet", callback_data: `red|${jobId}` }
];

export async function promptOnayIste(job) {
  const metin = [
    `\u{1F3AC} ${job.id} — görsel promptlar hazır`,
    `Konu: ${job.konu}`,
    "",
    ...job.gorsel_promptlar.map((p, i) => `${i + 1}. ${p}`)
  ].join("\n");
  await mesaj(metin, ONAY_BUTONLARI(job.id));
}

export async function videoOnayIste(job) {
  const metin = [`\u{1F39E} ${job.id} — videolar üretildi`, ...job.video_urller].join("\n");
  await mesaj(metin, ONAY_BUTONLARI(job.id));
}

export async function gorselOnayIste(job) {
  const toplam = (job.gorsel_promptlar || []).length;
  const haric = (job.gorsel_haric || []).length;
  const metin = [
    `\u{1F5BC} ${job.id} — Flow görselleri hazır`,
    `Toplam: ${toplam} kare`,
    haric ? `Render dışı: ${haric} kare` : "Render dışı kare yok",
    "",
    "Dashboard'da storyboard'u kontrol et. Onay verince ses üretimi başlayacak."
  ].join("\n");
  await mesaj(metin, ONAY_BUTONLARI(job.id));
}

export async function hataBildir(job) {
  await mesaj(`⚠️ ${job.id} HATA durumunda:\n${job.hata}`);
}

// Genel uyarı (oturum düşmesi vb.). Telegram ayarlı değilse sessizce geçer.
export async function uyar(metin) {
  if (!(await hazir())) return;
  await mesaj(metin);
}

export async function tamamBildir(job) {
  await mesaj(`✅ ${job.id} tamamlandı.\n${job.final_video || ""}`);
}

// Her tikte çağrılır: bekleyen buton cevaplarını çekip job durumlarını günceller.
export async function guncellemeleriIsle() {
  if (!(await hazir())) return;
  let { tgOffset = 0 } = await chrome.storage.local.get("tgOffset");
  const updates = await api("getUpdates", { offset: tgOffset + 1, timeout: 0 });
  for (const u of updates) {
    tgOffset = u.update_id;
    if (u.callback_query) await kararIsle(u.callback_query);
  }
  await chrome.storage.local.set({ tgOffset });
}

async function kararIsle(cq) {
  const [karar, jobId] = (cq.data || "").split("|");
  const job = await state.bul(jobId);
  if (job) {
    if (job.durum === "ONAY_BEKLIYOR_PROMPT") {
      job.durum = karar === "onay" ? "FLOW_URETIM" : "GORSEL_PROMPT";
    } else if (job.durum === "ONAY_BEKLIYOR_GORSEL") {
      if (karar === "onay") job.durum = "SESLENDIRME";
    } else if (job.durum === "ONAY_BEKLIYOR_VIDEO") {
      job.durum = karar === "onay" ? "CAPCUT_MONTAJ" : "FLOW_URETIM";
    }
    job.onayIstendi = false;
    job.guncellendi = new Date().toISOString();
    await state.kaydet(job);
  }
  await api("answerCallbackQuery", {
    callback_query_id: cq.id,
    text: karar === "onay" ? "Onaylandı ✅" : "Reddedildi ❌"
  });
}
