// "Yardımcıyı başlat" düğmesinin çalışması için Chrome'a yerel mesajlaşma sunucusunu tanıtır.
// Bir kez çalıştırılır (kur-native-host.bat). Yaptığı iki şey:
//   1) host.bat'ın tam yolunu ve izinli eklenti kimliklerini içeren manifest JSON'unu yazar,
//   2) HKCU\Software\Google\Chrome\NativeMessagingHosts\<ad> anahtarını bu JSON'a yönlendirir.
// Yalnız geçerli kullanıcının kaydına dokunur; yönetici yetkisi gerekmez.
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const AD = "com.ytpipeline.helper";
// din kopyasındaki Bible Study eklentisi. Başka eklenti eklemek için kimliğini argüman olarak ver.
const VARSAYILAN_KIMLIKLER = ["cehheikkleonpdfhgdcanpdldfnfhelp"];

const kimlikler = process.argv.slice(2).length ? process.argv.slice(2) : VARSAYILAN_KIMLIKLER;
const gecersiz = kimlikler.filter((k) => !/^[a-p]{32}$/.test(k));
if (gecersiz.length) {
  console.error("Geçersiz eklenti kimliği (32 harf, a-p): " + gecersiz.join(", "));
  process.exit(1);
}

const manifestYol = path.join(__dirname, AD + ".json");
fs.writeFileSync(manifestYol, JSON.stringify({
  name: AD,
  description: "YT Pipeline yerel yardımcı başlatıcısı",
  path: path.join(__dirname, "host.bat"),
  type: "stdio",
  allowed_origins: kimlikler.map((k) => `chrome-extension://${k}/`),
}, null, 2));

execFileSync("reg", ["add", `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${AD}`,
  "/ve", "/t", "REG_SZ", "/d", manifestYol, "/f"], { stdio: "inherit" });

console.log("\nKuruldu. Izinli eklenti(ler): " + kimlikler.join(", "));
console.log("Chrome'da eklentiyi yeniden yukle; dashboard > Araclar > 'Yardimciyi baslat'.");
