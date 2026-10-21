#!/usr/bin/env node
// YouTube Analytics OAuth refresh token yardimcisi.
//
// Kullanim:
//   mkdir secrets
//   Google Cloud'dan inen JSON'u secrets/youtube-analytics-oauth.json olarak koy
//   npm run yt-analytics-oauth
//
// Alternatif:
//   $env:YT_ANALYTICS_CLIENT_ID="..."
//   $env:YT_ANALYTICS_CLIENT_SECRET="..."
//   npm run yt-analytics-oauth

import fs from "node:fs";
import http from "node:http";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

export const DEFAULT_SCOPE = [
  "https://www.googleapis.com/auth/yt-analytics.readonly",
  "https://www.googleapis.com/auth/youtube.readonly",
].join(" ");
export const DEFAULT_REDIRECT_PATH = "/oauth2callback";
export const DEFAULT_CREDENTIALS_PATH = "secrets/youtube-analytics-oauth.json";
export const DEFAULT_REDIRECT_URI = "http://127.0.0.1:8080/oauth2callback";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

function argAl(ad, varsayilan = "") {
  const ix = process.argv.indexOf("--" + ad);
  if (ix >= 0 && process.argv[ix + 1]) return process.argv[ix + 1];
  const prefix = "--" + ad + "=";
  const bulunan = process.argv.find((a) => a.startsWith(prefix));
  return bulunan ? bulunan.slice(prefix.length) : varsayilan;
}

function envAl(adlar) {
  for (const ad of adlar) {
    const v = String(process.env[ad] || "").trim();
    if (v) return v;
  }
  return "";
}

export function credentialsOku(dosya = DEFAULT_CREDENTIALS_PATH) {
  const yol = path.resolve(String(dosya || DEFAULT_CREDENTIALS_PATH));
  if (!fs.existsSync(yol)) return null;
  const j = JSON.parse(fs.readFileSync(yol, "utf8"));
  const kok = j.installed || j.web || j;
  return {
    clientId: String(kok.client_id || kok.clientId || "").trim(),
    clientSecret: String(kok.client_secret || kok.clientSecret || "").trim(),
    redirectUris: Array.isArray(kok.redirect_uris) ? kok.redirect_uris.map(String) : [],
    type: j.installed ? "installed" : j.web ? "web" : "flat",
    path: yol,
  };
}

export function credentialsCoz() {
  const dosya = argAl("credentials") || envAl(["YT_ANALYTICS_CREDENTIALS", "GOOGLE_APPLICATION_CREDENTIALS"]) || DEFAULT_CREDENTIALS_PATH;
  const dosyadan = credentialsOku(dosya) || {};
  const clientId = argAl("client-id") || envAl(["YT_ANALYTICS_CLIENT_ID", "GOOGLE_CLIENT_ID"]) || dosyadan.clientId || "";
  const clientSecret = argAl("client-secret") || envAl(["YT_ANALYTICS_CLIENT_SECRET", "GOOGLE_CLIENT_SECRET"]) || dosyadan.clientSecret || "";
  const redirectUri = argAl("redirect-uri") || envAl(["YT_ANALYTICS_REDIRECT_URI", "GOOGLE_REDIRECT_URI"]) || uygunRedirectUri(dosyadan.redirectUris) || DEFAULT_REDIRECT_URI;
  return { clientId, clientSecret, redirectUri, credentialsPath: dosyadan.path || "", credentialsType: dosyadan.type || "" };
}

export function uygunRedirectUri(redirectUris = []) {
  const liste = (Array.isArray(redirectUris) ? redirectUris : []).map((x) => String(x || "").trim()).filter(Boolean);
  return liste.find((u) => /^http:\/\/127\.0\.0\.1(?::\d+)?(?:\/|$)/i.test(u))
    || liste.find((u) => /^http:\/\/localhost(?::\d+)?(?:\/|$)/i.test(u))
    || liste[0]
    || "";
}

export function authUrlOlustur({ clientId, redirectUri, scope = DEFAULT_SCOPE, state, codeChallenge }) {
  const u = new URL(AUTH_URL);
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", scope);
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("prompt", "consent");
  u.searchParams.set("state", state);
  u.searchParams.set("code_challenge", codeChallenge);
  u.searchParams.set("code_challenge_method", "S256");
  return u.toString();
}

export function pkceOlustur() {
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

function tarayicidaAc(url) {
  const komut = process.platform === "win32" ? "rundll32" : process.platform === "darwin" ? "open" : "xdg-open";
  const args = process.platform === "win32" ? ["url.dll,FileProtocolHandler", url] : [url];
  const child = spawn(komut, args, { detached: true, stdio: "ignore", shell: false });
  child.unref();
}

function redirectParcala(redirectUri) {
  const u = new URL(redirectUri);
  if (u.protocol !== "http:") throw new Error("lokal OAuth redirect http olmali: " + redirectUri);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)) {
    throw new Error("lokal OAuth redirect host'u loopback olmali: " + redirectUri);
  }
  return {
    host: u.hostname === "[::1]" ? "::1" : u.hostname,
    port: Number(u.port || "80"),
    path: u.pathname || "/",
  };
}

