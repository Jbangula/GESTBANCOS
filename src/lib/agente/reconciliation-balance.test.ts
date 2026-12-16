import assert from "node:assert/strict";
import test from "node:test";
import {
  reconciliationBalanceStatus,
  reconciliationDifference,
} from "./reconciliation-balance.ts";

test("reconciliation difference is final balance minus initial balance", () => {
  assert.equal(reconciliationDifference(100, 125), 25);
  assert.equal(reconciliationDifference(100, 75), -25);
  assert.equal(reconciliationDifference(100, 100), 0);
});

test("reconciliation status distinguishes positive, negative and balanced", () => {
  assert.equal(reconciliationBalanceStatus(10), "positive");
  assert.equal(reconciliationBalanceStatus(-10), "negative");
  assert.equal(reconciliationBalanceStatus(0), "balanced");
});

test("reconciliation difference rounds to cents", () => {
  assert.equal(reconciliationDifference(10, 10.126), 0.13);
  assert.equal(reconciliationDifference(10, 10.124), 0.12);
});
