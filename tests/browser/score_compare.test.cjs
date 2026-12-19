"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const test = require("node:test");
const engine = require("../../docs/score-compare/compare.js");

const header = "record_id,outcome,score_a,score_b\n";

test("ranks scores first and IDs second, including quoted and multiline IDs", () => {
  const prepared = engine.prepare(
    '\uFEFFRECORD_ID,Outcome,Score_A,Score_B,unused\r\n' +
    'z,1,0.8,0.1,extra\r\n' +
    '"a, ""one""",0,+8e-1,.9,extra\r\n' +
    '"b\r\ntwo",1,0.3,0.8,extra\r\n',
  );
  const audit = engine.exportComparison(prepared, 1, { kind: "upload" });
  assert.deepEqual(audit.selectedIds, { a: ['a, "one"'], b: ['a, "one"'] });
  assert.deepEqual(engine.exportComparison(prepared, 2).selectedIds.b, ['a, "one"', 'b\ntwo']);
  assert.equal(audit.a.captured, 0);
  assert.equal(audit.events, 2);
});

test("uses distinct capture and precision denominators and retains the cohort Brier score", () => {
  const prepared = engine.prepare(header + "x,1,.9,.4\ny,0,.8,.1\nz,1,.3,.8\n");
  const result = engine.compare(prepared, 1);
  assert.equal(result.a.precision, 1);
  assert.equal(result.a.captureRate, 0.5);
  assert.equal(result.b.captureRate, 0.5);
  assert.equal(result.inBoth, 0);
  assert.ok(Math.abs(result.a.brier - (0.01 + 0.64 + 0.49) / 3) < 1e-15);
  assert.equal(engine.compare(prepared, 3).a.brier, result.a.brier);
  assert.deepEqual(engine.exportComparison(prepared, 2).selectedIds, {
    a: ["x", "y"], b: ["z", "x"],
  });
  assert.equal(engine.compare(prepared, 2).inBoth, 1);
});

test("overlap prefixes match direct intersections at every review size", () => {
  const rows = Array.from({ length: 31 }, (_, i) => (
    `i-${String(i).padStart(2, "0")},${i % 2},${((i * 7) % 31) / 30},${((i * 19) % 31) / 30}`
  ));
  const cohort = engine.prepare(header + rows.join("\n"));
  for (let slots = 1; slots <= cohort.size; slots += 1) {
    const record = engine.exportComparison(cohort, slots);
    const right = new Set(record.selectedIds.b);
    assert.equal(record.inBoth, record.selectedIds.a.filter((id) => right.has(id)).length);
    assert.equal(record.onlyA + record.inBoth, slots);
    assert.equal(record.onlyB + record.inBoth, slots);
  }
});

test("cutoff bounds match every shortlist that respects score order", () => {
  const rows = [
    { id: "top", outcome: 1, a: 0.8000000001, b: 0.5 },
    { id: "a", outcome: 0, a: 0.8, b: 0.5 },
    { id: "b", outcome: 1, a: 0.8, b: 0.5 },
    { id: "c", outcome: 1, a: 0.8, b: 0.5 },
    { id: "bottom", outcome: 0, a: 0.7, b: 0.5 },
  ];
  const prepared = engine.prepare(header + rows.map(
    ({ id, outcome, a, b }) => [id, outcome, a, b].join(","),
  ).join("\n"));
  for (let slots = 1; slots <= rows.length; slots += 1) {
    const result = engine.compare(prepared, slots);
    for (const key of ["a", "b"]) {
      const captures = [];
      for (let mask = 1; mask < (1 << rows.length); mask += 1) {
        const selected = rows.filter((_, index) => mask & (1 << index));
        if (selected.length !== slots) continue;
        const remaining = rows.filter((_, index) => !(mask & (1 << index)));
        if (selected.some((row) => remaining.some((other) => other[key] > row[key]))) continue;
        captures.push(selected.reduce((total, row) => total + row.outcome, 0));
      }
      const audit = result.cutoffAudit[key];
      assert.equal(audit.minimumCaptured, Math.min(...captures));
      assert.equal(audit.maximumCaptured, Math.max(...captures));
      assert.ok(captures.includes(result[key].captured));
    }
  }
  const receipt = engine.exportComparison(prepared, 3);
  assert.deepEqual(receipt.selectedIds.a, ["top", "a", "b"]);
  assert.deepEqual(receipt.cutoffAudit.a, {
    score: 0.8,
    higherScoreRecords: 1,
    higherScoreOutcomes: 1,
    equalScoreRecords: 3,
    equalScoreOutcomes: 2,
    equalScoreSlots: 2,
    minimumCaptured: 2,
    maximumCaptured: 3,
  });
});

