// Agent wallet service: every payment the AI agent wants to make goes
// through the Guard first. Allowed payments settle on Stellar testnet with
// a memo receipt; held payments wait for a human tap and never move money.
import { randomUUID } from "node:crypto";
import * as StellarSdk from "@stellar/stellar-sdk";
import { Guard, stroopsToXlm } from "./guard.js";
import { fundWithFriendbot, payWithMemo, nativeBalanceXlm } from "./stellar.js";

export class AgentWallet {
  constructor({ keypair, policy }) {
    this.keypair = keypair;
    this.guard = new Guard(policy);
    this.receipts = []; // settled + refused decisions, each with a tx hash
    this.pending = new Map(); // id -> held payment awaiting a human
  }

  get publicKey() {
    return this.keypair.publicKey();
  }

  async fund() {
    return fundWithFriendbot(this.publicKey);
  }

  async balanceXlm() {
    return nativeBalanceXlm(this.publicKey);
  }

  /**
   * The agent asks to pay. Returns a receipt:
   *  - status "paid"  -> money moved, txHash is the proof
   *  - status "held"  -> nothing moved, a human must approve(id) or reject(id)
   */
  async requestPayment({ to, amountXlm, purpose = "" }) {
    const id = randomUUID().slice(0, 8);
    const { decision, reasons, amountStroops } = this.guard.evaluate({ to, amountXlm });
    if (decision === "hold") {
      const held = { id, to, amountXlm: String(amountXlm), purpose, reasons, requestedAt: new Date().toISOString() };
      this.pending.set(id, held);
      return { status: "held", ...held };
    }
    return this.#settle({ id, to, amountXlm, purpose, amountStroops, kind: "pay" });
  }

  /** Human approves a held payment: it settles now, tagged as approved. */
  async approve(id) {
    const held = this.pending.get(id);
    if (!held) throw new Error(`no held payment ${id}`);
    this.pending.delete(id);
    const amountStroops = this.guard.evaluate({ to: held.to, amountXlm: held.amountXlm }).amountStroops;
    return this.#settle({ ...held, amountStroops, kind: "approved" });
  }

  /**
   * Human rejects a held payment. The refusal itself is written on-chain as
   * a 1-stroop self-payment with memo "APG:reject:<id>", so the audit trail
   * (including what the agent was NOT allowed to do) is publicly verifiable.
   */
  async reject(id) {
    const held = this.pending.get(id);
    if (!held) throw new Error(`no held payment ${id}`);
    this.pending.delete(id);
    const tx = await payWithMemo({
      sourceKeypair: this.keypair,
      destination: this.publicKey,
      amountXlm: "0.0000001",
      memo: `APG:reject:${id}`,
    });
    const receipt = { status: "rejected", ...held, txHash: tx.hash, explorer: tx.explorer, settledAt: new Date().toISOString() };
    this.receipts.push(receipt);
    return receipt;
  }

  async #settle({ id, to, amountXlm, purpose, amountStroops, kind }) {
    const tx = await payWithMemo({
      sourceKeypair: this.keypair,
      destination: to,
      amountXlm,
      memo: `APG:${kind}:${id}`,
    });
    this.guard.recordSpend(amountStroops);
    const receipt = {
      status: "paid",
      kind,
      id,
      to,
      amountXlm: stroopsToXlm(amountStroops),
      purpose,
      txHash: tx.hash,
      ledger: tx.ledger,
      explorer: tx.explorer,
      settledAt: new Date().toISOString(),
    };
    this.receipts.push(receipt);
    return receipt;
  }

  state() {
    return {
      agentPublicKey: this.publicKey,
      policy: this.guard.snapshot(),
      pending: [...this.pending.values()],
      receipts: this.receipts,
    };
  }
}

export function newKeypair() {
  return StellarSdk.Keypair.random();
}
