const STORAGE_KEYS = {
  apiUrl: "sbx_api_url",
  accessKey: "sbx_access_key",
  model: "sbx_model",
  code: "sbx_code",
  unitTests: "sbx_unit_tests",
  propTests: "sbx_prop_tests",
};

const SAMPLE_DATA = {
  code: `def shipping_fee(weight_kg: float, is_fragile: bool = False) -> float:
    w = max(0.0, float(weight_kg))
    fee = 10.0 + (2.0 * w)
    if is_fragile:
        fee += 5.0
    elif w == 0.0:
        # خطأ منطقي مقصود لاختبار الاكتشاف والإصلاح
        fee -= 5.0
    return fee
`,
  unitTests: `from target import shipping_fee

def test_basic_cases():
    assert shipping_fee(3.0, False) == 16.0
    assert shipping_fee(2.0, True) == 19.0
    assert shipping_fee(-5.0, False) == 10.0
`,
  propTests: `from hypothesis import given, strategies as st
from target import shipping_fee

@given(
    st.floats(min_value=-100, max_value=500, allow_nan=False, allow_infinity=False),
    st.booleans(),
)
def test_minimum_fee_invariant(weight_kg, is_fragile):
    assert shipping_fee(weight_kg, is_fragile) >= 10.0
`,
};

const els = {
  connDot: document.getElementById("connDot"),
  toggleSettingsBtn: document.getElementById("toggleSettingsBtn"),
  settingsDrawer: document.getElementById("settingsDrawer"),
  apiUrlInput: document.getElementById("apiUrlInput"),
  fetchConfigBtn: document.getElementById("fetchConfigBtn"),
  accessKeyInput: document.getElementById("accessKeyInput"),
  modelInput: document.getElementById("modelInput"),
  testHealthBtn: document.getElementById("testHealthBtn"),
  connStatusText: document.getElementById("connStatusText"),

  tabBtns: document.querySelectorAll(".tab-btn"),
  panels: document.querySelectorAll(".panel"),

  codeEditor: document.getElementById("codeEditor"),
  unitTestsEditor: document.getElementById("unitTestsEditor"),
  propTestsEditor: document.getElementById("propTestsEditor"),
  uploadCodeFile: document.getElementById("uploadCodeFile"),
  loadSampleBtn: document.getElementById("loadSampleBtn"),
  copyCodeBtn: document.getElementById("copyCodeBtn"),

  verdictBadge: document.getElementById("verdictBadge"),
  summaryOutput: document.getElementById("summaryOutput"),
  counterexampleCard: document.getElementById("counterexampleCard"),
  counterexampleOutput: document.getElementById("counterexampleOutput"),
  tracebackOutput: document.getElementById("tracebackOutput"),
  coverageCard: document.getElementById("coverageCard"),
  coverageOutput: document.getElementById("coverageOutput"),
  proposedCard: document.getElementById("proposedCard"),
  proposedCodeOutput: document.getElementById("proposedCodeOutput"),
  applyFixBtn: document.getElementById("applyFixBtn"),

  runCheckBtn: document.getElementById("runCheckBtn"),
  runFixBtn: document.getElementById("runFixBtn"),
  runAutoLoopBtn: document.getElementById("runAutoLoopBtn"),
};

let lastDiagnostic = null;

function cleanBaseUrl(url) {
  return (url || "").trim().replace(/\/+$/, "");
}

function saveState() {
  localStorage.setItem(STORAGE_KEYS.apiUrl, cleanBaseUrl(els.apiUrlInput.value));
  localStorage.setItem(STORAGE_KEYS.accessKey, els.accessKeyInput.value.trim());
  localStorage.setItem(STORAGE_KEYS.model, els.modelInput.value.trim() || "phi4-mini");
  localStorage.setItem(STORAGE_KEYS.code, els.codeEditor.value);
  localStorage.setItem(STORAGE_KEYS.unitTests, els.unitTestsEditor.value);
  localStorage.setItem(STORAGE_KEYS.propTests, els.propTestsEditor.value);
}

