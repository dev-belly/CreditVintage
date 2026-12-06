"use strict";

const scoreCompare = (() => {
  class InputError extends Error {
    constructor(code, row = null) {
      super(code);
      this.code = code;
      this.row = row;
    }
  }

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

  function rank(rows, key) {
    const ordered = [...rows].sort((left, right) => {
      const byScore = right[key] - left[key];
      if (byScore) return byScore;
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

  function prepareTable(table, selection) {
    const { format, rows, columns, sourceColumns } = parse(table, selection);
    const a = rank(rows, "a");
    const b = rank(rows, "b");
    const overlap = new Uint32Array(rows.length + 1);
    const bPositions = new Map(b.ordered.map((row, index) => [row.id, index + 1]));
    a.ordered.forEach((row, index) => {
      // A record enters both lists at the later of its two positions.
      overlap[Math.max(index + 1, bPositions.get(row.id))] += 1;
    });
    for (let slots = 1; slots <= rows.length; slots += 1) {
      overlap[slots] += overlap[slots - 1];
    }
    return { format, columns, sourceColumns, size: rows.length, events: a.cumulative[rows.length], a, b, overlap };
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

  function compare(prepared, slots) {
    if (!Number.isInteger(slots) || slots < 1 || slots > prepared.size) {
      throw new RangeError("Review slots must be an integer within the cohort size.");
    }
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

  function exportComparison(prepared, slots, input) {
    return {
      schema: "creditvintage-score-comparison-v1",
      input,
      inputColumns: prepared.sourceColumns
        ? Object.values(prepared.sourceColumns).map(({ header }) => header)
        : [...schemas[prepared.format]],
      ...(prepared.sourceColumns && { sourceColumns: prepared.sourceColumns }),
      ranking: "Descending probability, then ascending record ID",
      ...compare(prepared, slots),
      selectedIds: {
        a: prepared.a.ordered.slice(0, slots).map((row) => row.id),
        b: prepared.b.ordered.slice(0, slots).map((row) => row.id),
      },
    };
  }

  return { InputError, prepare, readTable, prepareTable, compare, exportComparison };
})();

if (typeof module === "object" && module.exports) module.exports = scoreCompare;
