import { test } from "node:test";
import assert from "node:assert/strict";
import { Guard, xlmToStroops, stroopsToXlm } from "../src/guard.js";

const MERCHANT = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const STRANGER = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";

function guard() {
  return new Guard({ perTxCapXlm: "5", dailyCapXlm: "12", allowlist: [MERCHANT] });
}

test("amount conversion is exact", () => {
  assert.equal(xlmToStroops("1"), 10_000_000n);
  assert.equal(xlmToStroops("0.0000001"), 1n);
  assert.equal(xlmToStroops("2.5"), 25_000_000n);
  assert.equal(stroopsToXlm(25_000_000n), "2.5");
  assert.throws(() => xlmToStroops("1.00000001"));
  assert.throws(() => xlmToStroops("-3"));
});

test("small payment to allowlisted merchant is allowed", () => {
  const r = guard().evaluate({ to: MERCHANT, amountXlm: "2" });
  assert.equal(r.decision, "allow");
  assert.deepEqual(r.reasons, []);
});

test("over per-transaction cap is held", () => {
  const r = guard().evaluate({ to: MERCHANT, amountXlm: "50" });
  assert.equal(r.decision, "hold");
  assert.ok(r.reasons.includes("over-per-transaction-cap"));
});

test("unknown recipient is held even for a tiny amount", () => {
  const r = guard().evaluate({ to: STRANGER, amountXlm: "0.1" });
  assert.equal(r.decision, "hold");
  assert.ok(r.reasons.includes("recipient-not-allowlisted"));
});

test("daily cap accumulates across payments", () => {
  const g = guard();
  for (let i = 0; i < 2; i++) {
    const r = g.evaluate({ to: MERCHANT, amountXlm: "5" });
    assert.equal(r.decision, "allow");
    g.recordSpend(r.amountStroops);
  }
  const third = g.evaluate({ to: MERCHANT, amountXlm: "5" });
  assert.equal(third.decision, "hold");
  assert.ok(third.reasons.includes("over-daily-cap"));
});

test("daily spend resets on a new UTC day", () => {
  const g = guard();
  const day1 = new Date("2026-12-21T23:00:00Z");
  const r = g.evaluate({ to: MERCHANT, amountXlm: "5" }, day1);
  g.recordSpend(r.amountStroops, day1);
  g.recordSpend(r.amountStroops, day1);
  const day2 = new Date("2026-12-22T01:00:00Z");
  assert.equal(g.evaluate({ to: MERCHANT, amountXlm: "5" }, day2).decision, "allow");
});
