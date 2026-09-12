// Flow adresleri iki ayar ekranında ve adaptörde aynı kuralla çözülür.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const FLOW_SEKME_DESENLERI = ["https://labs.google/*", "https://flow.google.com/*"];

// Eski Labs REST yolu hala ayri bir sekme deseni ister. Yeni flow.google.com arayuzu
// kendi BOQ/batchexecute RPC baglamindan calisir; ortak adres kurallari burada kalir ki
// adapter, manifest ve ekranlar farkli listeler tasimasin.
export const LABS_SEKME_DESENI = "https://labs.google/*";
export const LABS_HOST = "labs.google";
export const labsProjeUrl = (projectId) => `https://labs.google/fx/tools/flow/project/${projectId}`;

export function flowUrlCoz(adres) {
  try {
    const url = new URL(String(adres).trim());
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    if (!["labs.google", "flow.google.com"].includes(url.hostname)) return null;
    const yol = url.pathname.split("/").filter(Boolean);
    // labs.google başka araçlar da barındırır; onların UUID'lerini proje sanma.
    const flow = yol.indexOf("flow");
    if (url.hostname === "labs.google" && (yol[0] !== "fx" || flow < 1 || flow > 3)) return null;
    const parcalar = url.hostname === "labs.google" ? yol.slice(flow + 1) : yol;
    const proje = parcalar[0];
    if (!["project", "projects"].includes(proje) || !UUID.test(parcalar[1] || "")) return null;
    return { projectUrl: url.href, projectId: parcalar[1].toLowerCase() };
  } catch { return null; }
}

export function flowProjeCoz(adres, eskiId = "") {
  const deger = String(adres || "").trim();
  if (deger && !UUID.test(deger)) {
    const proje = flowUrlCoz(deger);
    if (!proje) throw new Error("Flow proje adresi geçersiz; projenin adres çubuğundaki tam bağlantısını gir.");
    return proje; // Kayıtlı ID eskiyse güncel URL önceliklidir.
  }
  const id = deger || String(eskiId || "").trim();
  if (!id) return { projectUrl: "", projectId: "" };
  if (!UUID.test(id)) throw new Error("Flow proje kimliği geçersiz.");
  return { projectUrl: `https://flow.google.com/project/${id.toLowerCase()}`, projectId: id.toLowerCase() };
}
