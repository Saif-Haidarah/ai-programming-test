(() => {
  "use strict";

  const DEMO = {
    prompt: "ابنِ دالة calculate_discount(price, discount_pct) تمنع الخصم الأقل من 0 أو الأكبر من 100 وتُرجع السعر النهائي.",
    code: `def calculate_discount(price: float, discount_pct: float) -> float:
    if price < 0:
        raise ValueError("Price cannot be negative")
    if not (0 <= discount_pct <= 100):
        raise ValueError("Discount percentage must be between 0 and 100")
    return round(price * (1 - discount_pct / 100.0), 2)
`,
    tests: `import pytest
from target import calculate_discount

def test_valid_discount():
    assert calculate_discount(200.0, 15.0) == 170.0
    assert calculate_discount(100.0, 0.0) == 100.0

def test_invalid_discount():
    with pytest.raises(ValueError):
        calculate_discount(100.0, 120.0)
`,
  };

  const els = {
    statusDot: document.getElementById("statusDot"),
    modelBadge: document.getElementById("modelBadge"),
    expandBtn: document.getElementById("expandBtn"),
    settingsToggleBtn: document.getElementById("settingsToggleBtn"),
    settingsPanel: document.getElementById("settingsPanel"),
    apiUrlInput: document.getElementById("apiUrlInput"),
    accessKeyInput: document.getElementById("accessKeyInput"),
    modelInput: document.getElementById("modelInput"),
    pingBtn: document.getElementById("pingBtn"),
    resetDemoBtn: document.getElementById("resetDemoBtn"),
    statusMsg: document.getElementById("statusMsg"),

    appShell: document.getElementById("appShell"),
    chatFeed: document.getElementById("chatFeed"),
    clearChatBtn: document.getElementById("clearChatBtn"),

    attachedCodeInput: document.getElementById("attachedCodeInput"),
    attachedTestsInput: document.getElementById("attachedTestsInput"),
    promptInput: document.getElementById("promptInput"),
    sendBtn: document.getElementById("sendBtn"),
    quickCheckBtn: document.getElementById("quickCheckBtn"),

    artifactBadge: document.getElementById("artifactBadge"),
    viewSandboxBtn: document.getElementById("viewSandboxBtn"),
    viewCodeBtn: document.getElementById("viewCodeBtn"),
    downloadPyBtn: document.getElementById("downloadPyBtn"),
    reasoningBox: document.getElementById("reasoningBox"),
    reasoningText: document.getElementById("reasoningText"),
    sandboxView: document.getElementById("sandboxView"),
    codeView: document.getElementById("codeView"),
    copyArtifactBtn: document.getElementById("copyArtifactBtn"),
    useCodeAsInputBtn: document.getElementById("useCodeAsInputBtn"),
  };

  const state = {
    viewMode: "sandbox", // "sandbox" | "code"
    expanded: false,
    sandboxText: els.sandboxView ? els.sandboxView.textContent : "",
    codeText: DEMO.code,
  };

  function safeStorageGet(key, fallback = "") {
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeStorageSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (_) {
      // تجاهل أخطاء التخزين في أوضاع التصفح المقيدة
    }
  }

  function cleanBaseUrl(raw) {
    return String(raw || "").trim().replace(/\/+$/, "");
  }

  function syncModelBadge() {
    const m = (els.modelInput?.value || "phi4-mini").trim() || "phi4-mini";
    if (els.modelBadge) els.modelBadge.textContent = m;
  }

  function savePreferences() {
    syncModelBadge();
    safeStorageSet("sbx_v2_url", cleanBaseUrl(els.apiUrlInput?.value));
    safeStorageSet("sbx_v2_key", (els.accessKeyInput?.value || "").trim());
    safeStorageSet("sbx_v2_model", (els.modelInput?.value || "phi4-mini").trim() || "phi4-mini");
  }

  function loadPreferences() {
    if (els.apiUrlInput) els.apiUrlInput.value = safeStorageGet("sbx_v2_url", "");
    if (els.accessKeyInput) els.accessKeyInput.value = safeStorageGet("sbx_v2_key", "");
    if (els.modelInput) els.modelInput.value = safeStorageGet("sbx_v2_model", "phi4-mini");
    syncModelBadge();
  }

  function appendBubble(text, type = "step") {
    if (!els.chatFeed) return;
    const item = document.createElement("div");
    item.className = `bubble bubble-${type}`;
    item.textContent = text;
    els.chatFeed.appendChild(item);
    els.chatFeed.scrollTop = els.chatFeed.scrollHeight;
  }

  function setStatus(msg, ok = null) {
    if (els.statusMsg) els.statusMsg.textContent = msg;
    if (els.statusDot) {
      els.statusDot.className = "dot";
      if (ok === true) els.statusDot.classList.add("online");
      if (ok === false) els.statusDot.classList.add("offline");
    }
  }

  function setBadge(label, mode = null) {
    if (!els.artifactBadge) return;
    els.artifactBadge.className = "badge";
    if (mode === "ok") els.artifactBadge.classList.add("ok");
    if (mode === "err") els.artifactBadge.classList.add("err");
    els.artifactBadge.textContent = label;
  }

  function renderViewMode(mode) {
    state.viewMode = mode === "code" ? "code" : "sandbox";
    const isCode = state.viewMode === "code";

    if (els.viewCodeBtn) els.viewCodeBtn.classList.toggle("active", isCode);
    if (els.viewSandboxBtn) els.viewSandboxBtn.classList.toggle("active", !isCode);

    if (els.codeView) {
      els.codeView.hidden = !isCode;
      if (isCode && !els.codeView.value && state.codeText) {
        els.codeView.value = state.codeText;
      }
    }

    if (els.sandboxView) {
      els.sandboxView.hidden = isCode;
      if (!isCode) {
        els.sandboxView.textContent = state.sandboxText;
      }
    }
  }

  function setExpanded(nextVal) {
    state.expanded = Boolean(nextVal);
    if (els.appShell) els.appShell.classList.toggle("expanded", state.expanded);
    if (els.expandBtn) {
      els.expandBtn.textContent = state.expanded ? "تصغير اللوحة" : "توسيع كامل";
    }
  }

  function toggleSettings() {
    if (!els.settingsPanel || !els.settingsToggleBtn) return;
    const open = els.settingsPanel.hidden;
    els.settingsPanel.hidden = !open;
    els.settingsToggleBtn.setAttribute("aria-expanded", String(open));
  }

  function setBusy(busy) {
    if (els.sendBtn) els.sendBtn.disabled = busy;
    if (els.quickCheckBtn) els.quickCheckBtn.disabled = busy;
    if (els.pingBtn) els.pingBtn.disabled = busy;
  }

  function getAuthHeaders() {
    const headers = { "Content-Type": "application/json" };
    const key = (els.accessKeyInput?.value || "").trim();
    if (key) headers["X-Access-Key"] = key;
    return headers;
  }

  async function pingServer() {
    savePreferences();
    const base = cleanBaseUrl(els.apiUrlInput?.value);
    if (!base) {
      setStatus("الحالة: أدخل رابط الخادم أولاً لاختبار الاتصال.", false);
      if (els.settingsPanel) els.settingsPanel.hidden = false;
      return false;
    }

    setBusy(true);
    setStatus("الحالة: جاري فحص الاتصال بالخادم...", null);
    try {
      const res = await fetch(`${base}/health`, {
        method: "GET",
        headers: { "X-Access-Key": (els.accessKeyInput?.value || "").trim() },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setStatus(`الحالة: متصل بنجاح (${data.model || "phi4-mini"})`, true);
      return true;
    } catch (err) {
      setStatus(`الحالة: تعذر الاتصال (${err.message || "خطأ شبكة"})`, false);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function runQuickCheck() {
    savePreferences();
    const code = els.attachedCodeInput?.value || els.codeView?.value || "";
    const tests = els.attachedTestsInput?.value || "";
    const base = cleanBaseUrl(els.apiUrlInput?.value);

    if (!code.trim() || !tests.trim()) {
      setBadge("ينقص كود أو اختبارات", "err");
      state.sandboxText = "يرجى إدخال الكود واختبارات الوحدات (test_target.py) لتشغيل الفحص.";
      renderViewMode("sandbox");
      return;
    }

    if (!base) {
      setBadge("بدون خادم متصل", "err");
      state.sandboxText = "لم يتم ضبط رابط خادم نشط. أضف رابط الخادم من الإعدادات لتنفيذ pytest في Sandbox.";
      renderViewMode("sandbox");
      return;
    }

    setBusy(true);
    setBadge("جاري الفحص...", null);
    appendBubble("تشغيل فحص Sandbox على الكود والاختبارات المرفقة...", "step");

    try {
      const res = await fetch(`${base}/sandbox/check`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ code, unit_tests: tests, prop_tests: "" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

      state.codeText = code;
      if (els.codeView) els.codeView.value = code;
      state.sandboxText = [
        data.summary ? `Summary: ${data.summary}` : "",
        data.traceback ? `Traceback:\n${data.traceback}` : "",
        data.coverage ? `Coverage:\n${data.coverage}` : "",
      ]
        .filter(Boolean)
        .join("\n\n") || "تم الفحص.";

      setBadge(data.passed ? "ناجح في Sandbox" : "فشل في Sandbox", data.passed ? "ok" : "err");
      appendBubble(data.passed ? "✅ نجحت جميع الاختبارات." : "❌ رصد فشل أثناء الفحص؛ راجع خلفية الفحص.", "step");
      renderViewMode("sandbox");
    } catch (err) {
      setBadge("خطأ في الفحص", "err");
      state.sandboxText = `تعذر تنفيذ الفحص: ${err.message || "خطأ غير معروف"}`;
      appendBubble(`⚠️ ${err.message}`, "step");
      renderViewMode("sandbox");
    } finally {
      setBusy(false);
    }
  }

  function extractPythonCode(rawText) {
    const text = String(rawText || "");
    const fenced = text.match(/```(?:python)?\s*([\s\S]*?)```/i);
    if (fenced && fenced[1]) return fenced[1].trim();
    return text.trim();
  }

  function extractReasoning(rawText) {
    const text = String(rawText || "");
    const match = text.match(/(?:الاستدلال|السبب|Reasoning)\s*[:：]\s*([^\n]+)/i);
    return match ? match[1].trim() : "";
  }

  async function handleBuildAndRepair() {
    savePreferences();
    const prompt = (els.promptInput?.value || "").trim();
    const attachedCode = els.attachedCodeInput?.value || "";
    const attachedTests = els.attachedTestsInput?.value || "";

    if (!prompt && !attachedCode.trim()) {
      setStatus("الحالة: اكتب طلباً أو أرفق كوداً قبل الإرسال.", false);
      return;
    }

    const base = cleanBaseUrl(els.apiUrlInput?.value);
    setBusy(true);
    setBadge("جاري البناء...", null);
    appendBubble(prompt || "فحص وإصلاح الكود المرفق", "user");

    try {
      if (!base) {
        const draft = attachedCode.trim()
          ? attachedCode
          : `# طلب المستخدم:\n# ${prompt}\n\ndef solve(x):\n    return x\n`;
        state.codeText = draft;
        if (els.codeView) els.codeView.value = draft;
        state.sandboxText =
          "الواجهة تعمل محلياً بدون رابط خادم متصل.\n" +
          "تم تجهيز المسودة في تبويب (الكود). أضف رابط الخادم من الإعدادات لتفعيل التوليد والفحص التلقائي عبر phi4-mini.";
        if (els.reasoningBox && els.reasoningText) {
          els.reasoningBox.hidden = false;
          els.reasoningText.textContent = "لم يتم الاتصال بخادم النموذج بعد؛ تم حفظ المسودة محلياً.";
        }
        setBadge("مسودة محلية", null);
        renderViewMode("code");
        return;
      }

      const model = (els.modelInput?.value || "phi4-mini").trim() || "phi4-mini";
      appendBubble(`1. إرسال الطلب إلى ${model} للاستدلال وتوليد الكود...`, "step");

      const composedPrompt = [
        "أنت مهندس برمجيات بايثون. اكتب سطراً واحداً يبدأ بـ (السبب:) يوضح الاستدلال والمنطق، ثم أعد الكود الكامل داخل ```python ... ```.",
        `الطلب: ${prompt || "افحص الكود المرفق وأصلح أي خلل فيه"}`,
        attachedCode.trim() ? `الكود المرفق:\n\`\`\`python\n${attachedCode}\n\`\`\`` : "",
        attachedTests.trim() ? `الاختبارات المرفقة:\n\`\`\`python\n${attachedTests}\n\`\`\`` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const chatRes = await fetch(`${base}/api/smart-chat`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          model,
          prompt: composedPrompt,
          options: { temperature: 0.2 },
        }),
      });
      const chatData = await chatRes.json();
      if (!chatRes.ok) throw new Error(chatData.error || `HTTP ${chatRes.status}`);

      const rawReply = chatData.response || "";
      const extracted = extractPythonCode(rawReply);
      const reason = extractReasoning(rawReply);

      state.codeText = extracted || attachedCode;
      if (els.codeView) els.codeView.value = state.codeText;

      if (reason && els.reasoningBox && els.reasoningText) {
        els.reasoningBox.hidden = false;
        els.reasoningText.textContent = reason;
      } else if (els.reasoningBox) {
        els.reasoningBox.hidden = true;
      }

      if (attachedTests.trim() && state.codeText.trim()) {
        appendBubble("2. تشغيل الفحص في Sandbox...", "step");
        const chkRes = await fetch(`${base}/sandbox/check`, {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            code: state.codeText,
            unit_tests: attachedTests,
            prop_tests: "",
          }),
        });
        const chkData = await chkRes.json();
        if (!chkRes.ok) throw new Error(chkData.error || `HTTP ${chkRes.status}`);

        state.sandboxText = [
          chkData.summary ? `Summary: ${chkData.summary}` : "",
          chkData.traceback ? `Traceback:\n${chkData.traceback}` : "",
        ]
          .filter(Boolean)
          .join("\n\n") || "تم الفحص.";

        setBadge(chkData.passed ? "ناجح في Sandbox" : "فشل في Sandbox", chkData.passed ? "ok" : "err");
        appendBubble(chkData.passed ? "✅ الفحص ناجح في Sandbox." : "❌ الفحص فشل؛ راجع خلفية الفحص.", "step");
        renderViewMode("sandbox");
      } else {
        state.sandboxText = rawReply || "تم توليد الكود بنجاح.";
        setBadge("الكود جاهز", "ok");
        appendBubble("✅ تم توليد الكود داخل الـ Artifact.", "step");
        renderViewMode("code");
      }
    } catch (err) {
      setBadge("خطأ أثناء التنفيذ", "err");
      state.sandboxText = `حدث خطأ: ${err.message || "تعذر إتمام الطلب"}`;
      appendBubble(`⚠️ ${err.message || "تعذر إتمام الطلب"}`, "step");
      renderViewMode("sandbox");
    } finally {
      setBusy(false);
    }
  }

  function loadDemo() {
    if (els.promptInput) els.promptInput.value = DEMO.prompt;
    if (els.attachedCodeInput) els.attachedCodeInput.value = DEMO.code;
    if (els.attachedTestsInput) els.attachedTestsInput.value = DEMO.tests;
    state.codeText = DEMO.code;
    if (els.codeView) els.codeView.value = DEMO.code;
    state.sandboxText = "تم تحميل مثال تجريبي جاهز. اضغط (فحص المرفق فقط) أو (إرسال وبناء).";
    setBadge("مثال جاهز", null);
    renderViewMode("sandbox");
  }

  function downloadCodeFile() {
    const content = (els.codeView && !els.codeView.hidden ? els.codeView.value : state.codeText) || "";
    const blob = new Blob([content], { type: "text/x-python;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "artifact_solution.py";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function copyCurrentArtifact() {
    const isCode = state.viewMode === "code";
    const text = isCode
      ? (els.codeView ? els.codeView.value : state.codeText)
      : (els.sandboxView ? els.sandboxView.textContent : state.sandboxText);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      appendBubble(isCode ? "📋 تم نسخ الكود." : "📋 تم نسخ مخرجات الفحص.", "step");
    } catch (_) {
      appendBubble("⚠️ تعذر النسخ التلقائي؛ يمكنك التحديد والنسخ يدوياً.", "step");
    }
  }

  function useCodeAsInput() {
    const currentCode = (els.codeView ? els.codeView.value : state.codeText) || "";
    if (!currentCode.trim()) return;
    if (els.attachedCodeInput) els.attachedCodeInput.value = currentCode;
    if (els.attachBox) els.attachBox.open = true;
    appendBubble("↩️ تم نقل الكود الحالي إلى خانة المرفقات (target.py).", "step");
  }

  function clearChat() {
    if (!els.chatFeed) return;
    els.chatFeed.innerHTML = "";
    appendBubble("تم مسح سجل المحادثة. اكتب طلبك الجديد للبدء.", "info");
  }

  function bindEvents() {
    if (els.expandBtn) els.expandBtn.addEventListener("click", () => setExpanded(!state.expanded));
    if (els.settingsToggleBtn) els.settingsToggleBtn.addEventListener("click", toggleSettings);
    if (els.pingBtn) els.pingBtn.addEventListener("click", pingServer);
    if (els.resetDemoBtn) els.resetDemoBtn.addEventListener("click", loadDemo);
    if (els.clearChatBtn) els.clearChatBtn.addEventListener("click", clearChat);

    if (els.sendBtn) els.sendBtn.addEventListener("click", handleBuildAndRepair);
    if (els.quickCheckBtn) els.quickCheckBtn.addEventListener("click", runQuickCheck);

    if (els.viewSandboxBtn) els.viewSandboxBtn.addEventListener("click", () => renderViewMode("sandbox"));
    if (els.viewCodeBtn) els.viewCodeBtn.addEventListener("click", () => renderViewMode("code"));
    if (els.downloadPyBtn) els.downloadPyBtn.addEventListener("click", downloadCodeFile);
    if (els.copyArtifactBtn) els.copyArtifactBtn.addEventListener("click", copyCurrentArtifact);
    if (els.useCodeAsInputBtn) els.useCodeAsInputBtn.addEventListener("click", useCodeAsInput);

    if (els.promptInput) {
      els.promptInput.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          handleBuildAndRepair();
        }
      });
    }

    [els.apiUrlInput, els.accessKeyInput, els.modelInput].forEach((input) => {
      if (input) input.addEventListener("change", savePreferences);
    });
  }

  loadPreferences();
  bindEvents();
  renderViewMode("sandbox");
})();
