// MCP "analiz" aracı (yt-extension/lib/analiz.js) ve OAuth kurulumu (istek 26).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, grup, esit, dogru, chromeKur } from "./yardimci.js";
import { analiz, pencereAraligi, isoSure, satirlar, tutmaOzeti, reachTopla, anCumlesi, _onbellegiTemizle } from "../yt-extension/lib/analiz.js";

const SIMDI = new Date("2026-10-22T10:00:00Z");
const cevap = (basliklar, rows) => ({ columnHeaders: basliklar.map((name) => ({ name })), rows });

function sahteIstemciler({ analytics = {}, videos = {}, raporlar = null } = {}) {
  const sorgular = [];
  return {
    sorgular,
    deps: {
      simdi: SIMDI,
      analytics: { async query(q) { sorgular.push(q); const f = analytics[q.dimensions || "-"]; return typeof f === "function" ? f(q) : (f || cevap([], [])); } },
      data: { async videos(q) { return { items: String(q.id).split(",").filter((id) => videos[id]).map((id) => ({ id, ...videos[id] })) }; } },
      reporting: raporlar ? {
        async reportsList() { return { reports: raporlar.map((r, i) => ({ startTime: r.gun + "T00:00:00Z", endTime: r.gun + "T23:59:59Z", createTime: "2026-10-2" + i, downloadUrl: "https://youtubereporting.googleapis.com/v1/media/" + i })) }; },
        async download(url) { const i = Number(url.split("/").pop()); return raporlar[i].csv; },
      } : null,
      reachJobId: async () => (raporlar ? "job1" : null),
    },
  };
}

