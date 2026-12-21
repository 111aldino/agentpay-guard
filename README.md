# 🛡️ AgentPay Guard

**Hard spending limits for AI agent wallets on Stellar.**

AI agents can now hold wallets and pay for APIs and services per use
(x402 / agent payments). The scary part for the human who funds that wallet:
what stops the agent from draining it — a bug, a prompt injection, a
runaway loop, or paying an address it was tricked into trusting?

AgentPay Guard is the seatbelt. Every payment the agent wants to make goes
through a policy check first:

- **Per-transaction cap** — the agent alone can never send more than X.
- **Daily cap** — total autonomous spend per UTC day is bounded.
- **Recipient allowlist** — the agent can only pay addresses you approved.
- **Human approval queue** — anything outside the policy is *held*, not
  sent. You approve or reject it with one tap in the dashboard.
- **On-chain receipts for every decision** — allowed payments, human
  approvals, and even rejections are written to Stellar with a memo tag
  (`APG:pay:<id>`, `APG:approved:<id>`, `APG:reject:<id>`), so the full
  audit trail — including what the agent was *not* allowed to do — is
  publicly verifiable.

## Who it is for

Anyone giving an AI agent a Stellar wallet: indie hackers running agent
workflows, teams paying per-call APIs (x402/MPP), and users who want agent
convenience without handing over an unbounded hot wallet.

## How to run

Requires Node.js 20+. No real money, no secrets to configure — the demo
creates fresh Stellar **testnet** accounts and funds them with Friendbot.

```bash
npm install
npm run demo   # end-to-end guard walkthrough on testnet, prints tx hashes
npm test       # policy-engine unit tests
npm start      # dashboard + API at http://localhost:8787
```

The demo walks all four outcomes: a normal payment settles instantly, an
over-cap payment is held, a payment to an unknown address is held, then the
human approves one held payment and rejects the other.

With the server running, an agent pays through the guard like this:

```bash
curl -X POST localhost:8787/api/pay -H 'content-type: application/json' \
  -d '{"to":"G...","amountXlm":"2","purpose":"API credits"}'
# -> {"status":"paid", "txHash":"...", ...}   or   {"status":"held", "reasons":[...]}
```

Policy is set by environment variables (see `.env.example`):
`PER_TX_CAP_XLM`, `DAILY_CAP_XLM`, `ALLOWLIST` (comma-separated public keys).

## Proof it runs on Stellar (testnet)

From a live demo run on 2026-12-21, agent wallet
`GDJGDPN67QIBDEQC6BFKEJD5ZE5RCTVU3NDQNZQ434JBTZSYL6HSLK4T`:

| Decision | Memo | Transaction |
|---|---|---|
| Agent paid allowlisted merchant 2 XLM | `APG:pay:a87558db` | [`5d272ad2…270e`](https://stellar.expert/explorer/testnet/tx/5d272ad295c35b5c489c6830fdca3a543a9727fa6b48b6f5fcee962bc8bd270e) |
| Human approved held 50 XLM payment | `APG:approved:dc89b62b` | [`65638a26…cbc2`](https://stellar.expert/explorer/testnet/tx/65638a26cd6b5b09d1f692fa0fa72c176337780898019fd0800c0bccd5ebcbc2) |
| Human rejected unknown-recipient payment | `APG:reject:0a8c1cf6` | [`15f474df…8165`](https://stellar.expert/explorer/testnet/tx/15f474df224fbc254f6b141a633990722301a35df188a3e6d3efdebfed708165) |

Full machine-readable receipts: [`receipts.demo.json`](receipts.demo.json).
Re-running `npm run demo` creates new accounts and new hashes.

## How it works

- `src/guard.js` — pure policy engine. Amounts are integer stroops
  (BigInt), so caps are exact; unit-tested in `test/guard.test.js`.
- `src/wallet.js` — agent wallet service: `requestPayment` → guard
  decision → settle on Stellar or hold for a human. Rejections are also
  recorded on-chain (1-stroop self-payment with a reject memo).
- `src/stellar.js` — Horizon testnet client: Friendbot funding, payments
  with memo receipts, submit retry that checks by tx hash before
  resubmitting so a network hiccup can never double-pay.
- `src/server.js` + `public/index.html` — dashboard and JSON API.

## Honest status / not done yet

Built during Stellar Hacks: Full Orbit (Dec 2026). Working today: policy
engine, testnet settlement, approval queue, dashboard, on-chain receipts.

Not yet: the guard runs off-chain next to the agent (a Soroban policy
contract / smart-account signer is the natural next step so limits hold
even if the agent host is compromised); policy and pending approvals are
in-memory and reset on restart; native XLM only (no USDC/trustlines yet);
dashboard has no login — run it locally, do not expose it publicly;
testnet only, Friendbot-funded.

## License

MIT
