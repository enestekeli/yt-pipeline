import * as external from "../lib/external-ai.js";

const TASKS = {
  topic:"Konu önerileri", topic_test:"Test konusu", topic_refresh:"Konu yenileme",
  evidence:"Kanıt ve kaynaklar", research:"Araştırma", narrative:"Anlatı planı",
  script:"Senaryo", script_continue:"Senaryo devamı", script_revision:"Senaryo düzeltme",
  quality:"Kalite kontrolü", titles:"Başlık ve kapak paketi", shorts:"Shorts metinleri",
  shorts_review:"Shorts kontrolü", description:"Açıklama ve bölümler", visual:"Flow promptları",
  title_translation:"Başlık çevirisi", anchors:"Sahne çapaları", extra_visual:"Ek görsel promptları",
  scene_plan:"Sahne planı"
};
const taskName = t => TASKS[t] || t || "AI görevi";
const $ = id => document.getElementById(id);
const el = (tag, cls, value) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value != null) node.textContent = value;
  return node;
};
const terminal = j => ["TAMAM","IPTAL"].includes(j.durum);
const jobName = j => j?.baslik || j?.konu || "Yeni yayın";
const when = t => t ? new Date(t).toLocaleString("tr-TR", {day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}) : "—";

const tab = el("button", "", "AI Stüdyo");
tab.id = "tabExternalAI";
tab.dataset.view = "external-ai";
tab.type = "button";
const badge = el("span", "ai-tab-count", "0");
badge.hidden = true;
tab.append(badge);
$("tabHome").after(tab);

const sidebar = el("button", "new-job ai-side-entry");
sidebar.type = "button";
sidebar.dataset.view = "external-ai";
sidebar.append(el("span","","Dış AI ile yeni yayın"), el("b","","＋"));
$("newTestJob").after(sidebar);
$("newJob").querySelector("span").textContent = "Claude ile yeni yayın";
$("newJob").title = "Otomatik Claude modu — abonelik ve oturum gerekir";

const banner = el("section","ai-home-banner");
banner.hidden = true;
banner.innerHTML = '<div><span class="ai-overline">DIŞ AI</span><strong id="aiHomeTitle"></strong><p id="aiHomeText"></p></div><button type="button" class="ai-btn ai-primary" data-view="external-ai">AI Stüdyo →</button>';
$("pipeline").before(banner);