function restoreState() {
  els.apiUrlInput.value = localStorage.getItem(STORAGE_KEYS.apiUrl) || "";
  els.accessKeyInput.value = localStorage.getItem(STORAGE_KEYS.accessKey) || "";
  els.modelInput.value = localStorage.getItem(STORAGE_KEYS.model) || "phi4-mini";
  els.codeEditor.value = localStorage.getItem(STORAGE_KEYS.code) || SAMPLE_DATA.code;
  els.unitTestsEditor.value = localStorage.getItem(STORAGE_KEYS.unitTests) || SAMPLE_DATA.unitTests;
  els.propTestsEditor.value = localStorage.getItem(STORAGE_KEYS.propTests) || SAMPLE_DATA.propTests;
}

function switchTab(targetId) {
  els.tabBtns.forEach((btn) => {
    const isTarget = btn.dataset.tab === targetId;
    btn.classList.toggle("active", isTarget);
    btn.setAttribute("aria-selected", String(isTarget));
  });
  els.panels.forEach((panel) => {
    panel.classList.toggle("active-pane", panel.id === targetId);
  });
}

function setBusy(busy) {
  els.runCheckBtn.disabled = busy;
  els.runFixBtn.disabled = busy;
  els.runAutoLoopBtn.disabled = busy;
}

