const els = {
  statusDot: document.getElementById("statusDot"),
  expandBtn: document.getElementById("expandBtn"),
  settingsToggleBtn: document.getElementById("settingsToggleBtn"),
  settingsPanel: document.getElementById("settingsPanel"),
  apiUrlInput: document.getElementById("apiUrlInput"),
  accessKeyInput: document.getElementById("accessKeyInput"),
  modelInput: document.getElementById("modelInput"),
  pingBtn: document.getElementById("pingBtn"),
  statusMsg: document.getElementById("statusMsg"),

  mainContainer: document.getElementById("mainContainer"),
  chatBox: document.getElementById("chatBox"),
  artifactBadge: document.getElementById("artifactBadge"),
  viewSandboxBtn: document.getElementById("viewSandboxBtn"),
  viewCodeBtn: document.getElementById("viewCodeBtn"),
  downloadPyBtn: document.getElementById("downloadPyBtn"),
  reasoningBanner: document.getElementById("reasoningBanner"),
  reasoningText: document.getElementById("reasoningText"),
  sandboxSurface: document.getElementById("sandboxSurface"),
  codeSurface: document.getElementById("codeSurface"),

  attachedCodeInput: document.getElementById("attachedCodeInput"),
  attachedTestsInput: document.getElementById("attachedTestsInput"),
  promptInput: document.getElementById("promptInput"),
  sendBtn: document.getElementById("sendBtn"),
};

const state = {
  viewMode: "sandbox", // "sandbox" | "code"
  expanded: false,
  lastCode: "",
  lastSandboxLog: "سجل الفحص والاختبارات سيظهر هنا...",
};

function cleanUrl(u) {
  return (u || "").trim().replace(/\/+$/, "");
}

function savePrefs() {
  localStorage.setItem("ui_api_url", cleanUrl(els.apiUrlInput.value));
  localStorage.setItem("ui_access_key", els.accessKeyInput.value.trim());
  localStorage.setItem("ui_model", els.modelInput.value.trim() || "phi4-mini");
}

function loadPrefs() {
  els.apiUrlInput.value = localStorage.getItem("ui_api_url") || "";
  els.accessKeyInput.value = localStorage.getItem("ui_access_key") || "";
  els.modelInput.value = localStorage.getItem("ui_model") || "phi4-mini";
}

function addChatMessage(text, kind = "step") {
  const div = document.createElement("div");
  div.className = `msg msg-${kind}`;
  div.textContent = text;
  els.chatBox.appendChild(div);
  els.chatBox.scrollTop = els.chatBox.scrollHeight;
}

function setViewMode(mode) {
  state.viewMode = mode;
  const isCode = mode === "code";
  els.viewCodeBtn.classList.toggle("active", isCode);
  els.viewSandboxBtn.classList.toggle("active", !isCode);
  els.codeSurface.hidden = !isCode;
  els.sandboxSurface.hidden = isCode;
  if (isCode) {
    els.codeSurface.value = state.lastCode;
  } else {
    els.sandboxSurface.textContent = state.lastSandboxLog;
  }
}

function toggleExpand() {
  state.expanded = !state.expanded;
  els.mainContainer.classList.toggle("expanded", state.expanded);
  els.expandBtn.textContent = state.expanded ? "تصغير اللوحة" : "توسيع كامل";
}

