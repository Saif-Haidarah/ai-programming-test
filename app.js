const DB_NAME = "AdaptiveHybridAIDB";
const DB_VERSION = 1;
const STORE_NAME = "sessions";

let appConfig = {
  server_enabled: false,
  server_url: "",
  cloud_fallback_model: "gemini-2.5-flash",
  lazy_artifacts: true
};

let currentArtifacts = {
  mermaid_code: "",
  sandbox_html: ""
};

let mermaidScriptLoaded = false;

/* --- 1. IndexedDB Layer (Local Cache & Persistence) --- */
function openSessionsDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveSessionEntry(entry) {
  const db = await openSessionsDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllSessionEntries() {
  const db = await openSessionsDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function clearAllSessionEntries() {
  const db = await openSessionsDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

/* --- 2. Thumb Edge-Swipe Drawer (< 100ms response via transform) --- */
const drawer = document.getElementById("side-drawer");
const backdrop = document.getElementById("drawer-backdrop");
const edgeZone = document.getElementById("edge-swipe-zone");
let dragStartX = null;
let isDraggingDrawer = false;

function setDrawerOpen(open) {
  drawer.style.transform = "";
  drawer.classList.toggle("open", open);
  if (open) {
    backdrop.hidden = false;
    requestAnimationFrame(() => backdrop.classList.add("visible"));
  } else {
    backdrop.classList.remove("visible");
    setTimeout(() => { backdrop.hidden = true; }, 160);
  }
}

edgeZone.addEventListener("pointerdown", (e) => {
  dragStartX = e.clientX;
  isDraggingDrawer = true;
  drawer.style.transition = "none";
  edgeZone.setPointerCapture(e.pointerId);
});

edgeZone.addEventListener("pointermove", (e) => {
  if (!isDraggingDrawer || dragStartX === null) return;
  const deltaX = dragStartX - e.clientX; // السحب من اليمين إلى اليسار يفتح القائمة في RTL
  const drawerWidth = drawer.offsetWidth || 300;
  const clamped = Math.max(0, Math.min(drawerWidth, deltaX));
  const offsetPercent = 100 - (clamped / drawerWidth) * 100;
  drawer.style.transform = `translate3d(${offsetPercent}%, 0, 0)`;
});

edgeZone.addEventListener("pointerup", (e) => {
  if (!isDraggingDrawer) return;
  const deltaX = dragStartX - e.clientX;
  isDraggingDrawer = false;
  dragStartX = null;
  drawer.style.transition = "";
  setDrawerOpen(deltaX > 55);
});

document.getElementById("open-drawer-btn").addEventListener("click", () => setDrawerOpen(true));
document.getElementById("close-drawer-btn").addEventListener("click", () => setDrawerOpen(false));
backdrop.addEventListener("click", () => setDrawerOpen(false));

/* --- 3. Config Loader & Server / Cloud Routing --- */
async function loadConfig() {
  try {
    const resp = await fetch("./config.json", { cache: "no-store" });
    if (resp.ok) {
      const parsed = await resp.json();
      appConfig = { ...appConfig, ...parsed };
    }
  } catch (_) {}

  const serverOn = Boolean(appConfig.server_enabled && appConfig.server_url);
  document.getElementById("server-pill").textContent = serverOn ? "الخادم: متصل" : "الخادم: مقفل (وضع السحابة/JS)";
  document.getElementById("mode-status").textContent = serverOn
    ? "وضع الخادم الكامل + الذاكرة"
    : "وضع المتصفح والسحابة الخفيف";
  document.getElementById("active-provider-badge").textContent = serverOn ? "Server Active" : "Browser + Cloud";
}

function detectIntelligentArtifacts(text) {
  const mermaidMatch = text.match(/```mermaid\s*([\s\S]*?)```/i);
  const htmlMatch = text.match(/```(?:html|svg)\s*([\s\S]*?)```/i);
  currentArtifacts.mermaid_code = mermaidMatch ? mermaidMatch[1].trim() : "";
  currentArtifacts.sandbox_html = htmlMatch ? htmlMatch[1].trim() : "";

  const panel = document.getElementById("artifact-panel");
  const hasAny = Boolean(currentArtifacts.mermaid_code || currentArtifacts.sandbox_html);
  panel.hidden = !hasAny;
  document.getElementById("mermaid-stage").hidden = true;
  document.getElementById("sandbox-stage").hidden = true;
}

async function renderMermaidOnDemand() {
  const stage = document.getElementById("mermaid-stage");
  if (!currentArtifacts.mermaid_code) return;
  stage.hidden = false;
  stage.textContent = "جاري تحميل عارض Mermaid...";

  if (!mermaidScriptLoaded) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js";
      script.onload = () => {
        window.mermaid.initialize({ startOnLoad: false, theme: "dark" });
        mermaidScriptLoaded = true;
        resolve();
      };
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }
  const { svg } = await window.mermaid.render("mmd_" + Date.now(), currentArtifacts.mermaid_code);
  stage.innerHTML = svg;
}

function runSandboxOnDemand() {
  const frame = document.getElementById("sandbox-stage");
  if (!currentArtifacts.sandbox_html) return;
  frame.hidden = false;
  frame.srcdoc = currentArtifacts.sandbox_html;
}

async function queryBackendOrCloud(prompt) {
  if (appConfig.server_enabled && appConfig.server_url) {
    const resp = await fetch(appConfig.server_url.replace(/\/$/, "") + "/api/step", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt })
    });
    if (resp.ok) {
      const data = await resp.json();
      return {
        text: data.output_preview || data.reply || "",
        source: `${data.provider || "server"} (${data.model || ""})`
      };
    }
  }

  const userKey = document.getElementById("cloud-api-key").value.trim();
  if (userKey) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${appConfig.cloud_fallback_model}:generateContent?key=${encodeURIComponent(userKey)}`;
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 512, temperature: 0.25 }
      })
    });
    if (resp.ok) {
      const data = await resp.json();
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      return { text: reply, source: `Cloud Direct (${appConfig.cloud_fallback_model})` };
    }
  }

  return {
    text: "الخادم مقفل حالياً ولم يُدخل مفتاح سحابي مباشر. يمكنك معاينة مخططات Mermaid وSVG محلياً أو تنزيل/استيراد بياناتك من القائمة الجانبية.",
    source: "Local Browser Mode"
  };
}

function appendMessageBubble(role, text, meta = "") {
  const feed = document.getElementById("messages-feed");
  const card = document.createElement("article");
  card.className = `msg ${role}`;
  if (meta) {
    const m = document.createElement("div");
    m.className = "msg-meta";
    m.textContent = meta;
    card.appendChild(m);
  }
  const body = document.createElement("div");
  body.textContent = text;
  card.appendChild(body);
  feed.appendChild(card);
  card.scrollIntoView({ behavior: "smooth", block: "end" });
}

async function refreshHistoryUI() {
  const entries = await getAllSessionEntries();
  document.getElementById("cache-count-pill").textContent = `IndexedDB: ${entries.length}`;
  const list = document.getElementById("history-list");
  list.innerHTML = "";
  entries.slice(-10).reverse().forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item.prompt.slice(0, 48);
    li.addEventListener("click", () => {
      appendMessageBubble("user", item.prompt, "من الكاش المحلي");
      appendMessageBubble("assistant", item.reply, item.source);
      detectIntelligentArtifacts(item.reply);
      setDrawerOpen(false);
    });
    list.appendChild(li);
  });
}

/* --- 4. Export JSON & Atomic Compressed Drive Migration --- */
async function exportSessionsAsJsonFile() {
  const entries = await getAllSessionEntries();
  const payload = {
    exported_at: new Date().toISOString(),
    app: "AdaptiveHybridAI",
    entries
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `adaptive_hybrid_session_${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function migrateCompressedToDrive() {
  const feedback = document.getElementById("sync-feedback");
  const entries = await getAllSessionEntries();
  if (!entries.length) {
    feedback.textContent = "لا توجد بيانات في IndexedDB للترحيل.";
    return;
  }
  if (!appConfig.server_enabled || !appConfig.server_url) {
    feedback.textContent = "الخادم مقفل؛ استخدم تنزيل JSON لحفظه محلياً ثم ارفعه إلى Drive.";
    return;
  }
  feedback.textContent = "جاري ضغط البيانات وإرسالها للحفظ الذري على Drive...";
  const rawJson = JSON.stringify({ entries, migrated_at: new Date().toISOString() });
  const resp = await fetch(appConfig.server_url.replace(/\/$/, "") + "/api/migrate_atomic", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: rawJson
  });
  feedback.textContent = resp.ok
    ? "تم الترحيل والحفظ الذري في Google Drive بنجاح."
    : "تعذر الوصول إلى نقطة الترحيل في الخادم.";
}

