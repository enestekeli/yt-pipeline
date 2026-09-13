// YouTube Analytics OAuth yardimci araci testleri.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, grup, esit, dogru } from "./yardimci.js";
import {
  authUrlOlustur,
  credentialsOku,
  DEFAULT_REDIRECT_PATH,
  DEFAULT_SCOPE,
  pkceOlustur,
  uygunRedirectUri,
} from "../tools/youtube-analytics-oauth.js";

export default async function youtubeOauthToolTestleri() {
  grup("youtube analytics oauth tool");

  await test("auth URL offline refresh token icin gerekli parametreleri tasir", () => {
    const url = new URL(authUrlOlustur({
      clientId: "client-id",
      redirectUri: "http://127.0.0.1:8080" + DEFAULT_REDIRECT_PATH,
      state: "state-1",
      codeChallenge: "challenge-1",
    }));

    esit(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    esit(url.searchParams.get("client_id"), "client-id");
    esit(url.searchParams.get("redirect_uri"), "http://127.0.0.1:8080/oauth2callback");
    esit(url.searchParams.get("scope"), DEFAULT_SCOPE);
    dogru(url.searchParams.get("scope").includes("youtube.readonly"), "video listesini otomatik cekmek icin Data API scope'u olmali");
    esit(url.searchParams.get("access_type"), "offline");
    esit(url.searchParams.get("prompt"), "consent");
    esit(url.searchParams.get("code_challenge_method"), "S256");
  });

  await test("PKCE verifier ve challenge uretilir", () => {
    const p = pkceOlustur();
    dogru(p.verifier.length >= 40, "verifier yeterince uzun olmali");
    dogru(p.challenge.length >= 40, "challenge yeterince uzun olmali");
    dogru(p.verifier !== p.challenge, "challenge verifier'in aynisi olmamali");
  });

  await test("Google OAuth JSON dosyasindan client bilgisi okunur", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "ytp-oauth-"));
    const installed = path.join(d, "installed.json");
    const web = path.join(d, "web.json");
    fs.writeFileSync(installed, JSON.stringify({
      installed: {
        client_id: "installed-client",
        client_secret: "installed-secret",
        redirect_uris: ["http://127.0.0.1:8090/oauth2callback"],
      },
    }), "utf8");
    fs.writeFileSync(web, JSON.stringify({
      web: {
        client_id: "web-client",
        client_secret: "web-secret",
        redirect_uris: ["http://localhost:8080/oauth2callback"],
      },
    }), "utf8");

    const a = credentialsOku(installed);
    esit(a.clientId, "installed-client");
    esit(a.clientSecret, "installed-secret");
    esit(a.redirectUris[0], "http://127.0.0.1:8090/oauth2callback");
    esit(a.type, "installed");

    const b = credentialsOku(web);
    esit(b.clientId, "web-client");
    esit(b.clientSecret, "web-secret");
    esit(b.redirectUris[0], "http://localhost:8080/oauth2callback");
    esit(b.type, "web");
  });

  await test("redirect URI credentials dosyasindan secilir", () => {
    esit(uygunRedirectUri([
      "https://example.com/callback",
      "http://localhost:8080/oauth2callback",
    ]), "http://localhost:8080/oauth2callback");
    esit(uygunRedirectUri([
      "http://localhost:8080/oauth2callback",
      "http://127.0.0.1:8090/oauth2callback",
    ]), "http://127.0.0.1:8090/oauth2callback");
  });
}
