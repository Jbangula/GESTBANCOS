import assert from "node:assert/strict";
import test from "node:test";
import { canDeleteOwnAccount } from "./account-deletion-policy.ts";

test("agentes não podem eliminar a própria conta", () => {
  assert.equal(canDeleteOwnAccount("agente"), false);
});

test("administradores e supervisores mantêm a possibilidade actual", () => {
  assert.equal(canDeleteOwnAccount("admin"), true);
  assert.equal(canDeleteOwnAccount("supervisor"), true);
});