const root = el("section","page-view ai-studio");
root.id = "externalAIView";
root.hidden = true;
root.innerHTML = '<header class="ai-header"><div><span class="ai-overline">ÜRETİM / DIŞ AI</span><h1>AI Stüdyo</h1><p>Claude olmadan içerik üret. ChatGPT, Codex veya başka bir modelden gelen yanıtları aynı iş akışına aktar.</p></div><span class="ai-mode-label">Manuel + MCP</span></header>'
  + '<div class="ai-metrics"><article><span>CEVAP BEKLİYOR</span><strong id="aiPending">0</strong><small>İşlem yapılması gereken görevler</small></article><article><span>CEVAPLANDI</span><strong id="aiAnswered">0</strong><small>Aktif işler için kaydedilen yanıtlar</small></article><article><span>DIŞ AI İŞLERİ</span><strong id="aiJobs">0</strong><small>Açık üretim işleri</small></article></div>'
  + '<div class="ai-start-grid"><article class="ai-card ai-start"><span class="ai-overline">01 / YENİ ÜRETİM</span><h2>Yeni yayın başlat</h2><form id="aiNewForm"><label for="aiTopic">Video konusu <small>İsteğe bağlı</small></label><input id="aiTopic" type="text" placeholder="Konuyu yaz veya konu önerileri için boş bırak" autocomplete="off"><button class="ai-btn ai-primary" type="submit" id="aiStart">＋ Yayın başlat</button></form></article>'
  + '<article class="ai-card ai-current"><span class="ai-overline">SEÇİLİ YAYIN</span><h2 id="aiCurrentName">İş seçilmedi</h2><p id="aiCurrentMode">Sol menüden bir yayın seç.</p><button class="ai-btn" id="aiToggleMode" type="button" disabled>Dış AI moduna geçir</button></article></div>'
  + '<section class="ai-card ai-transfer"><div class="ai-card-heading"><div><span class="ai-overline">02 / DOSYA AKTARIMI</span><h2>Toplu üretim paketi</h2><p>Görevleri JSON olarak indir, AI modeline yükle ve dönen cevap paketini içe aktar.</p></div><button class="ai-btn" id="aiExport" type="button">↓ Görev paketini indir</button></div>'
  + '<div class="ai-transfer-grid"><label class="ai-drop" id="aiDrop" for="aiBulkFile" tabindex="0"><input type="file" id="aiBulkFile" accept=".json,application/json" hidden><strong id="aiFileName">JSON cevap paketini seç</strong><small>veya dosyayı buraya bırak</small></label><div class="ai-transfer-actions"><button class="ai-btn ai-primary" id="aiImport" type="button" disabled>↑ Paketi içe aktar</button><button class="ai-btn ai-quiet" id="aiClearFile" type="button" disabled>Temizle</button></div></div><p class="ai-note">Senaryo hazırlandığında kalite, başlık ve görsel şablonları da pakete eklenebilir. Bölüm zamanları gerçek ses ve altyazıdan sonra hazırlanır.</p></section>'
  + '<section class="ai-inbox"><div class="ai-card-heading ai-inbox-heading"><div><span class="ai-overline">03 / GÖREV MASASI</span><h2>AI görevleri</h2></div><div class="ai-row"><label class="ai-scope-label" for="aiScope">Yayın</label><select id="aiScope"><option value="">Tüm açık işler</option></select><button class="ai-btn" id="aiRefresh" type="button">↻ Yenile</button></div></div>'
  + '<div class="ai-desk"><aside class="ai-queue"><div class="ai-filters" role="group" aria-label="Görev filtresi"><button type="button" data-ai-filter="pending" aria-pressed="true">Bekleyen <span id="aiFilteredPending">0</span></button><button type="button" data-ai-filter="answered" aria-pressed="false">Cevaplanan <span id="aiFilteredAnswered">0</span></button></div><div id="aiTaskList" class="ai-task-list"></div></aside>'
  + '<article class="ai-editor"><div id="aiEditorEmpty" class="ai-empty"><span class="ai-empty-mark">✳</span><h3>Görev seç</h3><p>Yeni iş başlat veya bekleyen görevlerden birini seç. Prompt ve yanıt editörü burada açılır.</p></div><div id="aiEditorBody" hidden><div class="ai-editor-head"><div><span class="ai-overline" id="aiTaskJob"></span><h3 id="aiTaskTitle"></h3></div><span id="aiTaskStatus" class="ai-task-status"></span></div><p id="aiTaskHint" class="ai-note"></p><div class="ai-edit-grid"><div class="ai-edit-column"><div class="ai-edit-label"><label for="aiPrompt">01 · AI görevi ve bağlam</label><button type="button" id="aiCopy" class="ai-btn ai-quiet">Kopyala</button></div><textarea id="aiPrompt" readonly spellcheck="false"></textarea></div><div class="ai-edit-column"><div class="ai-edit-label"><label for="aiAnswer">02 · AI cevabı</label><label for="aiSingleFile" class="ai-btn ai-quiet ai-file-button">Dosyadan al<input id="aiSingleFile" type="file" accept=".txt,.md,.json" hidden></label></div><textarea id="aiAnswer" spellcheck="false" placeholder="Modelin ham yanıtını burada yapıştır. İstenen çıktı biçimini değiştirme."></textarea><div class="ai-answer-meta"><span id="aiCharCount">0 karakter</span><span id="aiDraftStatus"></span></div></div></div><div class="ai-editor-footer"><span class="ai-note" id="aiSaveNote">Kaydedilen cevap üretim motoruna gönderilir.</span><button class="ai-btn ai-primary" id="aiSave" type="button" disabled>Cevabı gönder ve ilerlet →</button></div></div></article></div></section>'
  + '<details class="ai-card ai-mcp"><summary><span><span class="ai-overline">OTOMASYON</span><strong>Codex / MCP bağlantısı</strong></span><span class="ai-note">Kurulum ve araçlar</span></summary><p>Codex çalışıyorsa görevleri bu ekrana dosya yüklemeden doğrudan MCP ile okuyup cevaplayabilir. Bu bölüm bağlantı durumunu ölçmez.</p><pre id="aiMcpCommand"></pre><div class="ai-row"><button class="ai-btn" type="button" id="aiCopyMcp">Kurulum komutlarını kopyala</button><button class="ai-btn" type="button" id="aiHealth">Dış AI sağlık kontrolü</button></div><div id="aiHealthResults" class="ai-health-results" hidden></div></details>'
  + '<div id="aiNotice" class="ai-notice" role="status" aria-live="polite" hidden></div>';
