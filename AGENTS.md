# AGENTS.md

AgentPay Guard — hard spending limits for AI agent wallets on Stellar testnet.

## Run it (one command after install)

```bash
npm install && npm run demo
```

- `npm run demo` — fresh testnet accounts via Friendbot, walks allowed /
  held / approved / rejected payments, prints tx hashes, writes
  `receipts.demo.json`. No env vars or secrets needed.
- `npm test` — policy-engine unit tests (node:test).
- `npm start` — dashboard + API on http://localhost:8787
  (`POST /api/pay`, `GET /api/state`,
  `POST /api/approvals/:id/approve|reject`).

## Layout

- `src/guard.js` pure policy engine (stroops/BigInt caps, allowlist)
- `src/wallet.js` agent wallet service (guard → settle or hold)
- `src/stellar.js` Horizon testnet client (Friendbot, memo payments)
- `src/demo.js`, `src/server.js`, `public/index.html`

Testnet only. `data/` holds the local agent keypair and is gitignored —
never commit it, never use a mainnet secret.
