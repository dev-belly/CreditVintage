"use strict";

const scoreCompare = (() => {
  class InputError extends Error {
    constructor(code, row = null) {
      super(code);
      this.code = code;
      this.row = row;
    }
  }

  class ReplayError extends Error {
    constructor(code, field = null) {
      super(field ? `${code} (${field})` : code);
      this.code = code;
      this.field = field;
    }
  }

  const comparisonSchema = "creditvintage-score-comparison-v1";
  const schemas = {
    generic: ["record_id", "outcome", "score_a", "score_b"],
    sba: ["record_id", "chargeoff_24m", "logistic", "isotonic"],
  };

  function csvRecords(source) {
    const records = [];
    let fields = [];
    let field = "";
    let mode = "start";
    let line = 1;
    let startLine = 1;
    const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

    function finishField() {
      fields.push(field);
      field = "";
      mode = "start";
    }

    function finishRecord() {
      finishField();
      if (fields.length > 1 || fields[0].trim()) {
        records.push({ fields, line: startLine });
      }
      fields = [];
    }

    for (const character of text) {
      if (mode === "quoted") {
        if (character === '"') {
          mode = "closed";
        } else {
          field += character;
          if (character === "\n") line += 1;
        }
        continue;
      }
      if (mode === "closed" && character === '"') {
        field += '"';
        mode = "quoted";
        continue;
      }
      if (character === ",") {
        finishField();
      } else if (character === "\n") {
        finishRecord();
        line += 1;
        startLine = line;
      } else if (character === '"' && mode === "start") {
        mode = "quoted";
      } else if (character === '"' || mode === "closed") {
        throw new InputError("csv", line);
      } else {
        field += character;
        mode = "plain";
      }
    }
    if (mode === "quoted") throw new InputError("csv", startLine);
    finishRecord();
    return records;
  }

  function probability(raw, line) {
    const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
    if (!decimal.test(raw)) throw new InputError("probability", line);
    const value = Number(raw);
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new InputError("probability", line);
    }
    // Decimal inputs outside [0, 1] can round to an endpoint in binary64.
    if (value === 0 && raw.startsWith("-") && /[1-9]/.test(raw.split(/[eE]/, 1)[0])) {
      throw new InputError("probability", line);
    }
    if (value === 1) {
      const [mantissa, exponent = "0"] = raw.replace(/^\+/, "").split(/[eE]/);
      const [whole, fraction = ""] = mantissa.split(".");
      const digits = (whole + fraction).replace(/^0+/, "");
      const integerDigits = digits.length + Number(exponent) - fraction.length;
      if (integerDigits > 1 || (integerDigits === 1 && !/^10*$/.test(digits))) {
        throw new InputError("probability", line);
      }
    }
    return value;
  }

  function readTable(source) {
    const [header, ...records] = csvRecords(source);
    if (!header) throw new InputError("empty");
    return { names: header.fields.map((value) => value.trim()), line: header.line, records };
  }

  function parse(table, selection) {
    const { names, records } = table;
    let format = "mapped";
    let columns = selection;
    if (columns === undefined) {
      const normalized = names.map((name) => name.toLowerCase());
      format = Object.keys(schemas).find((key) => (
        schemas[key].every((name) => normalized.includes(name))
      ));
      if (!format || new Set(normalized).size !== names.length || normalized.includes("")) {
        throw new InputError("headers", table.line);
      }
      columns = schemas[format].map((name) => normalized.indexOf(name));
    } else if (
      columns.length !== schemas.generic.length ||
      new Set(columns).size !== columns.length ||
      columns.some((index) => !Number.isInteger(index) || index < 0 || index >= names.length)
    ) {
      throw new InputError("mapping");
    }
    if (!records.length) throw new InputError("empty");
    const ids = new Set();
    const rows = records.map(({ fields, line }) => {
      if (fields.length !== names.length) throw new InputError("columns", line);
      const [id, outcome, a, b] = columns.map((index) => fields[index].trim());
      if (!id) throw new InputError("missingId", line);
      if (ids.has(id)) throw new InputError("duplicateId", line);
      if (outcome !== "0" && outcome !== "1") throw new InputError("outcome", line);
      ids.add(id);
      return { id, outcome: Number(outcome), a: probability(a, line), b: probability(b, line) };
    });
    const sourceColumns = format === "mapped" ? Object.fromEntries(
      schemas.generic.map((role, index) => [role, {
        header: names[columns[index]],
        column: columns[index] + 1,
      }]),
    ) : undefined;
    return { format, rows, columns, sourceColumns };
  }

  function rank(rows, key, secondary) {
    const ordered = [...rows].sort((left, right) => {
      const byScore = right[key] - left[key];
      if (byScore) return byScore;
      const bySecondary = secondary ? right[secondary] - left[secondary] : 0;
      if (bySecondary) return bySecondary;
      if (left.id === right.id) return 0;
      return left.id < right.id ? -1 : 1;
    });
    const cumulative = new Uint32Array(ordered.length + 1);
    let error = 0;
    ordered.forEach((row, i) => {
      cumulative[i + 1] = cumulative[i] + row.outcome;
      error += (row[key] - row.outcome) ** 2;
    });
    return { ordered, cumulative, brier: error / ordered.length };
  }

  function overlapPrefixes(a, b) {
    const overlap = new Uint32Array(a.ordered.length + 1);
    const sharedEvents = new Uint32Array(overlap.length);
    const otherRank = { a: new Uint32Array(overlap.length), b: new Uint32Array(overlap.length) };
    const bPositions = new Map(b.ordered.map((row, index) => [row.id, index + 1]));
    a.ordered.forEach((row, index) => {
      // A record enters both lists at the later of its two positions.
      const aRank = index + 1;
      const bRank = bPositions.get(row.id);
      otherRank.a[aRank] = bRank;
      otherRank.b[bRank] = aRank;
      const entry = Math.max(aRank, bRank);
      overlap[entry] += 1;
      sharedEvents[entry] += row.outcome;
    });
    for (let slots = 1; slots < overlap.length; slots += 1) {
      overlap[slots] += overlap[slots - 1];
      sharedEvents[slots] += sharedEvents[slots - 1];
    }
    return { overlap, sharedEvents, otherRank };
  }

  function prepareTable(table, selection) {
    const { format, rows, columns, sourceColumns } = parse(table, selection);
    const a = rank(rows, "a");
    const b = rank(rows, "b");
    const prefixes = overlapPrefixes(a, b);
    return { format, columns, sourceColumns, size: rows.length, events: a.cumulative[rows.length], a, b, ...prefixes };
  }

  function withScoreATieBreak(prepared) {
    const { a } = prepared;
    // Changing the queue order leaves the probabilities and the cohort Brier score intact.
    const b = { ...rank(a.ordered, "b", "a"), brier: prepared.b.brier };
    return { ...prepared, b, ...overlapPrefixes(a, b), bTieBreak: "score_a" };
  }

  function prepare(source) {
    return prepareTable(readTable(source));
  }

  function firstMatchingIndex(rows, matches) {
    let low = 0;
    let high = rows.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (matches(rows[middle])) {
        high = middle;
      } else {
        low = middle + 1;
      }
    }
    return low;
  }

  function auditCutoff(model, key, slots) {
    const { ordered, cumulative } = model;
    const score = ordered[slots - 1][key];
    const start = firstMatchingIndex(ordered, (row) => row[key] <= score);
    const end = firstMatchingIndex(ordered, (row) => row[key] < score);
    const higherScoreOutcomes = cumulative[start];
    const equalScoreRecords = end - start;
    const equalScoreOutcomes = cumulative[end] - higherScoreOutcomes;
    const equalScoreSlots = slots - start;
    // Higher scores are always selected; only membership within this score can vary.
    return {
      score,
      higherScoreRecords: start,
      higherScoreOutcomes,
      equalScoreRecords,
      equalScoreOutcomes,
      equalScoreSlots,
      minimumCaptured: higherScoreOutcomes + Math.max(
        0, equalScoreSlots - (equalScoreRecords - equalScoreOutcomes),
      ),
      maximumCaptured: higherScoreOutcomes + Math.min(equalScoreSlots, equalScoreOutcomes),
    };
  }

  function validateBudget(prepared, slots) {
    if (!Number.isInteger(slots) || slots < 1 || slots > prepared.size) {
      throw new RangeError("Review slots must be an integer within the cohort size.");
    }
  }

  function compare(prepared, slots) {
    validateBudget(prepared, slots);
    function metrics(model) {
      const captured = model.cumulative[slots];
      return {
        captured,
        precision: captured / slots,
        captureRate: prepared.events ? captured / prepared.events : null,
        brier: model.brier,
      };
    }
    const inBoth = prepared.overlap[slots];
    return {
      rows: prepared.size,
      events: prepared.events,
      slots,
      inBoth,
      onlyA: slots - inBoth,
      onlyB: slots - inBoth,
      a: metrics(prepared.a),
      b: metrics(prepared.b),
      cutoffAudit: {
        a: auditCutoff(prepared.a, "a", slots),
        b: auditCutoff(prepared.b, "b", slots),
      },
    };
  }

  // Keep the saved v1 comparison schema unchanged. These counts are derived
  // from the same ranked rows, including the chosen tie order.
  function outcomeBreakdown(prepared, slots) {
    validateBudget(prepared, slots);
    const both = prepared.sharedEvents[slots];
    const onlyA = prepared.a.cumulative[slots] - both;
    const onlyB = prepared.b.cumulative[slots] - both;
    return { both, onlyA, onlyB, net: onlyB - onlyA };
  }

  function differencePage(prepared, slots, key, offset, limit) {
    validateBudget(prepared, slots);
    if (key !== "a" && key !== "b") throw new RangeError("Unknown review list.");
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1) {
      throw new RangeError("Invalid page bounds.");
    }
    const rows = [];
    if (offset >= slots - prepared.overlap[slots]) return rows;
    let skipped = 0;
    for (let rank = 1; rank <= slots && rows.length < limit; rank += 1) {
      const other = prepared.otherRank[key][rank];
      if (other <= slots || skipped++ < offset) continue;
      const { id, outcome } = prepared[key].ordered[rank - 1];
      rows.push({ id, outcome, rankA: key === "a" ? rank : other, rankB: key === "b" ? rank : other });
    }
    return rows;
  }

  function exportComparison(prepared, slots, input) {
    return {
      schema: comparisonSchema,
      input,
      inputColumns: prepared.sourceColumns
        ? Object.values(prepared.sourceColumns).map(({ header }) => header)
        : [...schemas[prepared.format]],
      ...(prepared.sourceColumns && { sourceColumns: prepared.sourceColumns }),
      ...(prepared.bTieBreak && { bTieBreak: prepared.bTieBreak }),
      ranking: prepared.bTieBreak
        ? "Descending probability. Score B ties use descending Score A. Final ties use ascending record ID."
        : "Descending probability, then ascending record ID",
      ...compare(prepared, slots),
      selectedIds: {
        a: prepared.a.ordered.slice(0, slots).map((row) => row.id),
        b: prepared.b.ordered.slice(0, slots).map((row) => row.id),
      },
    };
  }

  function checkField(expected, actual, field) {
    if (expected === actual) return;
    if (Array.isArray(expected) && Array.isArray(actual) && expected.length === actual.length) {
      expected.forEach((value, index) => checkField(value, actual[index], `${field}[${index}]`));
      return;
    }
    if (expected && typeof expected === "object" && !Array.isArray(expected) &&
        actual && typeof actual === "object" && !Array.isArray(actual)) {
      for (const [key, value] of Object.entries(expected)) {
        checkField(value, actual[key], `${field}.${key}`);
      }
      return;
    }
    // Engines may round squared errors differently before aggregating the Brier score.
    if ((field === "a.brier" || field === "b.brier") && typeof actual === "number" &&
        actual >= 0 && actual <= 1 && Math.abs(expected - actual) <= 1e-12) return;
    throw new ReplayError("mismatch", field);
  }

  function verifyComparison(csv, receipt, csvSha256) {
    if (receipt?.schema !== comparisonSchema) throw new ReplayError("schema");
    const scoreATieBreak = Object.hasOwn(receipt, "bTieBreak");
    if (scoreATieBreak && receipt.bTieBreak !== "score_a") {
      throw new ReplayError("mismatch", "bTieBreak");
    }
    const fingerprint = receipt.input?.csvSha256;
    const hasFingerprint = fingerprint !== undefined;
    if (hasFingerprint) {
      if (typeof fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(fingerprint)) {
        throw new ReplayError("mismatch", "input.csvSha256");
      }
      if (!csvSha256) throw new ReplayError("digestUnavailable");
      if (fingerprint !== csvSha256) throw new ReplayError("fingerprint");
    }

    const table = readTable(csv);
    const selection = Object.hasOwn(receipt, "sourceColumns")
      ? schemas.generic.map((role) => {
        const source = receipt.sourceColumns?.[role];
        const column = source?.column;
        if (!Number.isInteger(column) || column < 1 || column > table.names.length ||
            source.header !== table.names[column - 1]) {
          throw new ReplayError("mismatch", `sourceColumns.${role}`);
        }
        return column - 1;
      })
      : undefined;
    const base = prepareTable(table, selection);
    const prepared = scoreATieBreak ? withScoreATieBreak(base) : base;
    const { slots } = receipt;
    if (!Number.isInteger(slots) || slots < 1 || slots > prepared.size) {
      throw new ReplayError("budget");
    }
    const { input, cutoffAudit, ...result } = exportComparison(prepared, slots);
    const hasCutoffAudit = Object.hasOwn(receipt, "cutoffAudit");
    if (hasFingerprint || hasCutoffAudit) checkField(cutoffAudit, receipt.cutoffAudit, "cutoffAudit");
    for (const [field, value] of Object.entries(result)) {
      checkField(value, receipt[field], field);
    }
    return { rows: prepared.size, slots, cutoffAudit: hasCutoffAudit, csvSha256Verified: hasFingerprint };
  }

  return {
    InputError, ReplayError, prepare, readTable, prepareTable, withScoreATieBreak,
    compare, outcomeBreakdown, differencePage, exportComparison, verifyComparison,
  };
})();

if (typeof module === "object" && module.exports) module.exports = scoreCompare;
