// One-command end-to-end demo on Stellar testnet (no real money).
//   npm run demo
// Creates fresh testnet accounts, then walks the four guard outcomes:
// allowed payment, over-cap hold, unknown-recipient hold, human approve,
// human reject. Every outcome prints a verifiable tx hash.
import { writeFileSync } from "node:fs";
import { AgentWallet, newKeypair } from "./wallet.js";
import { fundWithFriendbot } from "./stellar.js";

const agentKeypair = newKeypair();
const merchant = newKeypair(); // allowlisted API provider the agent pays per call
const stranger = newKeypair(); // not allowlisted

console.log("Funding fresh testnet accounts via Friendbot...");
await fundWithFriendbot(agentKeypair.publicKey());
await fundWithFriendbot(merchant.publicKey());
await fundWithFriendbot(stranger.publicKey());

const wallet = new AgentWallet({
  keypair: agentKeypair,
  policy: { perTxCapXlm: "5", dailyCapXlm: "12", allowlist: [merchant.publicKey()] },
});

console.log(`\nAgent wallet : ${wallet.publicKey}`);
console.log(`Merchant     : ${merchant.publicKey()} (allowlisted)`);
console.log(`Stranger     : ${stranger.publicKey()} (not allowlisted)`);
console.log(`Policy       : per-tx cap 5 XLM, daily cap 12 XLM\n`);

const out = { agent: wallet.publicKey, merchant: merchant.publicKey(), stranger: stranger.publicKey(), steps: [] };
const show = (label, r) => {
  console.log(`${label}: ${r.status}${r.reasons ? ` (${r.reasons.join(", ")})` : ""}${r.txHash ? `\n  tx ${r.txHash}\n  ${r.explorer}` : ""}`);
  out.steps.push({ label, ...r });
  return r;
};

// 1. Normal agent micropayment: allowed, settles immediately.
show("1. Pay merchant 2 XLM for API credits", await wallet.requestPayment({ to: merchant.publicKey(), amountXlm: "2", purpose: "API credits" }));

// 2. Agent tries to overspend in one go: held, no money moves.
const big = show("2. Pay merchant 50 XLM (over cap)", await wallet.requestPayment({ to: merchant.publicKey(), amountXlm: "50", purpose: "bulk credits" }));

// 3. Agent tries to pay an unknown address: held, no money moves.
const unknown = show("3. Pay stranger 1 XLM (not allowlisted)", await wallet.requestPayment({ to: stranger.publicKey(), amountXlm: "1", purpose: "??? " }));

// 4. Human reviews: approves the big one (it was legitimate), rejects the stranger.
show("4. Human approves the 50 XLM payment", await wallet.approve(big.id));
show("5. Human rejects the stranger payment", await wallet.reject(unknown.id));

console.log(`\nAgent balance after demo: ${await wallet.balanceXlm()} XLM (testnet)`);
console.log(`Spent today per guard: ${wallet.guard.snapshot().spentTodayXlm} XLM`);

writeFileSync(new URL("../receipts.demo.json", import.meta.url), JSON.stringify(out, null, 2));
console.log("\nReceipts written to receipts.demo.json");