test("defines precision with no events and leaves capture undefined", () => {
  const prepared = engine.prepare("record_id,chargeoff_24m,logistic,isotonic\ny,0,0.4,0.25\n");
  assert.equal(prepared.format, "sba");
  assert.equal(engine.compare(prepared, 1).a.precision, 0);
  assert.equal(engine.compare(prepared, 1).a.captureRate, null);
  assert.equal(engine.compare(prepared, 1).cutoffAudit.a.minimumCaptured, 0);
  assert.equal(engine.compare(prepared, 1).cutoffAudit.a.maximumCaptured, 0);
  for (const slots of [0, -1, 1.5, 2, NaN]) {
    assert.throws(() => engine.compare(prepared, slots), RangeError);
  }
});

test("identifies invalid CSV fields by physical row", () => {
  const cases = [
    ["", "empty", null],
    [header, "empty", null],
    ["record_id,outcome,outcome,score_b\nx,0,.3,.4\n", "headers", 1],
    [header + '"unfinished,1,.1,.2', "csv", 2],
    [header + '"bad"tail,1,.1,.2\n', "csv", 2],
    [header + "x,0,.1\n", "columns", 2],
    [header + ",0,.3,.4\n", "missingId", 2],
    [header + "x,1,.3,.4\n\nx,0,.4,.3\n", "duplicateId", 4],
    [header + '"x\nnext",0,.3,.4\ny,2,.3,.4\n', "outcome", 4],
    [header + "x,1,,.2\n", "probability", 2],
    [header + "x,1,1.01,.2\n", "probability", 2],
    [header + "x,1,-.1,.2\n", "probability", 2],
    [header + "x,1,NaN,.2\n", "probability", 2],
    [header + "x,1,0x1,.2\n", "probability", 2],
  ];
  for (const [source, code, row] of cases) {
    assert.throws(() => engine.prepare(source), { code, row });
  }
});

test("checks decimal bounds before rounding can hide invalid probabilities", () => {
  for (const score of ["-1e-400", "1.00000000000000001", "100000000000000001e-17", ".10000000000000001E1"]) {
    assert.throws(() => engine.prepare(header + `x,0,0.2,${score}\n`), { code: "probability", row: 2 });
  }
  for (const score of ["-0.000e9", "+001.00", ".1E1", "100e-2", "0.99999999999999999"]) {
    assert.doesNotThrow(() => engine.prepare(header + `x,0,${score},0.2\n`));
  }
});

test("compares selected columns and keeps their original headers and positions", () => {
  const table = engine.readTable(
    '"Observed 24 months",Estimate,Loan Number,Ignored,Estimate\n' +
    '1,.9,L-1,notes,.1\n0,.2,L-2,,.8\n',
  );
  const prepared = engine.prepareTable(table, [2, 0, 1, 4]);
  const result = engine.exportComparison(prepared, 1);
  assert.deepEqual(result.inputColumns, ["Loan Number", "Observed 24 months", "Estimate", "Estimate"]);
  assert.deepEqual(result.sourceColumns, {
    record_id: { header: "Loan Number", column: 3 },
    outcome: { header: "Observed 24 months", column: 1 },
    score_a: { header: "Estimate", column: 2 },
    score_b: { header: "Estimate", column: 5 },
  });
  assert.deepEqual(result.selectedIds, { a: ["L-1"], b: ["L-2"] });
  assert.equal(result.a.captured, 1);
  assert.equal(result.b.captured, 0);
  assert.equal(engine.compare(engine.prepareTable(table, [2, 0, 4, 1]), 1).b.captured, 1);
});

