#!/usr/bin/env node
"use strict";

const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { InputError, ReplayError, verifyComparison } = require("../docs/score-compare/compare.js");

const files = process.argv.slice(2);
if (files.length !== 2) {
  console.error("Usage: node scripts/verify_score_comparison.cjs SCORES.csv COMPARISON.json");
  process.exitCode = 2;
} else {
  try {
    const [scores, comparison] = files.map((path) => readFileSync(path));
    const decoder = new TextDecoder();
    const receipt = JSON.parse(decoder.decode(comparison));
    const digest = createHash("sha256").update(scores).digest("hex");
    const result = verifyComparison(decoder.decode(scores), receipt, digest);
    console.log(JSON.stringify({ status: "verified", ...result }));
  } catch (error) {
    if (error instanceof InputError) {
      const location = error.row ? ` at CSV line ${error.row}` : "";
      console.error(`Invalid CSV${location}: ${error.code}`);
    } else if (error instanceof SyntaxError) {
      console.error("Invalid comparison JSON.");
    } else if (error instanceof ReplayError) {
      const messages = {
        schema: "Choose a CreditVintage comparison JSON export.",
        budget: "The saved review budget is outside this CSV's cohort size.",
        fingerprint: "The CSV SHA-256 differs from the one saved in the comparison.",
      };
      console.error(messages[error.code] ?? `The comparison differs at ${error.field}.`);
    } else if (error.code) {
      console.error(`Could not read the CSV or JSON file (${error.code}).`);
    } else {
      throw error;
    }
    process.exitCode = 1;
  }
}
