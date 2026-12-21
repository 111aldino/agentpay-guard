// Thin Stellar testnet client: fund via Friendbot, pay with a memo receipt.
import * as StellarSdk from "@stellar/stellar-sdk";

export const HORIZON_URL = process.env.HORIZON_URL ?? "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = process.env.FRIENDBOT_URL ?? "https://friendbot.stellar.org";
export const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;

export const server = new StellarSdk.Horizon.Server(HORIZON_URL);

export function explorerTxUrl(hash) {
  return `https://stellar.expert/explorer/testnet/tx/${hash}`;
}

export async function fundWithFriendbot(publicKey) {
  const res = await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    const body = await res.text();
    // Friendbot returns 400 when the account already exists / was funded.
    if (res.status === 400 && /already|exists|funded/i.test(body)) return { alreadyFunded: true };
    throw new Error(`friendbot failed (${res.status}): ${body.slice(0, 200)}`);
  }
  return res.json();
}

export async function accountExists(publicKey) {
  try {
    await server.loadAccount(publicKey);
    return true;
  } catch (e) {
    if (e?.response?.status === 404) return false;
    throw e;
  }
}

export async function nativeBalanceXlm(publicKey) {
  const acct = await server.loadAccount(publicKey);
  const native = acct.balances.find((b) => b.asset_type === "native");
  return native ? native.balance : "0";
}

/**
 * Send a native XLM payment with a short text memo (max 28 bytes).
 * The memo is the on-chain receipt tag judges can verify, e.g. "APG:pay:a1b2c3".
 */
export async function payWithMemo({ sourceKeypair, destination, amountXlm, memo }) {
  if (Buffer.byteLength(memo, "utf8") > 28) throw new Error(`memo too long: ${memo}`);
  const account = await server.loadAccount(sourceKeypair.publicKey());
  const fee = await server.fetchBaseFee();
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: String(fee),
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      StellarSdk.Operation.payment({
        destination,
        asset: StellarSdk.Asset.native(),
        amount: String(amountXlm),
      }),
    )
    .addMemo(StellarSdk.Memo.text(memo))
    .setTimeout(120)
    .build();
  tx.sign(sourceKeypair);
  const hash = tx.hash().toString("hex");
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const result = await server.submitTransaction(tx);
      return { hash: result.hash, ledger: result.ledger, explorer: explorerTxUrl(result.hash) };
    } catch (e) {
      lastError = e;
      // A network failure may still have landed the tx; check by hash
      // before resubmitting so we never double-pay.
      try {
        const landed = await server.transactions().transaction(hash).call();
        return { hash: landed.hash, ledger: landed.ledger_attr, explorer: explorerTxUrl(landed.hash) };
      } catch { /* not landed yet */ }
      const status = e?.response?.status;
      if (status && status < 500) throw e; // real rejection, do not retry
      await new Promise((r) => setTimeout(r, attempt * 3000));
    }
  }
  throw lastError;
}