async function pingServer() {
  savePrefs();
  const base = cleanUrl(els.apiUrlInput.value);
  if (!base) {
    els.statusDot.className = "dot err";
    els.statusMsg.textContent = "أدخل رابط الخادم أولاً.";
    return false;
  }
  try {
    const res = await fetch(`${base}/health`, {
      headers: { "X-Access-Key": els.accessKeyInput.value.trim() },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    els.statusDot.className = "dot ok";
    els.statusMsg.textContent = `متصل بالخادم (${data.model || "phi4-mini"})`;
    return true;
  } catch (err) {
    els.statusDot.className = "dot err";
    els.statusMsg.textContent = `تعذر الاتصال (${err.message}). يمكنك استخدام الواجهة يدوياً أو إعادة تشغيل النفق.`;
    return false;
  }
}

async function handleSend() {
  const prompt = els.promptInput.value.trim();
  const code = els.attachedCodeInput.value;
  const unitTests = els.attachedTestsInput.value;
  if (!prompt && !code.trim()) return;

  savePrefs();
  const base = cleanUrl(els.apiUrlInput.value);
  const headers = {
    "Content-Type": "application/json",
    "X-Access-Key": els.accessKeyInput.value.trim(),
  };

  els.sendBtn.disabled = true;
  addChatMessage(prompt || "فحص وإصلاح الكود المرفق", "user");
  els.artifactBadge.className = "pill";
  els.artifactBadge.textContent = "جاري التنفيذ...";

  try {
    if (!base) {
      // عرض محلي فوري إذا لم يكن هناك رابط خادم متصل
      state.lastCode = code || `# الطلب:\n# ${prompt}\n`;
      state.lastSandboxLog =
        "لم يتم ضبط رابط خادم نشط بعد.\nتم حفظ النص والكود في الـ Artifact؛ أضف رابط الخادم من الإعدادات لتشغيل الفحص والإصلاح التلقائي عبر phi4-mini.";
      els.reasoningBanner.hidden = false;
      els.reasoningText.textContent = "أدخل رابط الخادم في الإعدادات لتفعيل الفحص في Sandbox والإصلاح الآلي.";
      setViewMode("sandbox");
      return;
    }

    // خطوة 1: إذا كان هناك كود واختبارات مرفقة نفّذ فحص Sandbox أولاً
    let diag = null;
    if (code.trim() && unitTests.trim()) {
      addChatMessage("1. تشغيل الفحص الأولي في Sandbox...", "step");
      const chkRes = await fetch(`${base}/sandbox/check`, {
        method: "POST",
        headers,
        body: JSON.stringify({ code, unit_tests: unitTests, prop_tests: "" }),
      });
      diag = await chkRes.json();
      if (!chkRes.ok) throw new Error(diag.error || "فشل الفحص");
    }

    // خطوة 2: طلب البناء أو الإصلاح عبر النموذج
    addChatMessage(`2. الاستدلال وتوليد الحل عبر ${els.modelInput.value.trim() || "phi4-mini"}...`, "step");
    const targetPrompt = diag
      ? `${prompt}\n\nنتيجة الفحص السابقة:\n${diag.traceback || diag.summary}`
      : prompt;

    const chatRes = await fetch(`${base}/api/smart-chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: els.modelInput.value.trim() || "phi4-mini",
        prompt:
          `أنت مهندس بايثون. أعد كود بايثون الكامل فقط داخل كتلة \`\`\`python ... \`\`\` مع سطر موجز يبدأ بـ "السبب:" يشرح الاستدلال.\n\nالطلب:\n${targetPrompt}\n\n${code ? `الكود الحالي:\n\`\`\`python\n${code}\n\`\`\`` : ""}`,
        options: { temperature: 0.2 },
      }),
    });
    const chatData = await chatRes.json();
    if (!chatRes.ok) throw new Error(chatData.error || "فشل التوليد");

    const rawReply = chatData.response || "";
    const codeMatch = rawReply.match(/```python\s*([\s\S]*?)```/i);
    state.lastCode = codeMatch ? codeMatch[1].trim() : rawReply.trim();

    const reasonMatch = rawReply.match(/السبب\s*[:：]\s*(.+)/);
    if (reasonMatch) {
      els.reasoningBanner.hidden = false;
      els.reasoningText.textContent = reasonMatch[1].trim();
    } else {
      els.reasoningBanner.hidden = true;
    }

    // خطوة 3: إعادة الفحص في Sandbox إذا توفرت اختبارات
    if (unitTests.trim()) {
      addChatMessage("3. التحقق من الكود المولّد داخل Sandbox...", "step");
      const recheckRes = await fetch(`${base}/sandbox/check`, {
        method: "POST",
        headers,
        body: JSON.stringify({ code: state.lastCode, unit_tests: unitTests, prop_tests: "" }),
      });
      const recheckData = await recheckRes.json();
      state.lastSandboxLog = recheckData.traceback || recheckData.summary || "تم الفحص.";
      els.artifactBadge.className = `pill ${recheckData.passed ? "ok" : "err"}`;
      els.artifactBadge.textContent = recheckData.passed ? "ناجح في Sandbox" : "فشل في Sandbox";
      addChatMessage(recheckData.passed ? "✅ نجحت الاختبارات في Sandbox." : "❌ ما زال هناك فشل، راجع خلفية الفحص.", "step");
    } else {
      state.lastSandboxLog = diag ? (diag.traceback || diag.summary) : rawReply;
      els.artifactBadge.className = "pill ok";
      els.artifactBadge.textContent = "الكود جاهز";
    }

    setViewMode("sandbox");
  } catch (err) {
    els.artifactBadge.className = "pill err";
    els.artifactBadge.textContent = "خطأ";
    state.lastSandboxLog = `تعذر إتمام الطلب: ${err.message}`;
    addChatMessage(`⚠️ ${err.message}`, "step");
    setViewMode("sandbox");
  } finally {
    els.sendBtn.disabled = false;
  }
}

els.settingsToggleBtn.addEventListener("click", () => {
  els.settingsPanel.hidden = !els.settingsPanel.hidden;
});
els.expandBtn.addEventListener("click", toggleExpand);
els.pingBtn.addEventListener("click", pingServer);
els.viewSandboxBtn.addEventListener("click", () => setViewMode("sandbox"));
els.viewCodeBtn.addEventListener("click", () => setViewMode("code"));
els.sendBtn.addEventListener("click", handleSend);

els.downloadPyBtn.addEventListener("click", () => {
  const blob = new Blob([state.lastCode || "# empty\n"], { type: "text/x-python;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "solution.py";
  a.click();
  URL.revokeObjectURL(url);
});

[els.apiUrlInput, els.accessKeyInput, els.modelInput].forEach((el) => el.addEventListener("change", savePrefs));

loadPrefs();
setViewMode("sandbox");
