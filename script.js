(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 });
  const safeNumber = value => Number.isFinite(value) ? value : NaN;

  // Small, non-blocking feedback message.
  let toastTimer;
  function toast(message) {
    const el = $("#toast");
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
  }

  // Theme preference.
  const savedTheme = localStorage.getItem("pastel-theme");
  if (savedTheme === "dark") document.body.classList.add("dark");
  $("#btn-theme").addEventListener("click", () => {
    const dark = document.body.classList.toggle("dark");
    localStorage.setItem("pastel-theme", dark ? "dark" : "light");
    $("#btn-theme").setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  });
  $("#btn-theme").setAttribute("aria-label", document.body.classList.contains("dark") ? "Switch to light mode" : "Switch to dark mode");

  // Tabs with keyboard-friendly tab semantics.
  const tabButtons = $$(".tab-btn");
  function activateTab(name) {
    tabButtons.forEach(button => {
      const active = button.dataset.tab === name;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    });
    $$(".tab-content").forEach(panel => {
      const active = panel.id === `tab-${name}`;
      panel.hidden = !active;
      panel.classList.toggle("active", active);
    });
  }
  tabButtons.forEach((button, index) => {
    button.addEventListener("click", () => activateTab(button.dataset.tab));
    button.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      const next = (index + (event.key === "ArrowRight" ? 1 : -1) + tabButtons.length) % tabButtons.length;
      tabButtons[next].focus();
      activateTab(tabButtons[next].dataset.tab);
    });
  });

  // Calculator: parser instead of eval(), with operator precedence and input validation.
  const display = $("#display");
  const previousDisplay = $("#prev-operation");
  let expression = "0";
  let justCalculated = false;
  let hasError = false;
  const pretty = value => value.replace(/\*/g, "×").replace(/\//g, "÷").replace(/-/g, "−");
  function renderCalc() {
    display.textContent = pretty(expression);
    display.title = expression;
  }
  function clearCalc() {
    expression = "0"; previousDisplay.textContent = ""; justCalculated = false; hasError = false; renderCalc();
  }
  function appendDigit(digit) {
    if (hasError || justCalculated) { expression = "0"; previousDisplay.textContent = ""; hasError = false; justCalculated = false; }
    if (digit === ".") {
      const current = expression.split(/[+\-*/]/).pop();
      if (current.includes(".")) return;
      expression += current === "" ? "0." : ".";
    } else if (expression === "0") expression = digit;
    else if (expression === "-0") expression = "-" + digit;
    else expression += digit;
    renderCalc();
  }
  function appendOperator(operator) {
    if (hasError) return;
    justCalculated = false;
    if (/[+\-*/]$/.test(expression)) expression = expression.slice(0, -1) + operator;
    else expression += operator;
    renderCalc();
  }
  function deleteLast() {
    if (hasError || justCalculated) return clearCalc();
    expression = expression.length > 1 ? expression.slice(0, -1) : "0";
    if (expression === "-") expression = "0";
    renderCalc();
  }
  function toggleSign() {
    if (hasError) return clearCalc();
    const match = expression.match(/(\d*\.?\d+)$/);
    if (!match) { if (expression === "0") return; return; }
    const start = match.index;
    const before = expression.slice(0, start);
    const value = match[0];
    if (before.endsWith("-") && (before.length === 1 || /[+\-*/]/.test(before.at(-2)))) expression = before.slice(0, -1) + value;
    else expression = before + "-" + value;
    renderCalc();
  }
  function percentage() {
    if (hasError) return clearCalc();
    const match = expression.match(/(\d*\.?\d+)$/);
    if (!match) return;
    expression = expression.slice(0, match.index) + String(Number(match[0]) / 100);
    renderCalc();
  }

  function tokenize(input) {
    const tokens = input.match(/(?:\d+\.?\d*|\.\d+)|[+\-*/()]|./g) || [];
    if (tokens.join("") !== input.replace(/\s/g, "")) throw new Error("Invalid expression");
    return tokens;
  }
  function evaluate(input) {
    const tokens = tokenize(input);
    let pos = 0;
    function primary() {
      const token = tokens[pos++];
      if (token === "+" || token === "-") {
        const value = primary();
        return token === "-" ? -value : value;
      }
      if (token === "(") {
        const value = addSub();
        if (tokens[pos++] !== ")") throw new Error("Missing bracket");
        return value;
      }
      if (!token || !/^(?:\d+\.?\d*|\.\d+)$/.test(token)) throw new Error("Check your expression");
      return Number(token);
    }
    function mulDiv() {
      let value = primary();
      while (tokens[pos] === "*" || tokens[pos] === "/") {
        const op = tokens[pos++];
        const right = primary();
        if (op === "/" && right === 0) throw new Error("You can't divide by zero");
        value = op === "*" ? value * right : value / right;
      }
      return value;
    }
    function addSub() {
      let value = mulDiv();
      while (tokens[pos] === "+" || tokens[pos] === "-") {
        const op = tokens[pos++];
        const right = mulDiv();
        value = op === "+" ? value + right : value - right;
      }
      return value;
    }
    const result = addSub();
    if (pos !== tokens.length || !Number.isFinite(result)) throw new Error("Check your expression");
    return Number.parseFloat(result.toPrecision(12));
  }
  const historyKey = "pastel-history";
  let history = [];
  try { history = JSON.parse(localStorage.getItem(historyKey) || "[]"); } catch { history = []; }
  function renderHistory() {
    const list = $("#history-list");
    list.replaceChildren();
    if (!history.length) {
      const li = document.createElement("li"); li.className = "empty-msg"; li.textContent = "Your calculations will show up here."; list.append(li); return;
    }
    history.slice(0, 12).forEach(item => {
      const li = document.createElement("li"); li.className = "history-item";
      const exp = document.createElement("span"); exp.className = "history-expression"; exp.textContent = `${pretty(item.expression)} =`;
      const result = document.createElement("span"); result.className = "history-result"; result.textContent = item.result;
      li.append(exp, result); list.append(li);
    });
  }
  function calculate() {
    if (hasError) return;
    try {
      const original = expression;
      const result = evaluate(expression);
      const formatted = numberFormat.format(result);
      previousDisplay.textContent = `${pretty(original)} =`;
      expression = String(result);
      display.textContent = formatted;
      justCalculated = true;
      history.unshift({ expression: original, result: formatted });
      history = history.slice(0, 12);
      localStorage.setItem(historyKey, JSON.stringify(history));
      renderHistory();
    } catch (error) {
      display.textContent = error.message || "Invalid";
      hasError = true;
    }
  }
  $(".keypad").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.number !== undefined) appendDigit(button.dataset.number);
    else if (button.dataset.operator) appendOperator(button.dataset.operator);
    else if (button.dataset.action === "clear") clearCalc();
    else if (button.dataset.action === "delete") deleteLast();
    else if (button.dataset.action === "sign") toggleSign();
    else if (button.dataset.action === "percent") percentage();
    else if (button.dataset.action === "equals") calculate();
  });
  document.addEventListener("keydown", event => {
    if (event.target.matches("input, select, textarea") || !$("#tab-calc").classList.contains("active")) return;
    if (/^\d$/.test(event.key) || event.key === ".") { appendDigit(event.key); event.preventDefault(); }
    else if (["+", "-", "*", "/"].includes(event.key)) { appendOperator(event.key); event.preventDefault(); }
    else if (event.key === "Enter" || event.key === "=") { calculate(); event.preventDefault(); }
    else if (event.key === "Backspace") { deleteLast(); event.preventDefault(); }
    else if (event.key === "Escape") clearCalc();
  });
  $("#btn-history").addEventListener("click", () => {
    const panel = $("#history-panel");
    panel.hidden = !panel.hidden;
    $("#btn-history").setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) renderHistory();
  });
  $("#clear-history").addEventListener("click", () => {
    history = []; localStorage.removeItem(historyKey); renderHistory(); toast("History cleared.");
  });
  renderCalc(); renderHistory();

  // Unit converter.
  const unitSets = {
    length: { units: { cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 }, labels: { cm:"Centimeters (cm)",m:"Meters (m)",km:"Kilometers (km)",in:"Inches (in)",ft:"Feet (ft)",yd:"Yards (yd)",mi:"Miles (mi)" } },
    weight: { units: { g: 1, kg: 1000, mg: .001, oz: 28.349523125, lb: 453.59237 }, labels: { g:"Grams (g)",kg:"Kilograms (kg)",mg:"Milligrams (mg)",oz:"Ounces (oz)",lb:"Pounds (lb)" } },
    volume: { units: { ml: 1, l: 1000, tsp: 4.92892159375, tbsp: 14.78676478125, cup: 236.5882365, gal: 3785.411784 }, labels: { ml:"Milliliters (ml)",l:"Liters (l)",tsp:"US teaspoons",tbsp:"US tablespoons",cup:"US cups",gal:"US gallons" } },
    temp: { units: ["C","F","K"], labels: { C:"Celsius (°C)",F:"Fahrenheit (°F)",K:"Kelvin (K)" } }
  };
  const unitCategory = $("#unit-category"), unitFrom = $("#unit-from"), unitTo = $("#unit-to");
  function fillUnitOptions() {
    const set = unitSets[unitCategory.value];
    const keys = Array.isArray(set.units) ? set.units : Object.keys(set.units);
    [unitFrom, unitTo].forEach(select => {
      const old = select.value;
      select.replaceChildren(...keys.map(key => { const option = document.createElement("option"); option.value = key; option.textContent = set.labels[key]; return option; }));
      if (keys.includes(old)) select.value = old;
    });
    if (unitCategory.value === "length") { unitFrom.value = "cm"; unitTo.value = "in"; }
    if (unitCategory.value === "weight") { unitFrom.value = "kg"; unitTo.value = "lb"; }
    if (unitCategory.value === "volume") { unitFrom.value = "ml"; unitTo.value = "cup"; }
    if (unitCategory.value === "temp") { unitFrom.value = "C"; unitTo.value = "F"; }
    convertUnits();
  }
  function convertTemperature(value, from, to) {
    let celsius = from === "C" ? value : from === "F" ? (value - 32) * 5/9 : value - 273.15;
    return to === "C" ? celsius : to === "F" ? celsius * 9/5 + 32 : celsius + 273.15;
  }
  function convertUnits() {
    const value = Number($("#unit-input").value);
    if ($("#unit-input").value.trim() === "" || !Number.isFinite(value)) { $("#unit-output").value = ""; return; }
    const set = unitSets[unitCategory.value];
    const result = unitCategory.value === "temp"
      ? convertTemperature(value, unitFrom.value, unitTo.value)
      : value * set.units[unitFrom.value] / set.units[unitTo.value];
    $("#unit-output").value = numberFormat.format(result);
  }
  unitCategory.addEventListener("change", fillUnitOptions);
  $("#unit-input").addEventListener("input", convertUnits);
  unitFrom.addEventListener("change", convertUnits); unitTo.addEventListener("change", convertUnits);
  $("#swap-units").addEventListener("click", () => { const old = unitFrom.value; unitFrom.value = unitTo.value; unitTo.value = old; convertUnits(); });
  fillUnitOptions();

  // Currency rates: one public endpoint, with cached rates and clear stale-rate messaging.
  const currencies = ["USD","EUR","COP","MXN","ARS","CLP","PEN","JPY"];
  const currencyNames = { USD:"US dollar",EUR:"Euro",COP:"Colombian peso",MXN:"Mexican peso",ARS:"Argentine peso",CLP:"Chilean peso",PEN:"Peruvian sol",JPY:"Japanese yen" };
  const currFrom = $("#curr-from"), currTo = $("#curr-to");
  function fillCurrencies() {
    [currFrom, currTo].forEach(select => {
      select.replaceChildren(...currencies.map(code => {
        const option = document.createElement("option"); option.value = code; option.textContent = `${code} · ${currencyNames[code]}`; return option;
      }));
    });
    currFrom.value = "USD"; currTo.value = "COP";
  }
  let rates = null, rateDate = null, rateSource = "live";
  const cacheKey = "pastel-currency-rates";
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
    if (cached && cached.rates && cached.time && Date.now() - cached.time < 24 * 60 * 60 * 1000) {
      rates = cached.rates; rateDate = cached.date; rateSource = "cached";
    }
  } catch { /* ignore invalid cache */ }
  function convertCurrency() {
    const amount = Number($("#curr-input").value);
    if (!rates || $("#curr-input").value.trim() === "" || !Number.isFinite(amount)) { $("#curr-output").textContent = "—"; return; }
    const from = currFrom.value, to = currTo.value;
    if (!rates[from] || !rates[to]) { $("#curr-output").textContent = "Rate unavailable"; return; }
    const result = amount / rates[from] * rates[to];
    const digits = ["COP","JPY","CLP","ARS"].includes(to) ? 0 : 2;
    $("#curr-output").textContent = new Intl.NumberFormat(undefined, { style:"currency", currency:to, maximumFractionDigits:digits }).format(result);
  }
  function updateRateInfo(message) {
    $("#rate-info").textContent = message;
  }
  async function loadRates(force = false) {
    if (!force && rates) { convertCurrency(); updateRateInfo(`Using ${rateSource === "cached" ? "saved" : "latest available"} rates · ${rateDate || "date unavailable"}.`); return; }
    updateRateInfo("Getting the latest available rates…");
    $("#refresh-rates").disabled = true;
    try {
      const response = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store" });
      if (!response.ok) throw new Error("Rate service unavailable");
      const data = await response.json();
      if (data.result !== "success" || !data.rates) throw new Error("Rate data unavailable");
      rates = data.rates; rateDate = data.time_last_update_utc || new Date().toLocaleDateString(); rateSource = "live";
      localStorage.setItem(cacheKey, JSON.stringify({ rates, date: rateDate, time: Date.now() }));
      convertCurrency();
      updateRateInfo(`Reference rates · updated ${rateDate}. Rates are indicative and may differ from your bank.`);
    } catch {
      if (rates) { rateSource = "cached"; convertCurrency(); updateRateInfo(`Offline: showing saved rates from ${rateDate || "an earlier update"}.`); }
      else { $("#curr-output").textContent = "Unavailable"; updateRateInfo("Could not load rates. Check your connection and try again."); }
    } finally { $("#refresh-rates").disabled = false; }
  }
  fillCurrencies();
  [currFrom, currTo, $("#curr-input")].forEach(el => el.addEventListener("input", convertCurrency));
  [currFrom, currTo].forEach(el => el.addEventListener("change", convertCurrency));
  $("#swap-currency").addEventListener("click", () => { const old = currFrom.value; currFrom.value = currTo.value; currTo.value = old; convertCurrency(); });
  $("#refresh-rates").addEventListener("click", () => loadRates(true));
  loadRates();

  // Canvas scratchpad: high-DPI drawing, pointer events, eraser, undo and PNG export.
  const canvas = $("#whiteboard"), ctx = canvas.getContext("2d");
  const paper = $(".canvas-paper");
  const emptyState = $("#canvas-empty");
  let penColor = "#55463f", erasing = false, drawing = false, currentStroke = null;
  let strokes = [], redoStack = [];
  const undoButton = $("#undo-drawing");
  function resizeCanvas() {
    const rect = paper.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const old = document.createElement("canvas");
    old.width = canvas.width; old.height = canvas.height;
    if (old.width && old.height) old.getContext("2d").drawImage(canvas, 0, 0);
    const ratio = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (old.width && old.height) ctx.drawImage(old, 0, 0, old.width, old.height, 0, 0, rect.width, rect.height);
    redrawCanvas();
  }
  function drawStroke(stroke) {
    if (!stroke || !stroke.points.length) return;
    ctx.save();
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.strokeStyle = stroke.erase ? "#fffefa" : stroke.color;
    ctx.lineWidth = stroke.erase ? 19 : 2.7;
    ctx.beginPath();
    const first = stroke.points[0]; ctx.moveTo(first.x, first.y);
    if (stroke.points.length === 1) { ctx.lineTo(first.x + .01, first.y + .01); }
    else stroke.points.slice(1).forEach(point => ctx.lineTo(point.x, point.y));
    ctx.stroke(); ctx.restore();
  }
  function redrawCanvas() {
    const rect = paper.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    strokes.forEach(drawStroke);
    if (currentStroke) drawStroke(currentStroke);
    emptyState.classList.toggle("is-hidden", strokes.length > 0 || Boolean(currentStroke));
    undoButton.disabled = strokes.length === 0;
  }
  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    drawing = true; canvas.setPointerCapture(event.pointerId);
    currentStroke = { color: penColor, erase: erasing, points: [pointFromEvent(event)] };
    redoStack = []; redrawCanvas();
  });
  canvas.addEventListener("pointermove", event => {
    if (!drawing || !currentStroke) return;
    currentStroke.points.push(pointFromEvent(event)); redrawCanvas();
  });
  function finishStroke() {
    if (!drawing) return;
    drawing = false;
    if (currentStroke) strokes.push(currentStroke);
    currentStroke = null; redrawCanvas();
  }
  canvas.addEventListener("pointerup", finishStroke);
  canvas.addEventListener("pointercancel", finishStroke);
  canvas.addEventListener("lostpointercapture", finishStroke);
  $$(".color-dot").forEach(button => button.addEventListener("click", () => {
    penColor = button.dataset.color; erasing = false;
    $$(".color-dot").forEach(dot => { dot.classList.toggle("active", dot === button); dot.setAttribute("aria-pressed", String(dot === button)); });
    $("#eraser-tool").setAttribute("aria-pressed", "false"); canvas.classList.remove("eraser-active");
  }));
  $("#eraser-tool").addEventListener("click", () => {
    erasing = !erasing; $("#eraser-tool").setAttribute("aria-pressed", String(erasing)); canvas.classList.toggle("eraser-active", erasing);
    $$(".color-dot").forEach(dot => { dot.classList.remove("active"); dot.setAttribute("aria-pressed", "false"); });
  });
  $("#undo-drawing").addEventListener("click", () => {
    if (!strokes.length) return;
    redoStack.push(strokes.pop()); redrawCanvas();
  });
  $("#clear-canvas").addEventListener("click", () => {
    if (!strokes.length) return;
    strokes = []; redoStack = []; redrawCanvas(); toast("Scratchpad cleared.");
  });
  $("#save-canvas").addEventListener("click", () => {
    const exportCanvas = document.createElement("canvas");
    const rect = paper.getBoundingClientRect();
    const scale = 2;
    exportCanvas.width = Math.round(rect.width * scale); exportCanvas.height = Math.round(rect.height * scale);
    const exportCtx = exportCanvas.getContext("2d");
    exportCtx.scale(scale, scale); exportCtx.fillStyle = "#fffefa"; exportCtx.fillRect(0, 0, rect.width, rect.height);
    strokes.forEach(stroke => {
      exportCtx.save(); exportCtx.lineCap = "round"; exportCtx.lineJoin = "round";
      exportCtx.strokeStyle = stroke.erase ? "#fffefa" : stroke.color; exportCtx.lineWidth = stroke.erase ? 19 : 2.7;
      exportCtx.beginPath(); exportCtx.moveTo(stroke.points[0].x, stroke.points[0].y);
      if (stroke.points.length === 1) exportCtx.lineTo(stroke.points[0].x + .01, stroke.points[0].y + .01);
      else stroke.points.slice(1).forEach(point => exportCtx.lineTo(point.x, point.y));
      exportCtx.stroke(); exportCtx.restore();
    });
    const link = document.createElement("a"); link.download = "pastel-scratchpad.png"; link.href = exportCanvas.toDataURL("image/png"); link.click();
    toast("Your scratchpad was saved as a PNG.");
  });
  if ("ResizeObserver" in window) new ResizeObserver(resizeCanvas).observe(paper);
  else window.addEventListener("resize", resizeCanvas);
  requestAnimationFrame(resizeCanvas);
})();