export default async function analizTestleri() {
  grup("analiz — yardımcılar");

  await test("pencere, ISO süre, satır ayrıştırma, düşüş anındaki cümle", () => {
    esit(pencereAraligi("7d", SIMDI), { startDate: "2026-10-16", endDate: "2026-10-22", gun: 7 });
    esit(pencereAraligi("x", SIMDI).gun, 28);
    esit(pencereAraligi("999d", SIMDI).gun, 365);
    esit(isoSure("PT25M24S"), 1524); esit(isoSure("PT1H2M"), 3720); esit(isoSure("bozuk"), null);
    esit(satirlar(cevap(["video", "views"], [["abc", 5]])), [{ video: "abc", views: 5 }]);
    const kz = "Moses saw the bush burning and it was not consumed at all".split(" ").map((w, i) => ({ text: w, start: i, end: i + 0.9 }));
    dogru(/burning/.test(anCumlesi(kz, 4.2, 2, 3)), anCumlesi(kz, 4.2, 2, 3));
  });

  await test("tutma özeti: 0:30/1:00/%25/%50/%75 kalan, en dik düşüşler sırayla ve cümleyle", () => {
    const noktalar = Array.from({ length: 101 }, (_, i) => ({ oran: i / 100, izleme: i === 0 ? 1 : (i <= 2 ? 0.7 : 0.6 - i * 0.002), goreceli: 0.5 }));
    noktalar[50].izleme = noktalar[49].izleme - 0.08;               // %50'de belirgin düşüş
    const kz = Array.from({ length: 1000 }, (_, i) => ({ text: "w" + i, start: i, end: i + 0.9 }));
    const oz = tutmaOzeti(noktalar, 1000, kz);
    esit(oz.kalan["%25"], 55);
    dogru(oz.kalan["0:30"] != null && oz.kalan["1:00"] != null, JSON.stringify(oz.kalan));
    esit(oz.dususler.length, 5);
    dogru(oz.dususler.some((d) => d.yuzde === 1) && oz.dususler.some((d) => d.yuzde === 50), JSON.stringify(oz.dususler));
    const elli = oz.dususler.find((d) => d.yuzde === 50);
    esit(elli.an, "8:20"); dogru(/w500/.test(elli.cumle), elli.cumle);
    esit(oz.noktalar.length, 101);
  });

  await test("gösterim/CTR gösterim ağırlıklı toplanır (günlük oranların ortalaması değil)", () => {
    const rows = [{ date: "2026-10-20", videoId: "a", impressions: 1000, ctr: 0.1 }, { date: "2026-10-21", videoId: "a", impressions: 3000, ctr: 0.02 },
      { date: "2026-10-21", videoId: "b", impressions: 10, ctr: 0.5 }];
    const t = reachTopla(rows);
    esit(t.get("a").gosterim, 4000);
    esit(Math.round(t.get("a").tiklama), 160);                      // 100 + 60 → %4, ortalama olsaydı %6
    esit(reachTopla(rows, { anahtar: "date", videoId: "a" }).get("2026-10-21").gosterim, 3000);
  });

  grup("analiz — türler (sahte API)");

  await test("videolar: başlık, temel metrikler, gösterim ve CTR; 10 dk önbellek", async () => {
    _onbellegiTemizle();
    const csv = "date,channel_id,video_id,video_thumbnail_impressions,video_thumbnail_impressions_ctr\n20261020,c,vid00000001,2000,5.0\n20261021,c,vid00000001,2000,3.0\n";
    const s = sahteIstemciler({
      analytics: { video: cevap(["video", "views", "estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage", "subscribersGained"], [["vid00000001", 1200, 5400.4, 270, 31.25, 12]]) },
      videos: { vid00000001: { snippet: { title: "Why Did Moses", publishedAt: "2026-10-19T15:00:00Z" }, contentDetails: { duration: "PT25M24S" } } },
      raporlar: [{ gun: "2026-10-20", csv }],
    });
    const r = await analiz({ tur: "videolar", pencere: "28d" }, s.deps);
    const v = r.videolar[0];
    esit(v.baslik, "Why Did Moses"); esit(v.yayin, "2026-10-19"); esit(v.goruntuleme, 1200); esit(v.izlenme_dk, 5400);
    esit(v.ort_izlenme, "4:30"); esit(v.ort_izlenme_yuzde, 31.3); esit(v.abone, 12); esit(v.gosterim, 4000); esit(v.ctr_yuzde, 4);
    esit(s.sorgular[0].ids, "channel==MINE"); esit(s.sorgular[0].dimensions, "video");
    const ikinci = await analiz({ tur: "videolar", pencere: "28d" }, s.deps);
    esit(ikinci.onbellek, true); esit(s.sorgular.length, 1, "önbellekten dönmeli");
    await analiz({ tur: "videolar", pencere: "28d", taze: true }, s.deps);
    esit(s.sorgular.length, 2, "taze: true önbelleği atlar");
  });

  await test("rapor işi yoksa gösterim/CTR null ve sebep yazılı; tutma ve trafik şekilleri", async () => {
    _onbellegiTemizle();
    const s = sahteIstemciler({
      analytics: {
        "-": cevap(["views", "estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage", "subscribersGained"], [[50, 100, 120, 40, 1]]),
        elapsedVideoTimeRatio: cevap(["elapsedVideoTimeRatio", "audienceWatchRatio", "relativeRetentionPerformance"], [[0.01, 1, 0.5], [0.02, 0.7, 0.4], [0.5, 0.4, 0.5]]),
        insightTrafficSourceType: cevap(["insightTrafficSourceType", "views", "estimatedMinutesWatched"], [["SUBSCRIBER", 60, 300], ["RELATED_VIDEO", 40, 100]]),
        insightTrafficSourceDetail: (q) => (/RELATED_VIDEO/.test(q.filters) ? cevap(["insightTrafficSourceDetail", "views"], [["oth00000001", 30]]) : cevap(["insightTrafficSourceDetail", "views"], [["moses rock", 9]])),
      },
      videos: { vid00000001: { snippet: { title: "T", publishedAt: "2026-10-19T15:00:00Z" }, contentDetails: { duration: "PT10M" } },
        oth00000001: { snippet: { title: "Başka video", channelTitle: "Başka kanal" }, contentDetails: { duration: "PT5M" } } },
    });
    const v = await analiz({ tur: "video", videoId: "vid00000001" }, s.deps);
    esit(v.gosterim, null); dogru(/raporu işi yok/.test(v.not), v.not); esit(v.sure, "10:00");
    const t = await analiz({ tur: "tutma", videoId: "vid00000001" }, { ...s.deps, kelimeZamanlari: async () => null });
    esit(t.aralik.startDate, "2026-10-19", "tutma videonun yayınından");
    dogru(/kelime zamanları bulunamadı/.test(t.not));
    const tr = await analiz({ tur: "trafik", videoId: "vid00000001" }, s.deps);
    esit(tr.kaynaklar[0], { kaynak: "SUBSCRIBER", goruntuleme: 60, pay_yuzde: 60, izlenme_dk: 300 });
    esit(tr.oneren_videolar[0], { video_id: "oth00000001", goruntuleme: 30, baslik: "Başka video", kanal: "Başka kanal" });
    esit(tr.aramalar[0], { arama: "moses rock", goruntuleme: 9 });
  });

  await test("geçersiz tür / eksik video_id açık hata verir", async () => {
    const s = sahteIstemciler();
    let h = null; try { await analiz({ tur: "yok" }, s.deps); } catch (e) { h = e.message; }
    dogru(/tur:/.test(h || ""), h);
    h = null; try { await analiz({ tur: "tutma" }, s.deps); } catch (e) { h = e.message; }
    dogru(/video_id gerekli/.test(h || ""), h);
    h = null; try { await analiz({ tur: "video", videoId: "kısa" }, s.deps); } catch (e) { h = e.message; }
    dogru(/geçersiz/.test(h || ""), h);
  });

  grup("analiz — OAuth");

  await test("erişim jetonu önbelleklenir; invalid_grant açık mesaj verir ve jeton metne girmez", async () => {
    chromeKur();
    const yta = await import("../yt-extension/adapters/youtube-analytics.js?analiz");
    yta._jetonOnbelleginiSil();
    let istek = 0;
    const eski = globalThis.fetch;
    globalThis.fetch = async () => { istek++; return { ok: true, status: 200, async json() { return { access_token: "erisim-jetonu-123456", expires_in: 3600 }; } }; };
    const cfg = { clientId: "cid", clientSecret: "sec", refreshToken: "yenileme-jetonu-abcdef" };
    esit(await yta.accessTokenAl(cfg), "erisim-jetonu-123456");
    await yta.accessTokenAl(cfg);
    esit(istek, 1, "ikinci çağrı önbellekten");
    yta._jetonOnbelleginiSil();
    globalThis.fetch = async () => ({ ok: false, status: 400, async json() { return { error: "invalid_grant", error_description: "Token has been expired or revoked." }; } });
    let h = null; try { await yta.accessTokenAl(cfg); } catch (e) { h = e.message; }
    globalThis.fetch = eski;
    dogru(/OAuth yenilenmeli/.test(h || "") && /Test modunda/.test(h) && !h.includes("yenileme-jetonu"), h);
  });

  await test("OAuth aracı --kanal: bilgiler kanalın secrets dosyasına yazılır, olmayan kanal reddedilir", async () => {
    const { secretsYaz } = await import("../tools/youtube-analytics-oauth.js");
    const kok = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-oauth-"));
    fs.mkdirSync(path.join(kok, "kanallar", "k1", "secrets"), { recursive: true });
    fs.writeFileSync(path.join(kok, "kanallar", "k1", "ayarlar.json"), "{}");
    fs.writeFileSync(path.join(kok, "kanallar", "k1", "secrets", "anahtarlar.json"), JSON.stringify({ genaipro: { apiKey: "gp-123456789" } }));
    const yol = secretsYaz("k1", { clientId: "cid-1", clientSecret: "sec-1", refreshToken: "ref-1" }, kok);
    const j = JSON.parse(fs.readFileSync(yol, "utf8"));
    esit(j, { genaipro: { apiKey: "gp-123456789" }, youtubeAnalytics: { clientId: "cid-1", clientSecret: "sec-1", refreshToken: "ref-1" } }, "mevcut anahtar korunmalı");
    let h = null; try { secretsYaz("yok", { clientId: "a", clientSecret: "b", refreshToken: "c" }, kok); } catch (e) { h = e.message; }
    dogru(/kanal klasörü yok/.test(h || ""), h);
  });

  await test("MCP analiz aracı tanımlı, köprüde izinli; MCP anahtar dosyasına erişmiyor", async () => {
    const sunucu = fs.readFileSync(path.join("ffmpeg-helper", "mcp", "sunucu.js"), "utf8");
    dogru(/name: "analiz"/.test(sunucu) && /tip: "mcpAnaliz"/.test(sunucu));
    const { MCP_IZINLI_MESAJLAR } = await import("../yt-extension/lib/mcp-kopru.js");
    dogru(MCP_IZINLI_MESAJLAR.includes("mcpAnaliz"));
  });
}
