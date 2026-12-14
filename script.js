(() => {
  "use strict";



  /* ---------- 1. UTILIDADES ---------- */

  const $  = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 });
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");



  // animación suave 

  function animate(el, frames, duration = 200) {
    if (reduceMotion.matches || !el.animate) return;
    el.animate(frames, { duration, easing: "cubic-bezier(.2,.75,.25,1)" });
  }



  // Mensaje flotante temporal (usa el <div id="toast">).

  let toastTimer;
  function toast(message) {
    const el = $("#toast");
    if (!el) return; // si borraste el aviso del HTML, no pasa nada
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
  }

  // Guardar en localStorage
  const store = {
    get(key, fallback) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignorar */ } },
    remove(key)     { try { localStorage.removeItem(key); } catch { /* ignorar */ } }
  };



  /* ---------- 2. TEMA CLARO / OSCURO ---------- */

  const themeButton = $("#btn-theme");
  function applyTheme(dark) {
    document.body.classList.toggle("dark", dark);
    themeButton.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  }
  applyTheme(store.get("pastel-theme", "light") === "dark");
  themeButton.addEventListener("click", () => {
    const dark = !document.body.classList.contains("dark");
    applyTheme(dark);
    store.set("pastel-theme", dark ? "dark" : "light");
  });



  /* ---------- 3. PESTAÑAS ---------- */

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
    // Flechas ← → para moverse entre pestañas.
    button.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      const next = (index + step + tabButtons.length) % tabButtons.length;
      tabButtons[next].focus();
      activateTab(tabButtons[next].dataset.tab);
    });
  });



  /* ---------- 4. CALCULADORA ---------- */

  const display = $("#display");
  const previousDisplay = $("#prev-operation");
  let expression = "0";        // texto interno, ej. "12+3*4"
  let justCalculated = false;  // true justo después de pulsar "="
  let hasError = false;

  const OPERATOR_SPLIT = /[+\-*/]/;
  const ENDS_WITH_OPERATOR = /[+\-*/]$/;
  const LAST_NUMBER = /(\d*\.?\d+)$/;

  // Muestra * / - como × ÷ − en pantalla.
  const pretty = value => value.replace(/\*/g, "×").replace(/\//g, "÷").replace(/-/g, "−");
  // Convierte un número a texto sin notación científica (1e-7 → 0.0000001).
  const plain = n => /e/i.test(String(n))
    ? n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 })
    : String(n);

  function renderCalc(bump = true) {
    display.textContent = pretty(expression);
    display.title = expression;
    if (bump) animate(display, [{ opacity: .55, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], 180);
  }
  function resetState() {
    expression = "0"; previousDisplay.textContent = "";
    justCalculated = false; hasError = false;
  }
  function clearCalc() { resetState(); renderCalc(); }

  function appendDigit(digit) {
    if (hasError || justCalculated) resetState(); // empezar de cero tras "=" o error
    if (digit === ".") {
      const current = expression.split(OPERATOR_SPLIT).pop();
      if (current.includes(".")) return;               // un solo punto por número
      expression += current === "" ? "0." : ".";
    } else if (expression === "0")  expression = digit; // evita "05"
    else if (expression === "-0")   expression = "-" + digit;
    else expression += digit;
    renderCalc(false);
  }
  function appendOperator(operator) {
    if (hasError) return;
    justCalculated = false;
    // Si ya termina en operador, lo reemplaza en vez de duplicarlo.
    expression = ENDS_WITH_OPERATOR.test(expression)
      ? expression.slice(0, -1) + operator
      : expression + operator;
    renderCalc(false);
  }
  function deleteLast() {
    if (hasError || justCalculated) return clearCalc();
    expression = expression.length > 1 ? expression.slice(0, -1) : "0";
    if (expression === "-") expression = "0";
    renderCalc(false);
  }


  // +/− cambia el signo del último número.
  function toggleSign() {
    if (hasError) return clearCalc();
    const match = expression.match(LAST_NUMBER);
    if (!match) return;
    const before = expression.slice(0, match.index);
    const isNegative = before.endsWith("-") && (before.length === 1 || OPERATOR_SPLIT.test(before.at(-2)));
    expression = isNegative ? before.slice(0, -1) + match[0] : before + "-" + match[0];
    justCalculated = false;
    renderCalc();
  }


  // % divide el último número entre 100.
  function percentage() {
    if (hasError) return clearCalc();
    const match = expression.match(LAST_NUMBER);
    if (!match) return;
    expression = expression.slice(0, match.index) + plain(Number(match[0]) / 100);
    justCalculated = false;
    renderCalc();
  }



  // respeta jerarquía de operaciones y paréntesis.

  function tokenize(input) {
    const tokens = input.match(/(?:\d+\.?\d*|\.\d+)|[+\-*/()]|./g) || [];
    if (tokens.join("") !== input.replace(/\s/g, "")) throw new Error("Invalid expression");
    return tokens;
  }
  function evaluate(input) {
    const tokens = tokenize(input);
    let pos = 0;
    // Número, signo unario o paréntesis.
    function primary() {
      const token = tokens[pos++];
      if (token === "+" || token === "-") { const v = primary(); return token === "-" ? -v : v; }
      if (token === "(") {
        const v = addSub();
        if (tokens[pos++] !== ")") throw new Error("Missing bracket");
        return v;
      }
      if (!token || !/^(?:\d+\.?\d*|\.\d+)$/.test(token)) throw new Error("Check your expression");
      return Number(token);
    }


    // × y ÷ (mayor prioridad).

    function mulDiv() {
      let value = primary();
      while (tokens[pos] === "*" || tokens[pos] === "/") {
        const op = tokens[pos++], right = primary();
        if (op === "/" && right === 0) throw new Error("You can't divide by zero");
        value = op === "*" ? value * right : value / right;
      }
      return value;
    }


    // + y − (menor prioridad).

    function addSub() {
      let value = mulDiv();
      while (tokens[pos] === "+" || tokens[pos] === "-") {
        const op = tokens[pos++], right = mulDiv();
        value = op === "+" ? value + right : value - right;
      }
      return value;
    }
    const result = addSub();
    if (pos !== tokens.length || !Number.isFinite(result)) throw new Error("Check your expression");
    return Number.parseFloat(result.toPrecision(12)); // evita 0.1+0.2=0.30000000000000004
  }



  // Historial últimos 12 cálculos

  const HISTORY_KEY = "pastel-history";
  let history = store.get(HISTORY_KEY, []);
  if (!Array.isArray(history)) history = [];
  function renderHistory() {
    const list = $("#history-list");
    list.replaceChildren();
    if (!history.length) {
      const li = document.createElement("li");
      li.className = "empty-msg";
      li.textContent = "Your calculations will show up here.";
      list.append(li);
      return;
    }
    history.slice(0, 12).forEach(item => {
      const li = document.createElement("li");
      li.className = "history-item";
      const exp = document.createElement("span");
      exp.className = "history-expression";
      exp.textContent = `${pretty(item.expression)} =`;
      const result = document.createElement("span");
      result.className = "history-result";
      result.textContent = item.result;
      li.append(exp, result);
      list.append(li);
    });
  }

  function calculate() {
    if (hasError) return;
    try {
      const original = expression;
      const result = evaluate(expression);
      const formatted = numberFormat.format(result);
      previousDisplay.textContent = `${pretty(original)} =`;
      expression = plain(result);
      display.textContent = formatted;
      animate(display, [{ opacity: .4, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], 240);
      justCalculated = true;
      history = [{ expression: original, result: formatted }, ...history].slice(0, 12);
      store.set(HISTORY_KEY, history);
      renderHistory();
    } catch (error) {
      display.textContent = error.message || "Invalid";
      animate(display, [{ transform: "translateX(-5px)" }, { transform: "translateX(5px)" }, { transform: "none" }], 220);
      hasError = true;
    }
  }



  // Un solo listener para todo el teclado en pantalla 
  $(".keypad").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const { number, operator, action } = button.dataset;
    if (number !== undefined) appendDigit(number);
    else if (operator) appendOperator(operator);
    else if (action === "clear")   clearCalc();
    else if (action === "delete")  deleteLast();
    else if (action === "sign")    toggleSign();
    else if (action === "percent") percentage();
    else if (action === "equals")  calculate();
  });



  // Teclado físico 
  document.addEventListener("keydown", event => {
    if (event.target.matches("input, select, textarea") || !$("#tab-calc").classList.contains("active")) return;
    // Si hay un botón enfocado, Enter ya lo activa el navegador: evitamos calcular dos veces.
    if (event.key === "Enter" && event.target.matches("button")) return;
    if (/^\d$/.test(event.key) || event.key === ".") { appendDigit(event.key); event.preventDefault(); }
    else if (["+", "-", "*", "/"].includes(event.key)) { appendOperator(event.key); event.preventDefault(); }
    else if (event.key === "Enter" || event.key === "=") { calculate(); event.preventDefault(); }
    else if (event.key === "Backspace") { deleteLast(); event.preventDefault(); }
    else if (event.key === "Escape") clearCalc();
  });

  // Panel de historial.
  $("#btn-history").addEventListener("click", () => {
    const panel = $("#history-panel");
    panel.hidden = !panel.hidden;
    $("#btn-history").setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) renderHistory();
  });
  $("#clear-history").addEventListener("click", () => {
    history = []; store.remove(HISTORY_KEY); renderHistory(); toast("History cleared.");
  });
  renderCalc(false); renderHistory();



  /* ---------- 5. CONVERSOR DE UNIDADES ---------- */
  // Cada unidad guarda su valor en la unidad base (m, g, ml). La temperatura se calcula aparte

  const unitSets = {
    length: { units: { cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 },
              labels: { cm: "Centimeters (cm)", m: "Meters (m)", km: "Kilometers (km)", in: "Inches (in)", ft: "Feet (ft)", yd: "Yards (yd)", mi: "Miles (mi)" },
              defaults: ["cm", "in"] },
    weight: { units: { g: 1, kg: 1000, mg: 0.001, oz: 28.349523125, lb: 453.59237 },
              labels: { g: "Grams (g)", kg: "Kilograms (kg)", mg: "Milligrams (mg)", oz: "Ounces (oz)", lb: "Pounds (lb)" },
              defaults: ["kg", "lb"] },
    volume: { units: { ml: 1, l: 1000, tsp: 4.92892159375, tbsp: 14.78676478125, cup: 236.5882365, gal: 3785.411784 },
              labels: { ml: "Milliliters (ml)", l: "Liters (l)", tsp: "US teaspoons", tbsp: "US tablespoons", cup: "US cups", gal: "US gallons" },
              defaults: ["ml", "cup"] },
    temp:   { units: { C: 0, F: 0, K: 0 },
              labels: { C: "Celsius (°C)", F: "Fahrenheit (°F)", K: "Kelvin (K)" },
              defaults: ["C", "F"] }
  };
  const unitCategory = $("#unit-category"), unitFrom = $("#unit-from"), unitTo = $("#unit-to");
  const unitInput = $("#unit-input"), unitOutput = $("#unit-output");

  function fillUnitOptions() {
    const set = unitSets[unitCategory.value];
    [unitFrom, unitTo].forEach(select => {
      select.replaceChildren(...Object.keys(set.units).map(key => {
        const option = document.createElement("option");
        option.value = key; option.textContent = set.labels[key];
        return option;
      }));
    });
    [unitFrom.value, unitTo.value] = set.defaults;
    convertUnits();
  }
  function convertTemperature(value, from, to) {
    const celsius = from === "C" ? value : from === "F" ? (value - 32) * 5 / 9 : value - 273.15;
    return to === "C" ? celsius : to === "F" ? celsius * 9 / 5 + 32 : celsius + 273.15;
  }
  function convertUnits() {
    const value = Number(unitInput.value);
    if (unitInput.value.trim() === "" || !Number.isFinite(value)) { unitOutput.value = ""; return; }
    const set = unitSets[unitCategory.value];
    const result = unitCategory.value === "temp"
      ? convertTemperature(value, unitFrom.value, unitTo.value)
      : value * set.units[unitFrom.value] / set.units[unitTo.value];
    unitOutput.value = numberFormat.format(result);
  }
  unitCategory.addEventListener("change", fillUnitOptions);
  unitInput.addEventListener("input", convertUnits);
  unitFrom.addEventListener("change", convertUnits);
  unitTo.addEventListener("change", convertUnits);
  $("#swap-units").addEventListener("click", () => {
    [unitFrom.value, unitTo.value] = [unitTo.value, unitFrom.value];
    convertUnits();
  });
  fillUnitOptions();



  /* ---------- 6. CONVERSOR DE DIVISAS ---------- */

  const currencies = ["USD", "EUR", "COP", "MXN", "ARS", "CLP", "PEN", "JPY"];
  const currencyNames = { USD: "US dollar", EUR: "Euro", COP: "Colombian peso", MXN: "Mexican peso", ARS: "Argentine peso", CLP: "Chilean peso", PEN: "Peruvian sol", JPY: "Japanese yen" };
  const NO_DECIMALS = ["COP", "JPY", "CLP", "ARS"];
  const RATES_KEY = "pastel-currency-rates";
  const RATES_MAX_AGE = 24 * 60 * 60 * 1000; // 24 h
  const currFrom = $("#curr-from"), currTo = $("#curr-to"), currInput = $("#curr-input");
  const currOutput = $("#curr-output"), refreshButton = $("#refresh-rates");

  function fillCurrencies() {
    [currFrom, currTo].forEach(select => {
      select.replaceChildren(...currencies.map(code => {
        const option = document.createElement("option");
        option.value = code; option.textContent = `${code} · ${currencyNames[code]}`;
        return option;
      }));
    });
    currFrom.value = "USD"; currTo.value = "COP";
  }



  // Tasas guardadas de la última visita  menos de 24 h

  let rates = null, rateDate = null, rateSource = "live";
  const cached = store.get(RATES_KEY, null);
  if (cached?.rates && cached.time && Date.now() - cached.time < RATES_MAX_AGE) {
    rates = cached.rates; rateDate = cached.date; rateSource = "cached";
  }

  function convertCurrency() {
    const amount = Number(currInput.value);
    if (!rates || currInput.value.trim() === "" || !Number.isFinite(amount)) { currOutput.textContent = "—"; return; }
    const from = currFrom.value, to = currTo.value;
    if (!rates[from] || !rates[to]) { currOutput.textContent = "Rate unavailable"; return; }
    const result = amount / rates[from] * rates[to];
    currOutput.textContent = new Intl.NumberFormat(undefined, {
      style: "currency", currency: to, maximumFractionDigits: NO_DECIMALS.includes(to) ? 0 : 2
    }).format(result);
  }
  const updateRateInfo = message => { $("#rate-info").textContent = message; };

  async function loadRates(force = false) {
    if (!force && rates) {
      convertCurrency();
      updateRateInfo(`Using ${rateSource === "cached" ? "saved" : "latest available"} rates · ${rateDate || "date unavailable"}.`);
      return;
    }
    updateRateInfo("Getting the latest available rates…");
    refreshButton.disabled = true;
    try {
      const response = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store" });
      if (!response.ok) throw new Error("Rate service unavailable");
      const data = await response.json();
      if (data.result !== "success" || !data.rates) throw new Error("Rate data unavailable");
      rates = data.rates;
      rateDate = data.time_last_update_utc || new Date().toLocaleDateString();
      rateSource = "live";
      store.set(RATES_KEY, { rates, date: rateDate, time: Date.now() });
      convertCurrency();
      updateRateInfo(`Reference rates · updated ${rateDate}. Rates are indicative and may differ from your bank.`);
    } catch {
      if (rates) { rateSource = "cached"; convertCurrency(); updateRateInfo(`Offline: showing saved rates from ${rateDate || "an earlier update"}.`); }
      else { currOutput.textContent = "Unavailable"; updateRateInfo("Could not load rates. Check your connection and try again."); }
    } finally { refreshButton.disabled = false; }
  }
  fillCurrencies();
  [currFrom, currTo].forEach(el => el.addEventListener("change", convertCurrency));
  currInput.addEventListener("input", convertCurrency);
  $("#swap-currency").addEventListener("click", () => {
    [currFrom.value, currTo.value] = [currTo.value, currFrom.value];
    convertCurrency();
  });
  refreshButton.addEventListener("click", () => loadRates(true));
  loadRates();



  /* ---------- 7. PIZARRA (CANVAS) ---------- */

  const canvas = $("#whiteboard"), ctx = canvas.getContext("2d");
  const paper = $(".canvas-paper");
  const emptyState = $("#canvas-empty");   // puede no existir (opcional)
  const undoButton = $("#undo-drawing");   // puede no existir (opcional)
  const PEN_WIDTH = 2.7, ERASER_WIDTH = 19, PAPER_COLOR = "#fffefa";
  let penColor = "#55463f", erasing = false, drawing = false, currentStroke = null;
  let strokes = []; // cada trazo: { color, erase, points: [{x, y}] }



  // Ajusta el canvas al tamaño real 

  function resizeCanvas() {
    const rect = paper.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    redrawCanvas(); // los trazos se guardan como datos, así que se redibujan sin perder calidad
  }
  let resizeFrame;
  function resizeCanvasSoon() { cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(resizeCanvas); }



  // Dibuja un trazo en cualquier contexto (pantalla o exportación).
  // El borrador usa "destination-out": borra de verdad y funciona en modo oscuro.

  function drawStroke(context, stroke) {
    if (!stroke?.points.length) return;
    context.save();
    context.lineCap = "round"; context.lineJoin = "round";
    context.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
    context.strokeStyle = stroke.color;
    context.lineWidth = stroke.erase ? ERASER_WIDTH : PEN_WIDTH;
    context.beginPath();
    const [first, ...rest] = stroke.points;
    context.moveTo(first.x, first.y);
    if (!rest.length) context.lineTo(first.x + .01, first.y + .01); // un toque = un punto
    else rest.forEach(point => context.lineTo(point.x, point.y));
    context.stroke();
    context.restore();
  }
  function redrawCanvas() {
    const rect = paper.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    strokes.forEach(stroke => drawStroke(ctx, stroke));
    drawStroke(ctx, currentStroke);
    if (emptyState) emptyState.classList.toggle("is-hidden", strokes.length > 0 || Boolean(currentStroke));
    if (undoButton) undoButton.disabled = strokes.length === 0;
  }
  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }



  // Dibujo con puntero 
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    drawing = true;
    canvas.setPointerCapture(event.pointerId);
    currentStroke = { color: penColor, erase: erasing, points: [pointFromEvent(event)] };
    redrawCanvas();
  });
  canvas.addEventListener("pointermove", event => {
    if (!drawing || !currentStroke) return;
    currentStroke.points.push(pointFromEvent(event));
    redrawCanvas();
  });
  function finishStroke() {
    if (!drawing) return;
    drawing = false;
    if (currentStroke) strokes.push(currentStroke);
    currentStroke = null;
    redrawCanvas();
  }
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(name => canvas.addEventListener(name, finishStroke));



  //  colores, borrador, deshacer, limpiar, guardar.

  function setEraser(on) {
    erasing = on;
    $("#eraser-tool").setAttribute("aria-pressed", String(on));
    canvas.classList.toggle("eraser-active", on);
  }
  $$(".color-dot").forEach(button => button.addEventListener("click", () => {
    penColor = button.dataset.color;
    setEraser(false);
    $$(".color-dot").forEach(dot => {
      dot.classList.toggle("active", dot === button);
      dot.setAttribute("aria-pressed", String(dot === button));
    });
  }));
  $("#eraser-tool").addEventListener("click", () => {
    setEraser(!erasing);
    $$(".color-dot").forEach(dot => { dot.classList.remove("active"); dot.setAttribute("aria-pressed", "false"); });
  });
  if (undoButton) undoButton.addEventListener("click", () => { strokes.pop(); redrawCanvas(); });
  $("#clear-canvas").addEventListener("click", () => {
    if (!strokes.length) return;
    strokes = []; redrawCanvas(); toast("Scratchpad cleared.");
  });


  // Guardar como PNG: primero los trazos en una capa, luego sobre el fondo de papel.

  $("#save-canvas").addEventListener("click", () => {
    const rect = paper.getBoundingClientRect();
    const scale = 2;
    const width = Math.round(rect.width * scale), height = Math.round(rect.height * scale);
    const layer = document.createElement("canvas");
    layer.width = width; layer.height = height;
    const layerCtx = layer.getContext("2d");
    layerCtx.scale(scale, scale);
    strokes.forEach(stroke => drawStroke(layerCtx, stroke));

    const output = document.createElement("canvas");
    output.width = width; output.height = height;
    const outputCtx = output.getContext("2d");
    outputCtx.fillStyle = PAPER_COLOR;
    outputCtx.fillRect(0, 0, width, height);
    outputCtx.drawImage(layer, 0, 0);

    const link = document.createElement("a");
    link.download = "pastel-scratchpad.png";
    link.href = output.toDataURL("image/png");
    link.click();
    toast("Your scratchpad was saved as a PNG.");
  });

  if ("ResizeObserver" in window) new ResizeObserver(resizeCanvasSoon).observe(paper);
  else window.addEventListener("resize", resizeCanvasSoon);
  resizeCanvasSoon();
})();
