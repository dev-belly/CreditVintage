"use strict";

const assert = require("node:assert/strict");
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

test("defines precision with no events and leaves capture undefined", () => {
  const prepared = engine.prepare("record_id,chargeoff_24m,logistic,isotonic\ny,0,0.4,0.25\n");
  assert.equal(prepared.format, "sba");
  assert.equal(engine.compare(prepared, 1).a.precision, 0);
  assert.equal(engine.compare(prepared, 1).a.captureRate, null);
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