document.getElementById("prompt-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = document.getElementById("prompt-input");
  const prompt = input.value.trim();
  if (!prompt) return;
  input.value = "";
  appendMessageBubble("user", prompt);

  const result = await queryBackendOrCloud(prompt);
  appendMessageBubble("assistant", result.text, result.source);
  detectIntelligentArtifacts(result.text);

  await saveSessionEntry({
    id: String(Date.now()),
    created_at: new Date().toISOString(),
    prompt,
    reply: result.text,
    source: result.source
  });
  await refreshHistoryUI();
});

document.getElementById("lazy-mermaid-btn").addEventListener("click", renderMermaidOnDemand);
document.getElementById("lazy-sandbox-btn").addEventListener("click", runSandboxOnDemand);
document.getElementById("export-json-btn").addEventListener("click", exportSessionsAsJsonFile);
document.getElementById("quick-export-btn").addEventListener("click", exportSessionsAsJsonFile);
document.getElementById("sync-drive-btn").addEventListener("click", migrateCompressedToDrive);
document.getElementById("clear-cache-btn").addEventListener("click", async () => {
  await clearAllSessionEntries();
  await refreshHistoryUI();
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

window.addEventListener("DOMContentLoaded", async () => {
  await loadConfig();
  await refreshHistoryUI();
});