async function fetchTunnelFromConfig(silent = false) {
  try {
    const res = await fetch(`config.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("ملف config.json غير متاح");
    const data = await res.json();
    if (data.apiUrl) {
      els.apiUrlInput.value = cleanBaseUrl(data.apiUrl);
      saveState();
      if (!silent) {
        els.connStatusText.textContent = `تم جلب الرابط من config.json: ${els.apiUrlInput.value}`;
      }
      return true;
    }
  } catch (err) {
    if (!silent) {
      els.connStatusText.textContent = "تعذر جلب config.json تلقائياً. أدخل الرابط يدوياً.";
    }
  }
  return false;
}

async function checkServerHealth() {
  const baseUrl = cleanBaseUrl(els.apiUrlInput.value);
  if (!baseUrl) {
    els.connDot.className = "status-dot offline";
    els.connStatusText.textContent = "يرجى إدخال رابط النفق (Tunnel URL).";
    els.settingsDrawer.hidden = false;
    return false;
  }
  try {
    const res = await fetch(`${baseUrl}/health`, {
      headers: { "X-Access-Key": els.accessKeyInput.value.trim() },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    els.connDot.className = "status-dot online";
    els.connStatusText.textContent = `متصل بنجاح بالخادم (النموذج الافتراضي: ${data.model || "جاهز"})`;
    return true;
  } catch (err) {
    els.connDot.className = "status-dot offline";
    els.connStatusText.textContent = `فشل الاتصال بالخادم: ${err.message}`;
    els.settingsDrawer.hidden = false;
    return false;
  }
}

function renderDiagnostic(diag) {
  lastDiagnostic = diag;
  els.verdictBadge.textContent = diag.passed ? "نجح الفحص بالكامل" : "يوجد فشل يتطلب إصلاح";
  els.verdictBadge.className = `verdict-pill ${diag.passed ? "pass" : "fail"}`;

  els.summaryOutput.textContent = diag.summary || (diag.passed ? "All tests passed." : "Failed.");
  els.tracebackOutput.textContent = diag.traceback || "لا توجد أخطاء.";

  if (diag.counterexample) {
    els.counterexampleCard.hidden = false;
    els.counterexampleOutput.textContent = diag.counterexample;
  } else {
    els.counterexampleCard.hidden = true;
  }

  if (diag.coverage) {
    els.coverageCard.hidden = false;
    els.coverageOutput.textContent = diag.coverage;
  } else {
    els.coverageCard.hidden = true;
  }
}

async function runSandboxCheck() {
  saveState();
  const baseUrl = cleanBaseUrl(els.apiUrlInput.value);
  if (!baseUrl) {
    els.settingsDrawer.hidden = false;
    els.connStatusText.textContent = "أدخل رابط الخادم ومفتاح الوصول أولاً.";
    return null;
  }

  setBusy(true);
  switchTab("resultPane");
  els.verdictBadge.textContent = "جاري الفحص في Sandbox...";
  els.verdictBadge.className = "verdict-pill";

  try {
    const res = await fetch(`${baseUrl}/sandbox/check`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Access-Key": els.accessKeyInput.value.trim(),
      },
      body: JSON.stringify({
        code: els.codeEditor.value,
        unit_tests: els.unitTestsEditor.value,
        prop_tests: els.propTestsEditor.value,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `خطأ ${res.status}`);
    renderDiagnostic(data);
    return data;
  } catch (err) {
    els.verdictBadge.textContent = "خطأ في الطلب";
    els.verdictBadge.className = "verdict-pill fail";
    els.summaryOutput.textContent = err.message;
    return null;
  } finally {
    setBusy(false);
  }
}

async function requestModelFix(diagToUse = null) {
  saveState();
  const baseUrl = cleanBaseUrl(els.apiUrlInput.value);
  if (!baseUrl) {
    els.settingsDrawer.hidden = false;
    return null;
  }

  setBusy(true);
  switchTab("resultPane");
  els.verdictBadge.textContent = `جاري الإصلاح عبر ${els.modelInput.value.trim()}...`;
  els.verdictBadge.className = "verdict-pill";

  try {
    const res = await fetch(`${baseUrl}/sandbox/fix`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Access-Key": els.accessKeyInput.value.trim(),
      },
      body: JSON.stringify({
        code: els.codeEditor.value,
        unit_tests: els.unitTestsEditor.value,
        prop_tests: els.propTestsEditor.value,
        diagnostic: diagToUse || lastDiagnostic,
        model: els.modelInput.value.trim() || "phi4-mini",
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `خطأ ${res.status}`);

    if (data.fixed_code) {
      els.proposedCard.hidden = false;
      els.proposedCodeOutput.value = data.fixed_code;
      els.verdictBadge.textContent = "تم توليد الإصلاح المقترح";
    }
    return data.fixed_code || null;
  } catch (err) {
    els.verdictBadge.textContent = "فشل الإصلاح";
    els.verdictBadge.className = "verdict-pill fail";
    els.summaryOutput.textContent = err.message;
    return null;
  } finally {
    setBusy(false);
  }
}

async function runCheckAndAutoFix() {
  const diag1 = await runSandboxCheck();
  if (!diag1 || diag1.passed) return;

  const fixed = await requestModelFix(diag1);
  if (fixed) {
    els.codeEditor.value = fixed;
    saveState();
    await runSandboxCheck();
  }
}

// الأحداث
els.toggleSettingsBtn.addEventListener("click", () => {
  const willOpen = els.settingsDrawer.hidden;
  els.settingsDrawer.hidden = !willOpen;
  els.toggleSettingsBtn.setAttribute("aria-expanded", String(willOpen));
});

els.fetchConfigBtn.addEventListener("click", async () => {
  const ok = await fetchTunnelFromConfig(false);
  if (ok) await checkServerHealth();
});

els.testHealthBtn.addEventListener("click", () => {
  saveState();
  checkServerHealth();
});

els.tabBtns.forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

els.uploadCodeFile.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    els.codeEditor.value = String(reader.result || "");
    saveState();
  };
  reader.readAsText(file, "utf-8");
});

els.loadSampleBtn.addEventListener("click", () => {
  els.codeEditor.value = SAMPLE_DATA.code;
  els.unitTestsEditor.value = SAMPLE_DATA.unitTests;
  els.propTestsEditor.value = SAMPLE_DATA.propTests;
  els.proposedCard.hidden = true;
  saveState();
});

els.copyCodeBtn.addEventListener("click", async () => {
  await navigator.clipboard.writeText(els.codeEditor.value);
  els.copyCodeBtn.textContent = "تم النسخ";
  setTimeout(() => (els.copyCodeBtn.textContent = "نسخ"), 1500);
});

els.applyFixBtn.addEventListener("click", async () => {
  if (!els.proposedCodeOutput.value.trim()) return;
  els.codeEditor.value = els.proposedCodeOutput.value;
  saveState();
  await runSandboxCheck();
});

[els.apiUrlInput, els.accessKeyInput, els.modelInput, els.codeEditor, els.unitTestsEditor, els.propTestsEditor].forEach(
  (el) => el.addEventListener("input", saveState)
);

els.runCheckBtn.addEventListener("click", runSandboxCheck);
els.runFixBtn.addEventListener("click", () => requestModelFix());
els.runAutoLoopBtn.addEventListener("click", runCheckAndAutoFix);

// التهيئة عند الفتح
(async function init() {
  restoreState();
  if (!els.apiUrlInput.value) {
    await fetchTunnelFromConfig(true);
  }
  if (els.apiUrlInput.value) {
    await checkServerHealth();
  } else {
    els.settingsDrawer.hidden = false;
  }
})();
