"use strict";

(() => {
  const copy = {
    en: {
      study: "SBA study",
      title: "Compare two risk scores at one review budget",
      lead: "See how many recorded outcomes each ranking finds and which records both review lists include. Try 10,000 held-out SBA loans or open your own CSV in this browser.",
      cohort: "Data source",
      sba: "Load the SBA study",
      publicLink: "Link to this public comparison",
      example: "Reset to synthetic example",
      upload: "Open your CSV",
      template: "Download a sample CSV",
      uploadHelp: "Your CSV stays in this browser.",
      columns: "CSV columns and ranking rules",
      columnHint: "For other headers, choose the four columns after opening the file.",
      contract: "Use a unique record ID, an observed outcome of 0 or 1, and two probabilities from 0 to 1. Higher scores rank earlier. Tied scores are ordered by record ID.",
      mappingTitle: "Choose CSV columns",
      mappingSource: "Choose four columns from {name}.",
      mapId: "Record ID",
      mapOutcome: "Observed outcome (0 or 1)",
      mapA: "Score A (0 to 1)",
      mapB: "Score B (0 to 1)",
      selectColumn: "Choose a column",
      applyMapping: "Compare selected columns",
      editMapping: "Change CSV columns",
      cancel: "Cancel",
      budget: "Review budget",
      slots: "Slots per model",
      results: "Score results",
      captureRate: "Outcome capture rate",
      precision: "Precision in the review list",
      brier: "Brier score",
      overlap: "Review-list overlap",
      both: "In both lists",
      export: "Export comparison JSON",
      exportHelp: "The download includes the counts, the ranking rule, and the selected record IDs.",
      metricsHelp: "Capture uses all observed outcomes as its denominator. Precision uses the review list. Brier is the average squared probability error over the full cohort.",
      synthetic: "Synthetic example",
      studyName: "SBA holdout, 2016–2017",
      genericModels: { a: "Score A", b: "Score B" },
      sbaModels: { a: "Raw Logistic", b: "Independent isotonic" },
      sourceStats: "{name} · {rows} records · {events} observed outcomes",
      budgetStats: "{slots} of {rows} records under each model",
      denominator: "/ {events} observed outcomes",
      onlyModel: "Only in {name}",
      inputLine: "Line {line}. {message}",
      loading: "Reading the selected scores…",
      budgetError: "Enter a whole number from 1 to {rows}.",
      unavailable: "The published SBA CSV could not be loaded. The synthetic example and local CSV import are available.",
      fileError: "This file could not be opened. Choose a CSV and try again.",
      errors: {
        csv: "Check the CSV quote marks.",
        empty: "Add at least one data row below the header.",
        headers: "Use a header row with columns for the record ID, observed outcome, and two scores.",
        mapping: "Choose four different columns.",
        columns: "The number of fields differs from the header.",
        missingId: "Fill in the record ID.",
        duplicateId: "Use a distinct ID for each record.",
        outcome: "Use an observed outcome of 0 or 1.",
        probability: "Enter a probability between 0 and 1 for each score.",
      },
    },
    "zh-CN": {
      study: "SBA 研究",
      title: "用相同的复核名额比较两组风险评分",
      lead: "比较两种排序各自能捕获多少已知事件，查看两份复核名单的重合情况。可试用 10,000 笔 SBA 独立测试贷款，也可在浏览器里打开自己的 CSV。",
      cohort: "数据来源",
      sba: "载入 SBA 研究数据",
      publicLink: "当前公开对比的链接",
      example: "恢复合成样例",
      upload: "打开你的 CSV",
      template: "下载 CSV 样例",
      uploadHelp: "你选中的 CSV 只在当前浏览器处理。",
      columns: "CSV 字段与排序规则",
      columnHint: "使用其他表头时，可以在打开文件后选择对应的四列。",
      contract: "记录编号须唯一，已观察结果用 0 或 1，两列评分均为 0 到 1 的概率。评分从高到低排序，同分按记录编号排序。",
      mappingTitle: "选择 CSV 字段",
      mappingSource: "从 {name} 中选择四列。",
      mapId: "记录编号",
      mapOutcome: "已观察结果（0 或 1）",
      mapA: "评分 A（0 到 1）",
      mapB: "评分 B（0 到 1）",
      selectColumn: "请选择一列",
      applyMapping: "比较所选字段",
      editMapping: "更改 CSV 字段",
      cancel: "取消",
      budget: "复核名额",
      slots: "每种模型的名额",
      results: "评分对比结果",
      captureRate: "事件捕获率",
      precision: "复核名单精确率",
      brier: "Brier 分数",
      overlap: "复核名单重合情况",
      both: "两份名单均选中",
      export: "导出比较结果 JSON",
      exportHelp: "导出包含各项计数、排序规则和选中的记录编号。",
      metricsHelp: "事件捕获率以全部已观察事件为分母。精确率以复核名单笔数为分母。Brier 是全组样本的平均概率平方误差。",
      synthetic: "合成样例",
      studyName: "SBA 独立测试组，2016–2017 年",
      genericModels: { a: "评分 A", b: "评分 B" },
      sbaModels: { a: "原始 Logistic", b: "独立保序校准" },
      sourceStats: "{name} · {rows} 条记录 · {events} 个已观察事件",
      budgetStats: "每种模型从 {rows} 条记录中复核 {slots} 条",
      denominator: "/ {events} 个已观察事件",
      onlyModel: "仅 {name} 选中",
      inputLine: "第 {line} 行。{message}",
      loading: "正在读取评分数据…",
      budgetError: "请输入 1 到 {rows} 之间的整数。",
      unavailable: "暂时读不到公开的 SBA CSV。可以继续使用合成样例或打开本地 CSV。",
      fileError: "暂时无法打开这个文件。请选择 CSV 后重试。",
      errors: {
        csv: "请检查 CSV 的引号格式。",
        empty: "请在表头下添加至少一行数据。",
        headers: "表头需包含记录编号、已观察结果和两列评分。",
        mapping: "请选择四个不同的字段。",
        columns: "字段数量与表头不一致。",
        missingId: "请填写记录编号。",
        duplicateId: "每条记录需要不同的编号。",
        outcome: "请用 0 或 1 填写已观察结果。",
        probability: "请给每个评分填写 0 到 1 的概率。",
      },
    },
  };

  const example = `record_id,outcome,score_a,score_b
sample-01,1,0.99,0.82
sample-02,0,0.97,0.76
sample-03,1,0.94,0.58
sample-04,0,0.90,0.65
sample-05,0,0.89,0.06
sample-06,0,0.70,0.07
sample-07,1,0.40,0.57
sample-08,0,0.38,0.02
sample-09,0,0.26,0.02
sample-10,1,0.24,0.56
sample-11,0,0.10,0.03
sample-12,0,0.05,0.04
`;

  const $ = (id) => document.getElementById(id);
  const numberInput = $("slots");
  const range = $("budget-range");
  const upload = $("upload");
  const publicLink = $("public-example-link");
  const mappingForm = $("column-mapping");
  const editMapping = $("edit-mapping");
  const mappingFields = [
    [$("map-id"), ["record_id"]],
    [$("map-outcome"), ["outcome", "chargeoff_24m"]],
    [$("map-a"), ["score_a"]],
    [$("map-b"), ["score_b"]],
  ];
  const publicCsv = new URL("../sba-credit/predictions.csv", location.href);
  let locale = "en";
  let active;
  let slots;
  let pendingLoad = 0;
  let mapping;
  let notice;

  function fill(template, values) {
    return template.replace(/\{([a-z]+)\}/g, (_, name) => values[name]);
  }

  function number(value) {
    return value.toLocaleString(locale);
  }

  function percent(value) {
    if (value === null) return "–";
    return new Intl.NumberFormat(locale, {
      style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).format(value);
  }

  function validSlots(value, size) {
    return Number.isInteger(value) && value >= 1 && value <= size;
  }

  function paintNotice() {
    const element = $("notice");
    const text = copy[locale];
    element.hidden = !notice;
    element.dataset.error = String(Boolean(notice?.error));
    if (!notice) {
      element.textContent = "";
    } else if (notice.input) {
      const message = text.errors[notice.input.code];
      element.textContent = notice.input.row
        ? fill(text.inputLine, { line: notice.input.row, message })
        : message;
    } else {
      element.textContent = fill(text[notice.key], { rows: number(active.prepared.size) });
    }
  }

  function render() {
    const text = copy[locale];
    const result = scoreCompare.compare(active.prepared, slots);
    const names = active.prepared.format === "sba" ? text.sbaModels : text.genericModels;
    const sourceNames = { synthetic: text.synthetic, sba: text.studyName, upload: active.filename };
    $("source-summary").textContent = fill(text.sourceStats, {
      name: sourceNames[active.kind], rows: number(result.rows), events: number(result.events),
    });
    $("budget-summary").textContent = fill(text.budgetStats, {
      slots: number(slots), rows: number(result.rows),
    });
    for (const control of [numberInput, range]) {
      control.max = String(result.rows);
      control.value = String(slots);
    }
    range.disabled = result.rows === 1;
    for (const key of ["a", "b"]) {
      const metrics = result[key];
      const header = active.prepared.sourceColumns?.[`score_${key}`]?.header;
      const label = header ? [names[key], header].join(" · ") : names[key];
      document.querySelector(`[data-model="${key}"]`).textContent = label;
      $(`${key}-captured`).textContent = number(metrics.captured);
      $(`${key}-denominator`).textContent = fill(text.denominator, { events: number(result.events) });
      $(`${key}-rate`).textContent = percent(metrics.captureRate);
      $(`${key}-precision`).textContent = percent(metrics.precision);
      $(`${key}-brier`).textContent = metrics.brier.toFixed(6);
      const meter = $(`${key}-meter`);
      meter.hidden = metrics.captureRate === null;
      meter.value = metrics.captureRate ?? 0;
      $(`only-${key}-label`).textContent = fill(text.onlyModel, { name: label });
    }
    $("both").textContent = number(result.inBoth);
    $("only-a").textContent = number(result.onlyA);
    $("only-b").textContent = number(result.onlyB);
    publicLink.hidden = active.kind !== "sba";
    if (!publicLink.hidden) {
      const url = new URL(location.href);
      url.search = new URLSearchParams({ example: "sba", slots: String(slots) }).toString();
      url.hash = locale === "zh-CN" ? "zh" : "";
      publicLink.href = url.href;
    }
    paintNotice();
  }

  function displayLanguage() {
    locale = location.hash === "#zh" ? "zh-CN" : "en";
    const text = copy[locale];
    document.documentElement.lang = locale;
    document.title = `${text.title} · CreditVintage`;
    $("lang-en").setAttribute("aria-current", String(locale === "en"));
    $("lang-zh").setAttribute("aria-current", String(locale === "zh-CN"));
    $("results").setAttribute("aria-label", text.results);
    $("study-link").href = locale === "zh-CN" ? "../sba-brief/index.html" : "../sba-brief/en/index.html";
    for (const element of document.querySelectorAll("[data-copy]")) {
      element.textContent = text[element.dataset.copy];
    }
    paintMapping();
    render();
  }

  function paintMapping() {
    if (!mapping) return;
    const text = copy[locale];
    $("mapping-source").textContent = fill(text.mappingSource, { name: mapping.filename });
    for (const [select] of mappingFields) {
      select.options[0].textContent = text.selectColumn;
    }
  }

  function openMapping(table, filename, previous) {
    mapping = { table, filename };
    const normalized = table.names.map((name) => name.toLowerCase());
    mappingFields.forEach(([select, aliases], role) => {
      const options = table.names.map((name, index) => (
        new Option([index + 1, name || "—"].join(" · "), String(index))
      ));
      select.replaceChildren(new Option("", ""), ...options);
      const candidates = normalized.flatMap((name, index) => aliases.includes(name) ? [index] : []);
      const column = previous?.[role] ?? (candidates.length === 1 ? candidates[0] : null);
      select.value = column === null ? "" : String(column);
    });
    notice = undefined;
    paintNotice();
    paintMapping();
    mappingForm.hidden = false;
    editMapping.hidden = true;
    (mappingFields.find(([select]) => !select.value) ?? mappingFields[0])[0].focus();
  }

  function closeMapping() {
    if (!mapping) return;
    mapping = undefined;
    mappingForm.hidden = true;
    editMapping.hidden = !active.table;
    for (const [select] of mappingFields) select.replaceChildren();
  }

  function setSource(prepared, source, initialSlots) {
    closeMapping();
    active = { prepared, ...source };
    editMapping.hidden = !active.table;
    slots = validSlots(initialSlots, prepared.size) ? initialSlots : Math.ceil(prepared.size / 10);
    notice = undefined;
    render();
  }

  const synthetic = scoreCompare.prepare(example);

  function resetExample() {
    pendingLoad += 1;
    setSource(synthetic, { kind: "synthetic", filename: "creditvintage-example.csv" }, 3);
  }

  async function openSource(read, kind, filename, initialSlots) {
    const currentLoad = ++pendingLoad;
    closeMapping();
    notice = { key: "loading" };
    paintNotice();
    let table;
    try {
      const csv = await read();
      if (currentLoad !== pendingLoad) return;
      table = scoreCompare.readTable(csv);
      const prepared = scoreCompare.prepareTable(table);
      setSource(prepared, { kind, filename, table: kind === "upload" ? table : undefined }, initialSlots);
    } catch (error) {
      if (currentLoad !== pendingLoad) return;
      if (
        kind === "upload" && error instanceof scoreCompare.InputError &&
        error.code === "headers" && table?.names.length >= 4 && table.records.length
      ) {
        openMapping(table, filename);
        return;
      }
      notice = error instanceof scoreCompare.InputError
        ? { input: error, error: true }
        : { key: kind === "sba" ? "unavailable" : "fileError", error: true };
      paintNotice();
    }
  }

  function setBudget(value) {
    if (validSlots(value, active.prepared.size)) {
      slots = value;
      if (notice?.key === "budgetError") notice = undefined;
    } else {
      notice = { key: "budgetError", error: true };
    }
    render();
  }

  function saveFile(filename, body, type) {
    const url = URL.createObjectURL(new Blob([body], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function loadSba(initialSlots) {
    return openSource(async () => {
      const response = await fetch(publicCsv);
      if (!response.ok) throw new Error("The SBA evidence CSV is unavailable.");
      return response.text();
    }, "sba", "predictions.csv", initialSlots);
  }

  $("load-sba").addEventListener("click", () => loadSba());
  $("load-example").addEventListener("click", resetExample);
  upload.addEventListener("change", () => {
    const file = upload.files[0];
    if (!file) return;
    upload.value = "";
    openSource(() => file.text(), "upload", file.name);
  });
  mappingForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!mapping) return;
    const selection = mappingFields.map(([select]) => select.value === "" ? -1 : Number(select.value));
    try {
      const prepared = scoreCompare.prepareTable(mapping.table, selection);
      const retainedSlots = active.table === mapping.table ? slots : undefined;
      setSource(prepared, { kind: "upload", ...mapping }, retainedSlots);
      numberInput.focus();
    } catch (error) {
      if (!(error instanceof scoreCompare.InputError)) throw error;
      notice = { input: error, error: true };
      paintNotice();
    }
  });
  $("cancel-mapping").addEventListener("click", () => {
    const returnFocus = active.table === mapping?.table ? editMapping : upload;
    closeMapping();
    notice = undefined;
    paintNotice();
    returnFocus.focus();
  });
  editMapping.addEventListener("click", () => {
    pendingLoad += 1;
    openMapping(active.table, active.filename, active.prepared.columns);
  });
  numberInput.addEventListener("change", () => setBudget(numberInput.valueAsNumber));
  range.addEventListener("input", () => setBudget(range.valueAsNumber));
  $("download-example").addEventListener("click", () => {
    saveFile("creditvintage-example.csv", example, "text/csv;charset=utf-8");
  });
  $("download-results").addEventListener("click", () => {
    const input = { kind: active.kind, filename: active.filename };
    if (active.kind === "sba") input.source = publicCsv.href;
    const evidence = scoreCompare.exportComparison(active.prepared, slots, input);
    saveFile("creditvintage-comparison.json", JSON.stringify(evidence, null, 2) + "\n", "application/json");
  });
  window.addEventListener("hashchange", displayLanguage);

  active = { prepared: synthetic, kind: "synthetic", filename: "creditvintage-example.csv" };
  slots = 3;
  displayLanguage();
  $("workspace").hidden = false;
  const scenario = new URLSearchParams(location.search);
  if (scenario.get("example") === "sba") {
    const requested = scenario.get("slots") ?? "";
    loadSba(/^[1-9]\d*$/.test(requested) ? Number(requested) : undefined);
  }
})();
