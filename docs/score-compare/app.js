"use strict";

(() => {
  const copy = {
    en: {
      study: "SBA study",
      studyReference: "SBA study · {slots} slots, ties by ID",
      title: "Compare two risk scores at one review budget",
      lead: "See how many recorded outcomes each ranking finds and which records both review lists include. Try 10,000 held-out SBA loans or open your own CSV in this browser.",
      cohort: "Data source",
      sba: "Load SBA calibration study",
      unemployment: "Load SBA unemployment study",
      unemploymentStudy: "SBA unemployment report",
      pair: "Score pair",
      logisticPair: "Logistic",
      isotonicPair: "Independent isotonic",
      publicLink: "Link to this public comparison",
      publicDownload: "Download these scores (CSV)",
      example: "Reset to synthetic example",
      upload: "Open your CSV",
      template: "Download synthetic sample CSV",
      uploadHelp: "Your CSV stays in this browser.",
      columns: "CSV columns and ranking rules",
      columnHint: "For other headers, choose the four columns after opening the file.",
      contract: "Use a unique record ID, an observed outcome of 0 or 1, and two probabilities from 0 to 1. Higher scores rank earlier. The default tie rule uses record ID.",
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
      bTieRule: "Tie order for {model}",
      bTieById: "Record ID",
      bTieByScoreA: "Higher {model}, then record ID",
      results: "Score results",
      captureRate: "Outcome capture rate",
      precision: "Precision in the review list",
      brier: "Brier score",
      cutoffTitle: "Ties at the review cutoff",
      cutoffHelp: "The range shows how many observed outcomes the same budget could capture if records tied at the cutoff were ordered differently. Score A breaks ties by record ID.",
      cutoffFixed: "{value} of {events} outcomes under every tie order",
      cutoffRange: "{min}–{max} of {events} outcomes across tie orders",
      cutoffGroup: "At score {score}, {slots} of {records} equal-score records enter the list.",
      cutoffOutcomes: "Higher scores contain {above} observed outcomes. The cutoff group contains {tied}.",
      overlap: "Review-list overlap",
      both: "In both lists",
      groupEvents: "Outcomes: {n}",
      impact: "Switching from {a} to {b} replaces {count} records. Outcomes gained: {gain}. Outcomes lost: {loss}. Net change: {net}.",
      identical: "Both models selected the same records at this budget. Their order may differ.",
      inspect: "Inspect records selected by just one model",
      queue: "Review list",
      guide: "A = {a}. B = {b}. Rank 1 is first in line. An outcome of 1 means the event occurred.",
      recordId: "Record ID", rankA: "Rank A", rankB: "Rank B", observed: "Outcome",
      previous: "Previous", next: "Next", showing: "{start}–{end} of {total}",
      export: "Export comparison JSON",
      exportHelp: "Keep the JSON and the original scores CSV to reproduce this comparison.",
      verifyTitle: "Verify a saved comparison",
      verifyHelp: "Choose the original scores CSV and the exported JSON. For a public example, input.source in the JSON gives the CSV download link. Verification runs on your device.",
      verifyCsv: "Original scores CSV",
      verifyJson: "Exported comparison JSON",
      verifyButton: "Recompute and verify",
      verifyLoading: "Recomputing the comparison…",
      verifyPassed: "Both ordered review lists and the metrics match for {slots} slots and {rows} records.",
      verifyAudit: "The cutoff audit matches.",
      verifyLegacyAudit: "The saved export has no cutoff audit.",
      verifyDigest: "The CSV SHA-256 matches.",
      verifyLegacyDigest: "The saved export has no CSV fingerprint.",
      verifyErrors: {
        schema: "Choose a CreditVintage comparison JSON export.",
        budget: "The saved review budget is outside this CSV's cohort size.",
        mismatch: "The saved result differs at {field}.",
        fingerprint: "This CSV differs from the original file. Choose the exact CSV used for export.",
        digestUnavailable: "Open the HTTPS score tool or use the Node verifier to check the CSV fingerprint.",
        json: "The comparison file is not valid JSON.",
        file: "The CSV or JSON file could not be read.",
      },
      metricsHelp: "Capture uses all observed outcomes as its denominator. Precision uses the review list. Brier is the average squared probability error over the full cohort.",
      synthetic: "Synthetic example",
      studyName: "SBA holdout, 2016–2017",
      unemploymentName: "SBA unemployment holdout, 2016–2017",
      genericModels: { a: "Score A", b: "Score B" },
      sbaModels: { a: "Raw Logistic", b: "Independent isotonic" },
      unemploymentModels: { a: "Baseline", b: "With unemployment" },
      sourceStats: "{name} · {rows} records · {events} observed outcomes",
      budgetStats: "{slots} of {rows} records under each model",
      denominator: "/ {events} observed outcomes",
      onlyModel: "Only in {name}",
      inputLine: "Line {line}. {message}",
      loading: "Reading the selected scores…",
      budgetError: "Enter a whole number from 1 to {rows}.",
      unavailable: "The published scores could not be loaded. Select the same study to try again, use the synthetic example, or open a local CSV.",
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
      studyReference: "SBA 研究 · {slots} 个名额，同分按编号排序",
      title: "用相同的复核名额比较两组风险评分",
      lead: "比较两种排序各自能捕获多少已知事件，查看两份复核名单的重合情况。可试用 10,000 笔 SBA 独立测试贷款，也可在浏览器里打开自己的 CSV。",
      cohort: "数据来源",
      sba: "载入 SBA 校准研究",
      unemployment: "载入 SBA 失业率研究",
      unemploymentStudy: "SBA 失业率报告",
      pair: "评分组合",
      logisticPair: "Logistic",
      isotonicPair: "独立保序校准",
      publicLink: "当前公开对比的链接",
      publicDownload: "下载当前研究的评分 CSV",
      example: "恢复合成样例",
      upload: "打开你的 CSV",
      template: "下载合成样例 CSV",
      uploadHelp: "你选中的 CSV 只在当前浏览器处理。",
      columns: "CSV 字段与排序规则",
      columnHint: "使用其他表头时，可以在打开文件后选择对应的四列。",
      contract: "记录编号须唯一，已观察结果用 0 或 1，两列评分均为 0 到 1 的概率。评分从高到低排序，同分默认按记录编号排序。",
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
      bTieRule: "{model}的同分排序",
      bTieById: "按记录编号",
      bTieByScoreA: "先按{model}降序，再按记录编号",
      results: "评分对比结果",
      captureRate: "事件捕获率",
      precision: "复核名单精确率",
      brier: "Brier 分数",
      cutoffTitle: "复核分界同分审计",
      cutoffHelp: "调整分界处同分记录的顺序时，复核名额保持固定。这个范围显示可能捕获多少已观察事件。评分 A 的同分记录按编号排序。",
      cutoffFixed: "任一同分顺序均捕获 {value} / {events} 个事件",
      cutoffRange: "改变同分顺序可捕获 {min}–{max} / {events} 个事件",
      cutoffGroup: "分界分数为 {score}。{records} 条同分记录中，有 {slots} 条进入名单。",
      cutoffOutcomes: "分界以上有 {above} 个已观察事件，同分组有 {tied} 个。",
      overlap: "复核名单重合情况",
      both: "两份名单均选中",
      groupEvents: "命中 {n} 条",
      impact: "从{a}改用{b}，将替换 {count} 条记录。新命中 {gain} 条，原有命中中有 {loss} 条落选，命中数净变化为 {net} 条。",
      identical: "当前名额下，两份名单选中的记录完全相同，排列顺序可能不同。",
      inspect: "查看只被一种模型选中的记录",
      queue: "复核名单",
      guide: "A 为{a}，B 为{b}。排名 1 表示最先复核，结果 1 表示实际发生了目标事件。",
      recordId: "记录编号", rankA: "A 排名", rankB: "B 排名", observed: "结果",
      previous: "上一页", next: "下一页", showing: "{start}–{end} / {total}",
      export: "导出比较结果 JSON",
      exportHelp: "保留 JSON 和原始评分 CSV，即可复验这次比较。",
      verifyTitle: "复验已保存的比较",
      verifyHelp: "请选择原始评分 CSV 和导出的 JSON。公开样例的 CSV 下载链接见 JSON 中的 input.source 字段。复验在当前设备上完成。",
      verifyCsv: "原始评分 CSV",
      verifyJson: "导出的比较 JSON",
      verifyButton: "重新计算并复验",
      verifyLoading: "正在重算比较结果…",
      verifyPassed: "已从 {rows} 条记录重算 {slots} 个名额的结果。两份有序名单和指标均一致。",
      verifyAudit: "分界同分审计一致。",
      verifyLegacyAudit: "这份导出未附分界同分审计。",
      verifyDigest: "CSV 的 SHA-256 指纹一致。",
      verifyLegacyDigest: "这份导出未附 CSV 指纹。",
      verifyErrors: {
        schema: "请选择 CreditVintage 导出的比较 JSON。",
        budget: "保存的复核名额超出此 CSV 的记录数。",
        mismatch: "保存的结果在 {field} 处不一致。",
        fingerprint: "CSV 指纹与原文件不同。请选择导出时使用的同一份 CSV。",
        digestUnavailable: "请打开 HTTPS 版评分工具，或使用 Node 命令验证 CSV 指纹。",
        json: "比较文件的 JSON 格式无效。",
        file: "暂时无法读取所选的 CSV 或 JSON 文件。",
      },
      metricsHelp: "事件捕获率以全部已观察事件为分母。精确率以复核名单笔数为分母。Brier 是全组样本的平均概率平方误差。",
      synthetic: "合成样例",
      studyName: "SBA 独立测试组，2016–2017 年",
      unemploymentName: "SBA 失业率研究测试组，2016–2017 年",
      genericModels: { a: "评分 A", b: "评分 B" },
      sbaModels: { a: "原始 Logistic", b: "独立保序校准" },
      unemploymentModels: { a: "基线", b: "加入失业率" },
      sourceStats: "{name} · {rows} 条记录 · {events} 个已观察事件",
      budgetStats: "每种模型从 {rows} 条记录中复核 {slots} 条",
      denominator: "/ {events} 个已观察事件",
      onlyModel: "仅 {name} 选中",
      inputLine: "第 {line} 行。{message}",
      loading: "正在读取评分数据…",
      budgetError: "请输入 1 到 {rows} 之间的整数。",
      unavailable: "暂时读不到公开评分。请选择同一研究重试，也可以使用合成样例或打开本地 CSV。",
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
  const bTieSelect = $("b-ties");
  const upload = $("upload");
  const studyLink = $("study-link");
  const publicLink = $("public-example-link");
  const publicDownload = $("download-public");
  const publicLinks = $("public-links");
  const pairSelect = $("unemployment-pair");
  const mappingForm = $("column-mapping");
  const verifyForm = $("verify-comparison");
  const verifyCsv = $("verify-csv");
  const verifyJson = $("verify-json");
  const editMapping = $("edit-mapping");
  const mappingFields = [
    [$("map-id"), ["record_id"]],
    [$("map-outcome"), ["outcome", "chargeoff_24m"]],
    [$("map-a"), ["score_a"]],
    [$("map-b"), ["score_b"]],
  ];
  const publicStudies = new Map([
    ["sba", {
      csv: new URL("../sba-credit/predictions.csv", location.href),
      filename: "predictions.csv",
    }],
    ["sba-unemployment", {
      csv: new URL("../sba-unemployment/predictions.csv", location.href),
      filename: "sba-unemployment-predictions.csv",
    }],
  ]);
  const unemploymentPairs = {
    logistic: ["logistic_base", "logistic_bls"],
    isotonic: ["isotonic_base", "isotonic_bls"],
  };
  const alternateRankings = new WeakMap();
  let locale = "en";
  let active;
  let slots;
  let pendingLoad = 0;
  let retryStudy;
  let mapping;
  let notice;
  let verification;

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

  function describeInputError(error, text) {
    const message = text.errors[error.code];
    return error.row ? fill(text.inputLine, { line: error.row, message }) : message;
  }

  function paintNotice() {
    const element = $("notice");
    const text = copy[locale];
    element.hidden = !notice;
    element.dataset.error = String(Boolean(notice?.error));
    if (!notice) {
      element.textContent = "";
    } else if (notice.input) {
      element.textContent = describeInputError(notice.input, text);
    } else {
      element.textContent = fill(text[notice.key], { rows: number(active.prepared.size) });
    }
  }

  function paintVerification() {
    const element = $("verification-status");
    const text = copy[locale];
    element.dataset.error = String(Boolean(verification?.error || verification?.input));
    if (verification?.result) {
      const { rows, slots, cutoffAudit, csvSha256Verified } = verification.result;
      element.textContent = [
        fill(text.verifyPassed, { rows: number(rows), slots: number(slots) }),
        cutoffAudit ? text.verifyAudit : text.verifyLegacyAudit,
        csvSha256Verified ? text.verifyDigest : text.verifyLegacyDigest,
      ].join(" ");
    } else if (verification?.input) {
      element.textContent = describeInputError(verification.input, text);
    } else if (verification?.error) {
      element.textContent = fill(text.verifyErrors[verification.error], { field: verification.field });
    } else {
      element.textContent = verification?.loading ? text.verifyLoading : "";
    }
  }

  function currentRanking() {
    const { prepared } = active;
    if (bTieSelect.value !== "score-a") return prepared;
    if (!alternateRankings.has(prepared)) {
      alternateRankings.set(prepared, scoreCompare.withScoreATieBreak(prepared));
    }
    return alternateRankings.get(prepared);
  }

  const changes = $("changes");
  const changeList = $("change-list");
  const pageSize = 10;
  let offset = 0;

  function paintChanges() {
    const body = $("changed-rows");
    body.replaceChildren();
    if (!changes.open || changes.hidden) return;
    const ranking = currentRanking();
    const total = slots - ranking.overlap[slots];
    const rows = scoreCompare.differencePage(ranking, slots, changeList.value, offset, pageSize);
    for (const row of rows) {
      const tr = body.insertRow();
      for (const value of [row.id, number(row.rankA), number(row.rankB), String(row.outcome)]) {
        tr.insertCell().textContent = value;
      }
    }
    $("change-range").textContent = fill(copy[locale].showing, {
      start: number(offset + 1), end: number(offset + rows.length), total: number(total),
    });
    $("change-prev").disabled = offset === 0;
    $("change-next").disabled = offset + rows.length >= total;
  }

  changes.addEventListener("toggle", paintChanges);
  changeList.addEventListener("change", () => { offset = 0; paintChanges(); });
  $("change-prev").addEventListener("click", () => { offset -= pageSize; paintChanges(); });
  $("change-next").addEventListener("click", () => { offset += pageSize; paintChanges(); });

  function render() {
    const text = copy[locale];
    const chosenRanking = currentRanking();
    const result = scoreCompare.compare(chosenRanking, slots);
    const modelNames = active.prepared.format === "sba" ? text.sbaModels : text.genericModels;
    const names = active.pairs ? text.unemploymentModels : modelNames;
    $("b-ties-label").textContent = fill(text.bTieRule, { model: names.b });
    $("b-ties-score-a").textContent = fill(text.bTieByScoreA, { model: names.a });
    const sourceNames = {
      synthetic: text.synthetic,
      sba: text.studyName,
      "sba-unemployment": text.unemploymentName,
      upload: active.filename,
    };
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
    const labels = {};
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
      const cutoff = result.cutoffAudit[key];
      const min = number(cutoff.minimumCaptured);
      const max = number(cutoff.maximumCaptured);
      $(`cutoff-${key}-model`).textContent = label;
      $(`cutoff-${key}-range`).textContent = fill(
        cutoff.minimumCaptured === cutoff.maximumCaptured ? text.cutoffFixed : text.cutoffRange,
        { value: min, min, max, events: number(result.events) },
      );
      $(`cutoff-${key}-group`).textContent = fill(text.cutoffGroup, {
        score: String(cutoff.score),
        slots: number(cutoff.equalScoreSlots),
        records: number(cutoff.equalScoreRecords),
      });
      $(`cutoff-${key}-outcomes`).textContent = fill(text.cutoffOutcomes, {
        above: number(cutoff.higherScoreOutcomes),
        tied: number(cutoff.equalScoreOutcomes),
      });
      labels[key] = label;
      const onlyLabel = fill(text.onlyModel, { name: label });
      $(`only-${key}-label`).textContent = onlyLabel;
      $(`change-${key}`).textContent = onlyLabel;
    }
    $("both").textContent = number(result.inBoth);
    $("only-a").textContent = number(result.onlyA);
    $("only-b").textContent = number(result.onlyB);
    const events = scoreCompare.outcomeBreakdown(chosenRanking, slots);
    $("both-events").textContent = fill(text.groupEvents, { n: number(events.both) });
    $("only-a-events").textContent = fill(text.groupEvents, { n: number(events.onlyA) });
    $("only-b-events").textContent = fill(text.groupEvents, { n: number(events.onlyB) });
    $("switch-impact").textContent = result.onlyA === 0 ? text.identical : fill(text.impact, {
      ...labels, count: number(result.onlyA), gain: number(events.onlyB), loss: number(events.onlyA),
      net: (events.net > 0 ? "+" : "") + number(events.net),
    });
    $("change-guide").textContent = fill(text.guide, labels);
    changes.hidden = result.onlyA === 0;
    offset = 0;
    paintChanges();
    $("unemployment-pair-field").hidden = !active.pairs;
    if (active.pairs) pairSelect.value = active.pair;
    const zh = locale === "zh-CN";
    studyLink.textContent = active.pairs ? text.unemploymentStudy : text.study;
    studyLink.href = active.pairs
      ? (zh ? "../sba-unemployment/zh/" : "../sba-unemployment/")
      : (zh ? "../sba-brief/index.html" : "../sba-brief/en/index.html");
    if (active.kind === "sba") {
      // The brief shows only the three published budgets, with ties ordered by ID.
      const capacity = (100 * slots) / result.rows;
      const preset = [5, 10, 20].includes(capacity) ? capacity : 10;
      studyLink.hash = `capacity=${preset}`;
      if (preset !== capacity || chosenRanking.bTieBreak) {
        studyLink.textContent = fill(text.studyReference, {
          slots: number((result.rows * preset) / 100),
        });
      }
    }
    const study = publicStudies.get(active.kind);
    publicLinks.hidden = !study;
    if (study) {
      const url = new URL(location.href);
      const params = new URLSearchParams({ example: active.kind, slots: String(slots) });
      if (active.pairs && active.pair === "isotonic") params.set("pair", active.pair);
      if (chosenRanking.bTieBreak) params.set("b-ties", bTieSelect.value);
      url.search = params.toString();
      url.hash = zh ? "zh" : "";
      publicLink.href = url.href;
      publicDownload.href = study.csv.href;
      publicDownload.download = study.filename;
    }
    paintNotice();
  }

  // Keep refresh and address-bar sharing in sync with the public comparison.
  // Private filenames, column selections and local budgets never enter the URL.
  function syncPublicAddress() {
    if (publicLinks.hidden || location.href === publicLink.href) return;
    if (location.protocol !== "https:" && location.protocol !== "http:") return;
    try {
      history.replaceState(history.state, "", publicLink.href);
    } catch (error) {
      // Some embedded pages restrict history. The explicit share link still works.
      if (error.name !== "SecurityError") throw error;
    }
  }

  function displayLanguage() {
    locale = location.hash === "#zh" ? "zh-CN" : "en";
    const text = copy[locale];
    document.documentElement.lang = locale;
    document.title = `${text.title} · CreditVintage`;
    $("lang-en").setAttribute("aria-current", String(locale === "en"));
    $("lang-zh").setAttribute("aria-current", String(locale === "zh-CN"));
    $("results").setAttribute("aria-label", text.results);
    for (const element of document.querySelectorAll("[data-copy]")) {
      element.textContent = text[element.dataset.copy];
    }
    paintMapping();
    paintVerification();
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

  function openMapping(source, previous) {
    mapping = source;
    const { table } = source;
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
    // A new upload should never reveal its IDs just because a previous list was open.
    changes.open = false;
    changeList.value = "a";
    active = { prepared, ...source };
    retryStudy = undefined;
    editMapping.hidden = !active.table;
    slots = validSlots(initialSlots, prepared.size) ? initialSlots : Math.ceil(prepared.size / 10);
    notice = undefined;
    render();
    syncPublicAddress();
  }

  async function csvFingerprint(bytes) {
    const crypto = globalThis.crypto?.subtle;
    if (!crypto) return undefined;
    try {
      const hash = await crypto.digest("SHA-256", bytes);
      return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
    } catch {
      return undefined;
    }
  }

  const synthetic = scoreCompare.prepare(example);
  const syntheticFingerprint = csvFingerprint(new TextEncoder().encode(example));

  function resetExample() {
    pendingLoad += 1;
    setSource(synthetic, { kind: "synthetic", filename: "creditvintage-example.csv" }, 3);
  }

  function prepareUnemployment(table) {
    return Object.fromEntries(Object.entries(unemploymentPairs).map(([pair, scores]) => {
      const headers = ["record_id", "chargeoff_24m", ...scores];
      const columns = headers.map((header) => table.names.indexOf(header));
      return [pair, scoreCompare.prepareTable(table, columns)];
    }));
  }

  async function openSource(read, source, initialSlots) {
    const { kind, filename, pair } = source;
    const currentLoad = ++pendingLoad;
    closeMapping();
    const isPublicStudy = publicStudies.has(kind);
    retryStudy = isPublicStudy ? { kind, initialSlots, pair, load: currentLoad } : undefined;
    notice = { key: "loading" };
    paintNotice();
    let table;
    let csvSha256;
    try {
      const bytes = await read();
      if (currentLoad !== pendingLoad) return;
      csvSha256 = await csvFingerprint(bytes);
      if (currentLoad !== pendingLoad) return;
      table = scoreCompare.readTable(new TextDecoder().decode(bytes));
      const pairs = kind === "sba-unemployment" ? prepareUnemployment(table) : undefined;
      const prepared = pairs ? pairs[pair] : scoreCompare.prepareTable(table);
      const mappingTable = kind === "upload" ? table : undefined;
      setSource(prepared, { ...source, table: mappingTable, pairs, csvSha256 }, initialSlots);
    } catch (error) {
      if (currentLoad !== pendingLoad) return;
      if (
        kind === "upload" && error instanceof scoreCompare.InputError &&
        error.code === "headers" && table?.names.length >= 4 && table.records.length
      ) {
        openMapping({ table, filename, csvSha256 });
        return;
      }
      notice = error instanceof scoreCompare.InputError
        ? { input: error, error: true }
        : { key: isPublicStudy ? "unavailable" : "fileError", error: true };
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

  function loadStudy(kind, initialSlots, pair = "logistic") {
    const study = publicStudies.get(kind);
    return openSource(async () => {
      const response = await fetch(study.csv);
      if (!response.ok) throw new Error("The published scores are unavailable.");
      return response.arrayBuffer();
    }, { kind, filename: study.filename, pair }, initialSlots);
  }

  function loadStudyFromButton(kind) {
    const request = retryStudy;
    if (request?.kind === kind && request.load === pendingLoad) {
      loadStudy(kind, request.initialSlots, request.pair);
      return;
    }
    loadStudy(kind);
  }

  $("load-sba").addEventListener("click", () => loadStudyFromButton("sba"));
  $("load-unemployment").addEventListener("click", () => loadStudyFromButton("sba-unemployment"));
  pairSelect.addEventListener("change", () => {
    if (!active.pairs) return;
    pendingLoad += 1;
    active.pair = pairSelect.value;
    active.prepared = active.pairs[active.pair];
    notice = undefined;
    render();
    syncPublicAddress();
  });
  $("load-example").addEventListener("click", resetExample);
  upload.addEventListener("change", () => {
    const file = upload.files[0];
    if (!file) return;
    upload.value = "";
    openSource(() => file.arrayBuffer(), { kind: "upload", filename: file.name });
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
    const { table, filename, csvSha256 } = active;
    openMapping({ table, filename, csvSha256 }, active.prepared.columns);
  });
  numberInput.addEventListener("change", () => {
    setBudget(numberInput.valueAsNumber);
    syncPublicAddress();
  });
  range.addEventListener("input", () => setBudget(range.valueAsNumber));
  // Commit the URL once at the end of a drag.
  range.addEventListener("change", syncPublicAddress);
  bTieSelect.addEventListener("change", () => {
    render();
    syncPublicAddress();
  });
  $("download-example").addEventListener("click", () => {
    saveFile("creditvintage-example.csv", example, "text/csv;charset=utf-8");
  });
  $("download-results").addEventListener("click", async () => {
    const input = { kind: active.kind, filename: active.filename };
    const study = publicStudies.get(active.kind);
    if (study) input.source = study.csv.href;
    const evidence = scoreCompare.exportComparison(currentRanking(), slots, input);
    const csvSha256 = input.kind === "synthetic" ? await syntheticFingerprint : active.csvSha256;
    if (csvSha256) input.csvSha256 = csvSha256;
    const pair = input.kind === "sba-unemployment" ? active.pair : null;
    const tieBreak = bTieSelect.value === "score-a" ? "score-a-ties" : null;
    const publicName = [input.kind, pair, evidence.slots, tieBreak].filter(Boolean).join("-");
    const filename = study ? `creditvintage-${publicName}-comparison.json` : "creditvintage-comparison.json";
    saveFile(filename, JSON.stringify(evidence, null, 2) + "\n", "application/json");
  });
  verifyForm.addEventListener("change", () => {
    verification = undefined;
    paintVerification();
  });
  verifyForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const [csvFile, jsonFile] = [verifyCsv.files[0], verifyJson.files[0]];
    if (!csvFile || !jsonFile) return;
    for (const control of verifyForm.elements) control.disabled = true;
    verification = { loading: true };
    paintVerification();
    try {
      const [bytes, json] = await Promise.all([csvFile.arrayBuffer(), jsonFile.text()]);
      const receipt = JSON.parse(json);
      const digest = receipt?.input?.csvSha256 === undefined ? undefined : await csvFingerprint(bytes);
      const result = scoreCompare.verifyComparison(new TextDecoder().decode(bytes), receipt, digest);
      verification = { result };
    } catch (error) {
      if (error instanceof scoreCompare.InputError) {
        verification = { input: error };
      } else if (error instanceof scoreCompare.ReplayError) {
        verification = { error: error.code, field: error.field };
      } else {
        verification = { error: error instanceof SyntaxError ? "json" : "file" };
      }
    } finally {
      for (const control of verifyForm.elements) control.disabled = false;
      paintVerification();
    }
  });
  window.addEventListener("hashchange", displayLanguage);

  active = { prepared: synthetic, kind: "synthetic", filename: "creditvintage-example.csv" };
  slots = 3;
  const scenario = new URLSearchParams(location.search);
  const kind = scenario.get("example");
  if (publicStudies.has(kind) && scenario.get("b-ties") === "score-a") bTieSelect.value = "score-a";
  displayLanguage();
  $("workspace").hidden = false;
  if (publicStudies.has(kind)) {
    const requested = scenario.get("slots") ?? "";
    const pair = scenario.get("pair") === "isotonic" ? "isotonic" : "logistic";
    loadStudy(kind, /^[1-9]\d*$/.test(requested) ? Number(requested) : undefined, pair);
  }
})();
