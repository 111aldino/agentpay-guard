// AgentPay Guard — pure spending-policy engine.
// All amounts are integer stroops (1 XLM = 10_000_000 stroops) as BigInt,
// so caps are exact and never suffer float rounding.

export const STROOPS_PER_XLM = 10_000_000n;

export function xlmToStroops(xlm) {
  const s = String(xlm).trim();
  if (!/^\d+(\.\d{1,7})?$/.test(s)) throw new Error(`invalid XLM amount: ${xlm}`);
  const [whole, frac = ""] = s.split(".");
  return BigInt(whole) * STROOPS_PER_XLM + BigInt(frac.padEnd(7, "0"));
}

export function stroopsToXlm(stroops) {
  const v = BigInt(stroops);
  const whole = v / STROOPS_PER_XLM;
  const frac = (v % STROOPS_PER_XLM).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

export class Guard {
  /**
   * @param {object} policy
   * @param {string} policy.perTxCapXlm   max single payment the agent may send alone
   * @param {string} policy.dailyCapXlm   max total per UTC day the agent may send alone
   * @param {string[]} policy.allowlist   Stellar public keys the agent may pay without asking
   */
  constructor(policy) {
    this.perTxCap = xlmToStroops(policy.perTxCapXlm);
    this.dailyCap = xlmToStroops(policy.dailyCapXlm);
    this.allowlist = new Set(policy.allowlist ?? []);
    this.spentToday = 0n;
    this.dayKey = utcDayKey(new Date());
  }

  #rollDay(now) {
    const key = utcDayKey(now);
    if (key !== this.dayKey) {
      this.dayKey = key;
      this.spentToday = 0n;
    }
  }

  /**
   * Decide what happens to a payment the agent wants to make.
   * Returns { decision: "allow" | "hold", reasons: string[] }.
   * "hold" never sends money; a human must approve it first.
   */
  evaluate({ to, amountXlm }, now = new Date()) {
    this.#rollDay(now);
    const amount = xlmToStroops(amountXlm);
    const reasons = [];
    if (amount <= 0n) reasons.push("non-positive-amount");
    if (!this.allowlist.has(to)) reasons.push("recipient-not-allowlisted");
    if (amount > this.perTxCap) reasons.push("over-per-transaction-cap");
    if (this.spentToday + amount > this.dailyCap) reasons.push("over-daily-cap");
    return { decision: reasons.length === 0 ? "allow" : "hold", reasons, amountStroops: amount };
  }

  /** Record money that actually left the wallet (allowed or human-approved). */
  recordSpend(amountStroops, now = new Date()) {
    this.#rollDay(now);
    this.spentToday += BigInt(amountStroops);
  }

  snapshot() {
    return {
      perTxCapXlm: stroopsToXlm(this.perTxCap),
      dailyCapXlm: stroopsToXlm(this.dailyCap),
      spentTodayXlm: stroopsToXlm(this.spentToday),
      remainingTodayXlm: stroopsToXlm(this.dailyCap > this.spentToday ? this.dailyCap - this.spentToday : 0n),
      allowlist: [...this.allowlist],
    };
  }
}

function utcDayKey(d) {
  return d.toISOString().slice(0, 10);
}
