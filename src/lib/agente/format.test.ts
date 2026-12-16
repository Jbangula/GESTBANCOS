import assert from "node:assert/strict";
import test from "node:test";
import { formatNumericInput, parseMoneyInput } from "./format.ts";

const group = "\u202f";

test("groups integer digits in sets of three while typing", () => {
  assert.equal(formatNumericInput("1234567"), `1${group}234${group}567`);
  assert.equal(formatNumericInput("1234"), `1${group}234`);
  assert.equal(formatNumericInput("12"), "12");
});

test("keeps decimal commas and incomplete decimal input", () => {
  assert.equal(formatNumericInput("1234567,89"), `1${group}234${group}567,89`);
  assert.equal(formatNumericInput("1234,"), `1${group}234,`);
  assert.equal(formatNumericInput("1234.56"), `1${group}234,56`);
});

test("accepts accounting-style grouped input and parses it as the same amount", () => {
  const formatted = formatNumericInput("1234567,89");
  assert.equal(parseMoneyInput(formatted), 1234567.89);
  assert.equal(parseMoneyInput(`1${group}234`), 1234);
  assert.equal(parseMoneyInput("1.234,56"), 1234.56);
});

test("groups integer-only quantities and strips decimal punctuation", () => {
  assert.equal(formatNumericInput("1234567", false), `1${group}234${group}567`);
  assert.equal(formatNumericInput("12,34", false), `1${group}234`);
});

test("preserves negative values and ignores non-numeric input", () => {
  assert.equal(formatNumericInput("-1234567,5"), `-1${group}234${group}567,5`);
  assert.equal(formatNumericInput("abc 1234 xyz"), `1${group}234`);
});