test("validates manual mappings and points to invalid selected data rows", () => {
  const table = engine.readTable("Loan,Observed,Raw,Calibrated\nloan-1,0,.2,invalid\n");
  for (const selection of [[0, 1, 2, 2], [0, 1, 2, -1], [0, 1, 2, 4], [0, 1, 2]]) {
    assert.throws(() => engine.prepareTable(table, selection), { code: "mapping", row: null });
  }
  assert.throws(() => engine.prepareTable(table, [0, 1, 2, 3]), { code: "probability", row: 2 });
});

test("replays a mapped export using byte identity and original column positions", () => {
  const csv = "\uFEFFOutcome,Estimate,Loan,Estimate\r\n1,.9,甲,.2\r\n0,.8,乙,.8\r\n";
  const digest = (source) => createHash("sha256").update(source).digest("hex");
  const csvSha256 = digest(csv);
  const prepared = engine.prepareTable(engine.readTable(csv), [2, 0, 1, 3]);
  const receipt = engine.exportComparison(prepared, 1, { csvSha256 });
  assert.deepEqual(engine.verifyComparison(csv, receipt, csvSha256), {
    rows: 2, slots: 1, cutoffAudit: true, csvSha256Verified: true,
  });
  const normalized = csv.replaceAll("\r\n", "\n");
  assert.throws(() => engine.verifyComparison(normalized, receipt, digest(normalized)), {
    code: "fingerprint",
  });
  assert.throws(() => engine.verifyComparison(csv, receipt), { code: "digestUnavailable" });
  receipt.sourceColumns.score_b.column = 3;
  assert.throws(() => engine.verifyComparison(csv, receipt, csvSha256), {
    code: "mismatch", field: "sourceColumns.score_b",
  });
});

test("detects changes to an ordered queue, metrics or the cutoff bounds in a saved result", () => {
  const csv = header + "i,1,.8,.5\nj,0,.8,.5\nk,1,.8,.5\n";
  const receipt = engine.exportComparison(engine.prepare(csv), 2);
  for (const [field, edit] of [
    ["selectedIds.a[0]", (saved) => saved.selectedIds.a.reverse()],
    ["b.precision", (saved) => { saved.b.precision = 0; }],
    ["cutoffAudit.b.maximumCaptured", (saved) => { saved.cutoffAudit.b.maximumCaptured -= 1; }],
  ]) {
    const changed = structuredClone(receipt);
    edit(changed);
    assert.throws(() => engine.verifyComparison(csv, changed), { code: "mismatch", field });
  }
  const csvSha256 = createHash("sha256").update(csv).digest("hex");
  receipt.input = { csvSha256 };
  delete receipt.cutoffAudit;
  assert.throws(() => engine.verifyComparison(csv, receipt, csvSha256), {
    code: "mismatch", field: "cutoffAudit",
  });
});

test("replays older exports and reports when no cutoff audit or fingerprint was saved", () => {
  const csv = header + "x,0,.9,.1\n";
  const { cutoffAudit, ...receipt } = engine.exportComparison(engine.prepare(csv), 1);
  assert.deepEqual(engine.verifyComparison(csv, receipt), {
    rows: 1, slots: 1, cutoffAudit: false, csvSha256Verified: false,
  });
  assert.throws(() => engine.verifyComparison(csv, { ...receipt, slots: 2 }), { code: "budget" });
  assert.throws(() => engine.verifyComparison(csv, null), { code: "schema" });
});

