(() => {
  "use strict";

  const DEMO = {
    prompt: "أصلح دالة حساب الخصم بحيث ترفض النسب السالبة أو الأكبر من 100 وتجتاز الاختبارات.",
    code: `def apply_discount(price: float, pct: float) -> float:
    return price - (price * pct / 100.0)
`,
    tests: `import pytest
from target import apply_discount

def test_ok():
    assert apply_discount(200, 10) == 180.0

def test_bounds():
    with pytest.raises(ValueError):
        apply_discount(200, -5)
    with pytest.raises(ValueError):
        apply_discount(200, 120)
`,
  };

  function byId(id) {
    return document.getElementById(id);
  }

  const els = {
    statusDot: byId("statusDot"),
    modelChip: byId("modelChip"),
    expandBtn: byId("expandBtn"),
    settingsBtn: byId("settingsBtn"),
    settingsDrawer: byId("settingsDrawer"),
    apiUrlInput: byId("apiUrlInput"),
    accessKeyInput: byId("accessKeyInput"),
    modelInput: byId("modelInput"),
    pingBtn: byId("pingBtn"),
    demoBtn: byId("demoBtn"),
    statusText: byId("statusText"),

    workspace: byId("workspace"),
    chatStream: byId("chatStream"),
    artifactBadge: byId("artifactBadge"),
    artifactTitle: byId("artifactTitle"),
    pipelineRow: byId("pipelineRow"),
    reasoningCard: byId("reasoningCard"),
    reasoningText: byId("reasoningText"),
    sandboxSurface: byId("sandboxSurface"),
    codeSurface: byId("codeSurface"),

    viewSandboxBtn: byId("viewSandboxBtn"),
    viewCodeBtn: byId("viewCodeBtn"),
    savePyBtn: byId("savePyBtn"),
    copyBtn: byId("copyBtn"),

    attachPanel: byId("attachPanel"),
    attachedCode: byId("attachedCode"),
    attachedTests: byId("attachedTests"),
    promptInput: byId("promptInput"),
    sendBtn: byId("sendBtn"),
  };

  const state = {
    viewMode: "sandbox", // "sandbox" | "code"
    expanded: false,
    codeText: DEMO.code,
    sandboxText: els.sandboxSurface ? els.sandboxSurface.textContent : "",
    stages: [
      { name: "Input", desc: "استلام الطلب والمرفقات", status: "idle" },
      { name: "phi4-mini", desc: "استدلال وتوليد أو إصلاح", status: "idle" },
      { name: "Sandbox", desc: "اختبار pytest والحالات الحدية", status: "idle" },
      { name: "Artifact", desc: "تجهيز المخرجات والكود", status: "idle" },
    ],
  };

  function getPref(key, fallback = "") {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (_) {
      return fallback;
    }
  }

  function setPref(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (_) {}
  }

  function cleanUrl(u) {
    return String(u || "").trim().replace(/\/+$/, "");
  }

  function syncChip() {
    const m = ((els.modelInput && els.modelInput.value) || "phi4-mini").trim() || "phi4-mini";
    if (els.modelChip) els.modelChip.textContent = m;
  }

  function savePrefs() {
    syncChip();
    setPref("ui_v4_url", cleanUrl(els.apiUrlInput && els.apiUrlInput.value));
    setPref("ui_v4_key", ((els.accessKeyInput && els.accessKeyInput.value) || "").trim());
    setPref("ui_v4_model", ((els.modelInput && els.modelInput.value) || "phi4-mini").trim() || "phi4-mini");
  }

  function loadPrefs() {
    if (els.apiUrlInput) els.apiUrlInput.value = getPref("ui_v4_url", "");
    if (els.accessKeyInput) els.accessKeyInput.value = getPref("ui_v4_key", "");
    if (els.modelInput) els.modelInput.value = getPref("ui_v4_model", "phi4-mini");
    syncChip();
  }

  function addChat(text, kind = "step") {
    if (!els.chatStream) return;
    const div = document.createElement("div");
    div.className = `chat-msg ${kind}`;
    div.textContent = String(text || "");
    els.chatStream.appendChild(div);
    els.chatStream.scrollTop = els.chatStream.scrollHeight;
  }

  function setStatus(text, ok = null) {
    if (els.statusText) els.statusText.textContent = String(text || "");
    if (els.statusDot) {
      els.statusDot.classList.remove("ok", "err");
      if (ok === true) els.statusDot.classList.add("ok");
      if (ok === false) els.statusDot.classList.add("err");
    }
  }

  function setBadge(label, mode = null) {
    if (!els.artifactBadge) return;
    els.artifactBadge.className = "pill pill-idle";
    if (mode === "ok") els.artifactBadge.className = "pill pill-ok";
    if (mode === "err") els.artifactBadge.className = "pill pill-err";
    els.artifactBadge.textContent = String(label || "");
  }

  function setStage(idx, status) {
    if (idx >= 0 && idx < state.stages.length) {
      state.stages[idx].status = status;
      renderPipeline();
    }
  }

  function resetStages() {
    state.stages.forEach((s) => {
      s.status = "idle";
    });
    renderPipeline();
  }

  function renderPipeline() {
    if (!els.pipelineRow) return;
    els.pipelineRow.innerHTML = "";
    state.stages.forEach((st) => {
      const card = document.createElement("div");
      card.className = `stage-item ${st.status}`;

      const title = document.createElement("div");
      title.className = "stage-title";
      title.textContent = st.name;

      const sub = document.createElement("div");
      sub.className = "stage-sub";
      sub.textContent = st.desc;

      card.appendChild(title);
      card.appendChild(sub);
      els.pipelineRow.appendChild(card);
    });
  }

  function setViewMode(mode) {
    state.viewMode = mode === "code" ? "code" : "sandbox";
    const isCode = state.viewMode === "code";

    if (els.viewCodeBtn) els.viewCodeBtn.classList.toggle("active", isCode);
    if (els.viewSandboxBtn) els.viewSandboxBtn.classList.toggle("active", !isCode);

    if (els.artifactTitle) {
      els.artifactTitle.textContent = isCode ? "Generated Code — target.py" : "Execution Pipeline & Sandbox";
    }

    if (els.codeSurface) {
      els.codeSurface.hidden = !isCode;
      if (isCode) els.codeSurface.value = state.codeText || "";
    }

    if (els.sandboxSurface) {
      sandboxSurface.hidden = isCode;
      if (!isCode) els.sandboxSurface.textContent = state.sandboxText || "";
    }
  }

  function toggleExpand() {
    state.expanded = !state.expanded;
    if (els.workspace) els.workspace.classList.toggle("expanded", state.expanded);
    if (els.expandBtn) {
      els.expandBtn.textContent = state.expanded ? "↙ تصغير" : "↗ توسيع";
    }
  }

  function toggleSettings() {
    if (!els.settingsDrawer) return;
    const nextHidden = !els.settingsDrawer.hidden;
    els.settingsDrawer.hidden = nextHidden;
    if (els.settingsBtn) els.settingsBtn.setAttribute("aria-expanded", String(!nextHidden));
  }

  function setReasoning(text) {
    if (!els.reasoningCard || !els.reasoningText) return;
    if (text && text.trim()) {
      els.reasoningCard.hidden = false;
      els.reasoningText.textContent = text.trim();
    } else {
      els.reasoningCard.hidden = true;
      els.reasoningText.textContent = "";
    }
  }

  function setBusy(busy) {
    const flag = Boolean(busy);
    if (els.sendBtn) els.sendBtn.disabled = flag;
    if (els.pingBtn) els.pingBtn.disabled = flag;
  }

  function headers() {
    const h = { "Content-Type": "application/json" };
    const k = ((els.accessKeyInput && els.accessKeyInput.value) || "").trim();
    if (k) h["X-Access-Key"] = k;
    return h;
  }

  function extractCode(raw) {
    const s = String(raw || "");
    const m = s.match(/```(?:python)?\s*([\s\S]*?)```/i);
    return m && m[1] ? m[1].trim() : s.trim();
  }

  function extractReason(raw) {
    const s = String(raw || "");
    const m = s.match(/(?:الاستدلال|السبب|Reasoning)\s*[:：]\s*([^\n]+)/i);
    return m && m[1] ? m[1].trim() : "";
  }

  async function pingServer() {
    savePrefs();
    const base = cleanUrl(els.apiUrlInput && els.apiUrlInput.value);
    if (!base) {
      setStatus("الحالة: أدخل رابط الخادم في الإعدادات أولاً.", false);
      if (els.settingsDrawer) els.settingsDrawer.hidden = false;
      return;
    }
    setBusy(true);
    setStatus("الحالة: جاري فحص الاتصال...", null);
    try {
      const r = await fetch(`${base}/health`, {
        headers: { "X-Access-Key": ((els.accessKeyInput && els.accessKeyInput.value) || "").trim() },
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      setStatus(`الحالة: متصل (${data.model || "phi4-mini"})`, true);
    } catch (e) {
      setStatus(`الحالة: تعذر الاتصال (${(e && e.message) || "خطأ"})`, false);
    } finally {
      setBusy(false);
    }
  }

  async function handleSend() {
    savePrefs();
    const prompt = ((els.promptInput && els.promptInput.value) || "").trim();
    const code = (els.attachedCode && els.attachedCode.value) || "";
    const tests = (els.attachedTests && els.attachedTests.value) || "";
    if (!prompt && !code.trim()) return;

    const base = cleanUrl(els.apiUrlInput && els.apiUrlInput.value);
    setBusy(true);
    resetStages();
    setStage(0, "done");
    setStage(1, "active");
    setBadge("Running", null);
    addChat(prompt || "فحص وإصلاح الكود المرفق", "user");

    try {
      if (!base) {
        const draft = code.trim() ? code : `# ${prompt}\n\ndef solve(x):\n    return x\n`;
        state.codeText = draft;
        state.sandboxText =
          "لا يوجد رابط خادم متصل حالياً؛ تم عرض المسودة في (عرض الكود).\nأضف رابط الخادم من الإعدادات لتشغيل phi4-mini و Sandbox.";
        setReasoning("الوضع المحلي: لم يتم ربط خادم بعد.");
        setStage(1, "done");
        setStage(3, "done");
        setBadge("Local Draft", null);
        setViewMode("code");
        return;
      }

      const model = ((els.modelInput && els.modelInput.value) || "phi4-mini").trim() || "phi4-mini";
      addChat(`1. استدلال وتوليد عبر ${model}...`, "step");

      const promptBody = [
        "أنت مهندس بايثون. اكتب سطراً يبدأ بـ (السبب:) يوضح الاستدلال، ثم أعد الكود الكامل داخل ```python ... ```.",
        `الطلب: ${prompt || "افحص وأصلح الكود المرفق"}`,
        code.trim() ? `الكود المرفق:\n\`\`\`python\n${code}\n\`\`\`` : "",
        tests.trim() ? `الاختبارات:\n\`\`\`python\n${tests}\n\`\`\`` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const chatRes = await fetch(`${base}/api/smart-chat`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ model, prompt: promptBody, options: { temperature: 0.2 } }),
      });
      const chatData = await chatRes.json();
      if (!chatRes.ok) throw new Error(chatData.error || `HTTP ${chatRes.status}`);

      const raw = chatData.response || "";
      state.codeText = extractCode(raw) || code;
      setReasoning(extractReason(raw));
      setStage(1, "done");

      if (tests.trim() && state.codeText.trim()) {
        setStage(2, "active");
        addChat("2. فحص الكود في Sandbox...", "step");
        const chkRes = await fetch(`${base}/sandbox/check`, {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ code: state.codeText, unit_tests: tests, prop_tests: "" }),
        });
        const chkData = await chkRes.json();
        if (!chkRes.ok) throw new Error(chkData.error || `HTTP ${chkRes.status}`);

        state.sandboxText =
          [chkData.summary || "", chkData.traceback || ""].filter(Boolean).join("\n\n") || "تم الفحص.";
        setStage(2, chkData.passed ? "done" : "fail");
        setStage(3, "done");
        setBadge(chkData.passed ? "Sandbox Passed" : "Sandbox Failed", chkData.passed ? "ok" : "err");
        setViewMode("sandbox");
      } else {
        state.sandboxText = raw || "تم توليد الكود.";
        setStage(3, "done");
        setBadge("Ready", "ok");
        setViewMode("code");
      }
    } catch (e) {
      setStage(2, "fail");
      setBadge("Error", "err");
      state.sandboxText = `خطأ: ${(e && e.message) || "تعذر التنفيذ"}`;
      addChat(`⚠️ ${(e && e.message) || "خطأ"}`, "step");
      setViewMode("sandbox");
    } finally {
      setBusy(false);
    }
  }

  function loadDemo() {
    if (els.promptInput) els.promptInput.value = DEMO.prompt;
    if (els.attachedCode) els.attachedCode.value = DEMO.code;
    if (els.attachedTests) els.attachedTests.value = DEMO.tests;
    if (els.attachPanel) els.attachPanel.open = true;
    state.codeText = DEMO.code;
    state.sandboxText = "تم تحميل مثال تجريبي جاهز. اضغط (إرسال وبناء).";
    setBadge("Demo Ready", null);
    setViewMode("sandbox");
  }

  function savePy() {
    const content =
      (els.codeSurface && !els.codeSurface.hidden ? els.codeSurface.value : state.codeText) || "";
    const blob = new Blob([content], { type: "text/x-python;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "solution.py";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function copyContent() {
    const isCode = state.viewMode === "code";
    const txt = isCode
      ? els.codeSurface
        ? els.codeSurface.value
        : state.codeText
      : els.sandboxSurface
      ? els.sandboxSurface.textContent
      : state.sandboxText;
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      addChat(isCode ? "📋 تم نسخ الكود." : "📋 تم نسخ مخرجات الفحص.", "step");
    } catch (_) {}
  }

  function bind() {
    if (els.expandBtn) els.expandBtn.addEventListener("click", toggleExpand);
    if (els.settingsBtn) els.settingsBtn.addEventListener("click", toggleSettings);
    if (els.pingBtn) els.pingBtn.addEventListener("click", pingServer);
    if (els.demoBtn) els.demoBtn.addEventListener("click", loadDemo);
    if (els.sendBtn) els.sendBtn.addEventListener("click", handleSend);
    if (els.viewSandboxBtn) els.viewSandboxBtn.addEventListener("click", () => setViewMode("sandbox"));
    if (els.viewCodeBtn) els.viewCodeBtn.addEventListener("click", () => setViewMode("code"));
    if (els.savePyBtn) els.savePyBtn.addEventListener("click", savePy);
    if (els.copyBtn) els.copyBtn.addEventListener("click", copyContent);

    if (els.promptInput) {
      els.promptInput.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          handleSend();
        }
      });
    }

    [els.apiUrlInput, els.accessKeyInput, els.modelInput].forEach((inp) => {
      if (inp) inp.addEventListener("change", savePrefs);
    });
  }

  loadPrefs();
  bind();
  renderPipeline();
  setViewMode("sandbox");
})();
