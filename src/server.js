// Dashboard + API. The AI agent calls POST /api/pay; the human watches
// held payments at GET / and approves/rejects with one tap.
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import * as StellarSdk from "@stellar/stellar-sdk";
import { AgentWallet, newKeypair } from "./wallet.js";
import { fundWithFriendbot } from "./stellar.js";

const PORT = process.env.PORT ?? 8787;
const DATA_DIR = new URL("../data/", import.meta.url);
mkdirSync(DATA_DIR, { recursive: true });

// Agent keypair persists locally (gitignored). Testnet only — never put a
// mainnet secret here.
const keyFile = new URL("agent-key.json", DATA_DIR);
let keypair;
if (existsSync(keyFile)) {
  keypair = StellarSdk.Keypair.fromSecret(JSON.parse(readFileSync(keyFile, "utf8")).secret);
} else {
  keypair = newKeypair();
  writeFileSync(keyFile, JSON.stringify({ secret: keypair.secret() }), { mode: 0o600 });
}

const wallet = new AgentWallet({
  keypair,
  policy: {
    perTxCapXlm: process.env.PER_TX_CAP_XLM ?? "5",
    dailyCapXlm: process.env.DAILY_CAP_XLM ?? "12",
    allowlist: (process.env.ALLOWLIST ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  },
});

// Listen immediately; funding/balance happen in the background so the
// dashboard is up even while Friendbot is slow.
wallet.fund()
  .then(async () => console.log(`Agent wallet ${wallet.publicKey} balance ${await wallet.balanceXlm()} XLM (testnet)`))
  .catch((e) => console.error("friendbot:", e.message));

const page = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

function json(res, code, body) {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body, null, 2));
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(page);
    }
    if (req.method === "GET" && url.pathname === "/api/state") {
      return json(res, 200, { ...wallet.state(), balanceXlm: await wallet.balanceXlm().catch(() => null) });
    }
    if (req.method === "POST" && url.pathname === "/api/pay") {
      const body = await readJson(req);
      return json(res, 200, await wallet.requestPayment(body));
    }
    const m = url.pathname.match(/^\/api\/approvals\/([\w-]+)\/(approve|reject)$/);
    if (req.method === "POST" && m) {
      return json(res, 200, m[2] === "approve" ? await wallet.approve(m[1]) : await wallet.reject(m[1]));
    }
    return json(res, 404, { error: "not found" });
  } catch (e) {
    return json(res, 400, { error: e.message });
  }
}).listen(PORT, () => console.log(`AgentPay Guard dashboard: http://localhost:${PORT}`));

function readJson(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => {
      try { resolve(JSON.parse(data || "{}")); } catch (e) { reject(e); }
    });
  });
}