test("uses Score A only within equal Score B values and replays the chosen order", () => {
  const csv = header + "a,0,.6,.9\nb,1,.8,.9\nc,0,.8,.9\nd,1,.95,.8\n";
  const prepared = engine.prepare(csv);
  const reranked = engine.withScoreATieBreak(prepared);
  const byId = engine.exportComparison(prepared, 1);
  const byScoreA = engine.exportComparison(reranked, 1);
  assert.deepEqual(byScoreA.selectedIds.a, byId.selectedIds.a);
  assert.deepEqual(byId.selectedIds.b, ["a"]);
  assert.deepEqual(engine.exportComparison(reranked, 4).selectedIds.b, ["b", "c", "a", "d"]);
  assert.equal(byScoreA.b.captured, 1);
  assert.equal(byScoreA.b.brier, byId.b.brier);
  assert.deepEqual(byScoreA.cutoffAudit, byId.cutoffAudit);
  assert.equal(byScoreA.bTieBreak, "score_a");
  assert.equal(byId.bTieBreak, undefined);
  assert.equal(engine.verifyComparison(csv, byScoreA).cutoffAudit, true);
  assert.throws(() => engine.verifyComparison(csv, { ...byScoreA, bTieBreak: "outcome" }), {
    code: "mismatch", field: "bTieBreak",
  });
  const { bTieBreak, ...withoutRule } = byScoreA;
  assert.throws(() => engine.verifyComparison(csv, withoutRule), {
    code: "mismatch", field: "ranking",
  });
});

test("switching lists reconciles every event and rank across budgets and tie orders", () => {
  const csv = Array.from({ length: 43 }, (_, i) => (
    `r${i},${Number(i % 3 === 0)},${(i * 7 % 19) / 19},${(i % 4) / 4}`
  ));
  const base = engine.prepare(header + csv.join("\n"));
  for (const ranking of [base, engine.withScoreATieBreak(base)]) {
    const a = ranking.a.ordered.map((row) => row.id);
    const b = ranking.b.ordered.map((row) => row.id);
    for (let slots = 1; slots <= ranking.size; slots++) {
      const receipt = engine.exportComparison(ranking, slots);
      const left = new Set(receipt.selectedIds.a);
      const right = new Set(receipt.selectedIds.b);
      const counts = { both: 0, onlyA: 0, onlyB: 0 };
      for (const { id, outcome } of ranking.a.ordered) {
        if (left.has(id) && right.has(id)) counts.both += outcome;
        else if (left.has(id)) counts.onlyA += outcome;
        else if (right.has(id)) counts.onlyB += outcome;
      }
      assert.deepEqual(engine.outcomeBreakdown(ranking, slots), {
        ...counts, net: receipt.b.captured - receipt.a.captured,
      });
      for (const key of ["a", "b"]) {
        const other = key === "a" ? right : left;
        const expected = ranking[key].ordered.slice(0, slots)
          .filter(({ id }) => !other.has(id))
          .map(({ id, outcome }) => ({ id, outcome, rankA: a.indexOf(id) + 1, rankB: b.indexOf(id) + 1 }));
        const pages = [];
        for (let offset = 0; offset < expected.length; offset += 3) {
          pages.push(...engine.differencePage(ranking, slots, key, offset, 3));
        }
        assert.deepEqual(pages, expected);
        assert.deepEqual(engine.differencePage(ranking, slots, key, expected.length, 3), []);
      }
    }
  }
});

test("equal event totals can hide a complete change of membership", () => {
  const ranking = engine.prepare(header + '"<a>,1",1,.9,.1\nb,1,.1,.9');
  assert.deepEqual(engine.outcomeBreakdown(ranking, 1), { both: 0, onlyA: 1, onlyB: 1, net: 0 });
  assert.deepEqual(engine.differencePage(ranking, 1, "a", 0, 10), [
    { id: "<a>,1", outcome: 1, rankA: 1, rankB: 2 },
  ]);
  assert.throws(() => engine.outcomeBreakdown(ranking, 3), RangeError);
  assert.throws(() => engine.differencePage(ranking, 1, "c", 0, 10), RangeError);
  assert.throws(() => engine.differencePage(ranking, 1, "a", -1, 10), RangeError);
  assert.throws(() => engine.differencePage(ranking, 1, "b", 0, 0), RangeError);
});