async function kodBekle({ host, port, path, state }) {
  return await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url || "/", "http://" + host + ":" + port);
      if (u.pathname !== path) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      if (u.searchParams.get("state") !== state) {
        res.writeHead(400);
        res.end("State mismatch. Bu pencereyi kapatabilirsin.");
        reject(new Error("OAuth state uyusmazligi"));
        server.close();
        return;
      }
      const hata = u.searchParams.get("error");
      if (hata) {
        res.writeHead(400);
        res.end("OAuth hata: " + hata);
        reject(new Error("OAuth hata: " + hata));
        server.close();
        return;
      }
      const code = u.searchParams.get("code");
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Yetki alindi. Bu pencereyi kapatabilirsin.");
      resolve(code);
      server.close();
    });
    server.on("error", reject);
    server.listen(port, host);
  });
}

async function tokenDegistir({ clientId, clientSecret, redirectUri, code, codeVerifier }) {
  const body = new URLSearchParams();
  body.set("client_id", clientId);
  body.set("client_secret", clientSecret);
  body.set("redirect_uri", redirectUri);
  body.set("code", code);
  body.set("code_verifier", codeVerifier);
  body.set("grant_type", "authorization_code");

  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const neden = j.error_description || j.error || ("HTTP " + r.status);
    throw new Error("token alinamadi: " + neden);
  }
  return j;
}

// Kanalın secrets/anahtarlar.json'una youtubeAnalytics alanlarını yazar (helper'ın kanal.js'i: aynı
// şema, atomik yazım, mevcut alanlar korunur). Döner: dosya yolu.
export function secretsYaz(kanal, { clientId, clientSecret, refreshToken }, repoKok = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")) {
  const require = createRequire(import.meta.url);
  // Modül her zaman bu repodan; dosya işlemleri verilen kökte (testler geçici klasörle çağırır).
  const kanalModul = require(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "ffmpeg-helper", "kanal.js"));
  if (!kanalModul.liste(repoKok).includes(kanal)) throw new Error("kanal klasörü yok: kanallar/" + kanal + " (ayarlar.json'lu klasör adı ver)");
  kanalModul.anahtarlarYaz(repoKok, kanal, { youtubeAnalytics: { clientId, clientSecret, refreshToken } });
  return path.join(repoKok, "kanallar", kanal, "secrets", "anahtarlar.json");
}

export async function calistir() {
  const { clientId, clientSecret, redirectUri, credentialsPath, credentialsType } = credentialsCoz();
  const scope = argAl("scope", DEFAULT_SCOPE);
  if (!clientId || !clientSecret) {
    throw new Error("client id/secret gerekli. secrets/youtube-analytics-oauth.json koy ya da env olarak ver.");
  }

  const redirect = redirectParcala(redirectUri);
  const state = crypto.randomBytes(18).toString("hex");
  const pkce = pkceOlustur();
  const authUrl = authUrlOlustur({ clientId, redirectUri, scope, state, codeChallenge: pkce.challenge });

  console.log("OAuth callback dinleniyor: " + redirectUri);
  if (credentialsPath) console.log("Credential dosyasi okundu: " + credentialsPath + " (" + credentialsType + ")");
  console.log("Tarayici acilmazsa bu URL'yi elle ac:\n" + authUrl + "\n");
  const kodSozu = kodBekle({ host: redirect.host, port: redirect.port, path: redirect.path, state });
  tarayicidaAc(authUrl);
  const code = await kodSozu;
  if (!code) throw new Error("authorization code gelmedi");
  const token = await tokenDegistir({ clientId, clientSecret, redirectUri, code, codeVerifier: pkce.verifier });
  // --kanal: bilgiler doğrudan kanallar/<kanal>/secrets/anahtarlar.json'a yazılır, EKRANA BASILMAZ
  // (sohbet ya da terminal kaydında düz metin kalmasın). Uzantı "Yükle"de ya da açılışta okur.
  const kanal = argAl("kanal", "");
  if (kanal) {
    if (!token.refresh_token) throw new Error("refresh_token dönmedi; OAuth onayında prompt=consent ve access_type=offline gerekli");
    const yazilan = secretsYaz(kanal, { clientId, clientSecret, refreshToken: token.refresh_token });
    console.log("\nYazıldı: " + yazilan + " (youtubeAnalytics: clientId, clientSecret, refreshToken). Değerler gösterilmez.");
    console.log("Uzantıda kanalı 'Yükle' (ya da uzantıyı yeniden yükle); sağlık kontrolünde YouTube Analytics ✓ olmalı.");
    return;
  }
  console.log("\n(İpucu: --kanal <klasör> verirsen bilgiler ekrana basılmadan kanalın secrets dosyasına yazılır.)");
  console.log("\nAyarlar ekranina sunlari gir:");
  console.log("clientId=" + clientId);
  console.log("clientSecret=" + clientSecret);
  console.log("refreshToken=" + (token.refresh_token || "(refresh_token donmedi; OAuth consent'te prompt=consent ve access_type=offline kontrol et)"));
  console.log("\nAccess token gecici test icin:");
  console.log("accessToken=" + (token.access_token || ""));
}

const calisanDosya = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (calisanDosya && fileURLToPath(import.meta.url) === calisanDosya) {
  calistir().catch((e) => {
    console.error("HATA: " + String((e && e.message) || e));
    process.exit(1);
  });
}