$("promptsView").after(root);

let jobs = [], currentId = null, records = [], filter = "pending", scope = "", selectedKey = null;
let editorKey = null, editorAnswer = null, bulkFile = null, refreshSeq = 0, refreshTimer, noticeTimer;
const drafts = new Map();
let countKey = "", jobSignature = "";
const mcpCommand = '$server = Join-Path (Get-Location) "ffmpeg-helper\\mcp\\sunucu.js"\ncodex mcp add yt-pipeline -- node "$server"\ncodex mcp list';
$("aiMcpCommand").textContent = mcpCommand;

function notice(message, error = false) {
  clearTimeout(noticeTimer);
  const n = $("aiNotice");
  n.textContent = message;
  n.classList.toggle("error", error);
  n.hidden = false;
  noticeTimer = setTimeout(() => { n.hidden = true; }, error ? 9000 : 4500);
}
async function send(msg) {
  const r = await chrome.runtime.sendMessage(msg);
  if (!r?.ok) throw new Error(r?.hata || "İşlem başarısız.");
  return r;
}
async function run(btn, fn) {
  if (btn.disabled) return;
  btn.disabled = true; btn.setAttribute("aria-busy","true");
  try { await fn(); } catch (e) { notice(String(e?.message || e), true); }
  finally { btn.removeAttribute("aria-busy"); btn.disabled = false; updateControls(); }
}
const isCurrent = r => {
  const j = jobs.find(x => x.id === r.jobId);
  return !!j?.external_ai && !terminal(j) && Number(j.external_ai_revision || 0) === Number(r.revision || 0);
};
const activeRecords = () => records.filter(isCurrent);
const scoped = () => activeRecords().filter(r => !scope || r.jobId === scope);
const selectedRecord = () => scoped().find(r => r.key === selectedKey);
const busy = id => $(id).getAttribute("aria-busy") === "true";
function updateControls() {
  const active = jobs.find(j => j.id === currentId && !terminal(j));
  $("aiToggleMode").disabled = !active || busy("aiToggleMode");
  $("aiExport").disabled = !scoped().some(r => !r.answer) || busy("aiExport");
  $("aiImport").disabled = !bulkFile || busy("aiImport");
  $("aiClearFile").disabled = !bulkFile || busy("aiImport");
  const r = selectedRecord();
  $("aiSave").disabled = !r || !!r.answer || !$("aiAnswer").value.trim() || busy("aiSave");
}
function updateCounts() {
  const all = activeRecords(), rows = scoped();
  const n = all.filter(r => !r.answer).length;
  badge.hidden = !n; badge.textContent = String(n);
  $("aiPending").textContent = n;
  $("aiAnswered").textContent = all.length - n;
  $("aiJobs").textContent = jobs.filter(j => j.external_ai && !terminal(j)).length;
  $("aiFilteredPending").textContent = rows.filter(r => !r.answer).length;
  $("aiFilteredAnswered").textContent = rows.filter(r => r.answer).length;
}
function updateCurrent() {
  const j = jobs.find(x => x.id === currentId);
  $("aiCurrentName").textContent = j ? jobName(j) : "İş seçilmedi";
  $("aiCurrentMode").textContent = !j ? "Sol menüden bir yayın seç." : terminal(j) ? "Tamamlanmış veya iptal edilmiş yayın." : j.external_ai ? "Dış AI aktif · görevler manuel veya MCP ile yanıtlanır." : "Claude modu aktif.";
  $("aiToggleMode").textContent = j?.external_ai ? "Claude moduna dön" : "Dış AI moduna geçir";
  banner.hidden = !j?.external_ai || terminal(j);
  if (!banner.hidden) {
    const r = records.find(x => x.key === j.external_ai_wait);
    $("aiHomeTitle").textContent = j.external_ai_wait ? taskName(r?.task) + " · AI cevabı bekliyor" : "Dış AI üretim modu";
    $("aiHomeText").textContent = j.external_ai_wait ? "Görevi AI Stüdyo'da yanıtla veya Codex üzerinden gönder." : "İçerik görevleri AI Stüdyo ve MCP ile yürütülür.";
  }
}
function updateScope() {
  const eligible = jobs.filter(j => j.external_ai && !terminal(j));
  const key = JSON.stringify(eligible.map(j => [j.id,jobName(j)]));
  if (key !== countKey) {
    countKey = key;
    $("aiScope").replaceChildren(new Option("Tüm açık işler",""), ...eligible.map(j => new Option(jobName(j),j.id)));
  }
  if (scope && !eligible.some(j => j.id === scope)) scope = "";
  $("aiScope").value = scope;
}
function updateAnswerMeta() {
  const r = selectedRecord(), value = $("aiAnswer").value;
  $("aiCharCount").textContent = value.length.toLocaleString("tr-TR") + " karakter";
  $("aiDraftStatus").textContent = r?.answer ? "Kaydedilmiş cevap" : value.trim() ? "Gönderilmemiş taslak" : "";
  updateControls();
}
function renderEditor() {
  const r = selectedRecord();
  $("aiEditorEmpty").hidden = !!r;
  $("aiEditorBody").hidden = !r;
  if (!r) { editorKey = null; editorAnswer = null; updateControls(); return; }
  const j = jobs.find(x => x.id === r.jobId);
  $("aiTaskJob").textContent = jobName(j);
  $("aiTaskTitle").textContent = taskName(r.task);
  $("aiTaskStatus").textContent = r.answer ? "Cevaplandı" : "Cevap bekliyor";
  $("aiTaskStatus").classList.toggle("done", !!r.answer);
  $("aiTaskHint").textContent = r.web ? "Bu görev gerçek web araştırması gerektiriyor. Kaynak ve bulguları uydurma." : "Görevin istediği çıktı formatını koru. Kaynaklar veya zaman kodları verilmemişse uydurma.";
  if (editorKey !== r.key || editorAnswer !== r.answer) {
    editorKey = r.key; editorAnswer = r.answer;
    $("aiPrompt").value = external.baglam(r,records);
    $("aiAnswer").value = r.answer || drafts.get(r.key) || "";
    $("aiPrompt").scrollTop = 0; $("aiAnswer").scrollTop = 0;
  }
  $("aiAnswer").readOnly = !!r.answer;
  $("aiSingleFile").disabled = !!r.answer;
  $("aiSaveNote").textContent = r.answer ? "Kaydedilmiş cevap · tekrar gönderilmez." : "Cevap kaydedilir ve mevcut üretim akışı devam eder.";
  updateAnswerMeta();
}
function renderQueue() {
  updateScope(); updateCounts(); updateCurrent();
  const rows = scoped().filter(r => filter === "answered" ? !!r.answer : !r.answer);
  if (!rows.some(r => r.key === selectedKey)) selectedKey = rows[0]?.key || null;
  const list = $("aiTaskList");
  const scroll = list.scrollTop;
  list.replaceChildren();
  if (!rows.length) {
    list.append(el("p","ai-queue-empty",filter === "pending" ? "Bekleyen görev yok. İş başladığında görevler otomatik görünür." : "Henüz kaydedilmiş cevap yok."));
  }
  for (const r of rows) {
    const j = jobs.find(x => x.id === r.jobId);
    const button = el("button","ai-task" + (r.key === selectedKey ? " selected" : ""));
    button.type = "button"; button.setAttribute("aria-pressed", String(r.key === selectedKey));
    const dot = el("span","ai-task-dot" + (r.answer ? " done" : ""));
    const info = el("span","ai-task-info");
    info.append(el("strong","",taskName(r.task)),el("small","",jobName(j)),el("time","",when(r.createdAt)));
    button.append(dot,info);
    button.addEventListener("click", () => { selectedKey = r.key; renderQueue(); });
    list.append(button);
  }
  list.scrollTop = scroll;
  renderEditor();
}
async function refresh() {
  const seq = ++refreshSeq;
  try {
    const next = await external.liste();
    if (seq !== refreshSeq) return;
    records = next;
    if (root.hidden) { updateCounts(); updateCurrent(); updateControls(); }
    else renderQueue();
  } catch (e) { notice(String(e?.message || e), true); }
}
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh,120);
}
export function syncExternalAI(nextJobs, selectedId) {
  jobs = nextJobs; currentId = selectedId;
  // Log/Flow ilerlemesi görev listesi ve editör odağını gereksiz yere yeniden kurmasın.
  const next = JSON.stringify([selectedId, ...jobs.filter(j => !terminal(j) && (j.external_ai || j.id === currentId))
    .map(j => [j.id,jobName(j),!!j.external_ai,j.external_ai_revision || 0,j.external_ai_wait || "",j.durum])]);
  if (next === jobSignature) return;
  jobSignature = next;
  if (!root.hidden) renderQueue();
  else { updateCounts(); updateCurrent(); }
}
export function setExternalAIView(visible) {
  const changed = root.hidden === visible;
  root.hidden = !visible;
  if (visible && changed) { renderQueue(); refresh(); }
}
function download(data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  const a = el("a"); a.href = url; a.download = "yt-pipeline-ai-gorevleri.json";
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url),1000);
}
function setFile(file) {
  bulkFile = file || null;
  $("aiFileName").textContent = bulkFile ? bulkFile.name : "JSON cevap paketini seç";
  $("aiDrop").classList.toggle("has-file",!!bulkFile);
  if (!bulkFile) $("aiBulkFile").value = "";
  updateControls();
}
$("aiNewForm").addEventListener("submit", e => {
  e.preventDefault();
  run($("aiStart"),async () => {
    await send({tip:"konuEkle",konu:$("aiTopic").value.trim(),externalAI:true});
    $("aiTopic").value = ""; scope = ""; filter = "pending";
    setFilterButtons(); notice("Dış AI işi oluşturuldu. Görev geldiğinde burada görünecek."); await refresh();
  });
});
$("aiToggleMode").addEventListener("click", () => run($("aiToggleMode"),async () => {
  const j = jobs.find(x => x.id === currentId && !terminal(x));
  if (!j) throw new Error("Açık bir iş seç.");
  if (!confirm(jobName(j) + " için üretim modu değiştirilsin mi? Bekleyen AI görevleri geçersiz olabilir.")) return;
  await send({tip:"externalAiMode",id:j.id,enabled:!j.external_ai});
  notice("Üretim modu değiştirildi."); await refresh();
}));
$("aiExport").addEventListener("click", () => run($("aiExport"),async () => {
  const data = await send({tip:"externalAiList",id:scope || null,master:true});
  delete data.ok;
  const keys = new Set(scoped().filter(r => !r.answer).map(r => r.key));
  data.requests = (data.requests || []).filter(r => keys.has(r.key));
  data.futureTasks = (data.futureTasks || []).filter(r => keys.has(r.scriptKey));
  if (!data.requests.length) throw new Error("Bekleyen görev bulunamadı. Yenileyip tekrar dene.");
  download(data); notice(data.requests.length + " görev indirildi.");
}));
$("aiBulkFile").addEventListener("change", e => setFile(e.target.files[0]));
$("aiDrop").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("aiBulkFile").click(); } });
for (const event of ["dragenter","dragover"]) $("aiDrop").addEventListener(event, e => { e.preventDefault(); $("aiDrop").classList.add("drag"); });
$("aiDrop").addEventListener("dragleave", () => $("aiDrop").classList.remove("drag"));
$("aiDrop").addEventListener("drop", e => { e.preventDefault(); $("aiDrop").classList.remove("drag"); setFile(e.dataTransfer.files[0]); });
$("aiClearFile").addEventListener("click", () => setFile(null));
$("aiImport").addEventListener("click", () => run($("aiImport"),async () => {
  const file = bulkFile;
  const p = JSON.parse(await file.text());
  const allowed = new Set(activeRecords().filter(r => !r.answer).map(r => r.key));
  if (!Array.isArray(p?.answers) || !p.answers.length || p.answers.some(x => !allowed.has(x.key))) throw new Error("Paket eski, cevaplanmış veya bilinmeyen görev içeriyor. Güncel görev paketini indir.");
  const r = await send({tip:"externalAiBatch",paket:p});
  for (const a of p.answers) drafts.delete(a.key);
  setFile(null); notice(r.adet + " cevap kaydedildi."); await refresh();
}));
function setFilterButtons() {
  root.querySelectorAll("[data-ai-filter]").forEach(b => b.setAttribute("aria-pressed",String(b.dataset.aiFilter === filter)));
}
root.querySelectorAll("[data-ai-filter]").forEach(b => b.addEventListener("click", () => { filter = b.dataset.aiFilter; setFilterButtons(); renderQueue(); }));
$("aiScope").addEventListener("change", e => { scope = e.target.value; renderQueue(); });
$("aiRefresh").addEventListener("click", () => run($("aiRefresh"), refresh));
$("aiCopy").addEventListener("click", () => run($("aiCopy"), async () => { await navigator.clipboard.writeText($("aiPrompt").value); notice("Görev ve bağlam kopyalandı."); }));
$("aiAnswer").addEventListener("input", () => { if (editorKey) drafts.set(editorKey,$("aiAnswer").value); updateAnswerMeta(); });
$("aiSingleFile").addEventListener("change", async e => {
  const key = editorKey, file = e.target.files[0]; e.target.value = "";
  if (!file || !key) return;
  try {
    const value = await file.text();
    const r = records.find(x => x.key === key);
    if (!r || r.answer) return;
    drafts.set(key,value);
    if (editorKey === key) { $("aiAnswer").value = value; updateAnswerMeta(); }
  } catch (err) { notice(String(err?.message || err),true); }
});
$("aiSave").addEventListener("click", () => run($("aiSave"), async () => {
  const r = selectedRecord(), answer = $("aiAnswer").value;
  if (!r || r.answer) throw new Error("Geçerli bekleyen görev seç.");
  await send({tip:"externalAiAnswer",key:r.key,answer});
  drafts.delete(r.key); notice("Cevap kaydedildi, iş akışına teslim edildi."); await refresh();
}));
$("aiCopyMcp").addEventListener("click", () => run($("aiCopyMcp"),async () => { await navigator.clipboard.writeText(mcpCommand); notice("Komutlar kopyalandı. Proje klasöründe PowerShell'e yapıştır."); }));
$("aiHealth").addEventListener("click", () => run($("aiHealth"), async () => {
  const out = $("aiHealthResults"); out.hidden = false;
  out.replaceChildren(el("p","ai-note","Sağlayıcılar kontrol ediliyor…"));
  try {
    const r = await send({tip:"saglikKontrol",externalAI:true});
    out.replaceChildren(...(r.sonuclar || []).map(s => {
      const line = el("div","ai-health-line");
      line.append(el("strong",s.ok ? "ok" : "warn",(s.ok ? "✓ " : "! ") + s.ad),el("span","",s.tani || s.adim || "")); return line;
    }));
  } catch(e) { out.replaceChildren(el("p","ai-note",String(e?.message || e))); throw e; }
}));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && Object.keys(changes).some(k => k.startsWith(external.PREFIX))) scheduleRefresh();
});
refresh();
