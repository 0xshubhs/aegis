# Aegis — Confidential Payroll & Programmable Compliance

> Pay confidentially. Comply provably.

Aegis is a confidential-payments dApp on **Zama's FHEVM**. A company or DAO funds a treasury in a
confidential ERC-7984 stablecoin (**cUSD**) and disburses payroll/vendor batches where **every amount is
encrypted end-to-end**. Selective decryption is granted *by policy*:

- **Recipients** decrypt only their own line item.
- A **compliance officer** decrypts a **threshold-gated disclosure** — the real amount only when a payment
  exceeds a policy threshold, otherwise an encrypted `0`.
- An **auditor** decrypts the **encrypted period total** — never an individual salary.

The differentiator is *programmable compliance*: KYC-gated recipients, threshold-triggered disclosure, and
auditor aggregates — all enforced on-chain over encrypted data, with disclosure decided by policy rather
than by exposing everything publicly.

---

## What is and isn't private

FHE encrypts **values**, not the graph. Be honest with users about the boundary (CROPS / privacy):

| Private (encrypted `euint64`) | Public on-chain |
| --- | --- |
| Payment amounts | Sender / recipient **addresses** |
| Account balances | The fact that a transfer happened, and when |
| Period totals | KYC allowlist membership (plaintext addresses) |
| The disclosure handle's value | Contract code, events (carry ciphertext handles) |

Etherscan shows *who paid whom and when*, never *how much*.

---

## The core FHEVM idea: disclosure without branching

You **cannot** branch Solidity control flow on an encrypted boolean. So "reveal to the officer only when
`amount > threshold`" is **not** an `if`. Instead the officer is granted ACL access **unconditionally** over a
handle whose *content* is conditional:

```solidity
ebool over = FHE.gt(sent, FHE.asEuint64(threshold));
euint64 disclosed = FHE.select(over, sent, FHE.asEuint64(0)); // real amount, or encrypted 0
FHE.allowThis(disclosed);
FHE.allow(disclosed, complianceOfficer);                      // grant ALWAYS runs
```

The grant always executes; the ciphertext only equals the real amount above the threshold. A test asserts a
below-threshold disclosure decrypts to **exactly 0**. The per-period auditor aggregate is always a *fresh*
ciphertext (`FHE.add(prev, sent)`) so it can never alias — and therefore leak — an individual line item.

---

## Architecture

Three contracts (`contracts/`):

| Contract | Role |
| --- | --- |
| **`AttestationRegistry`** | Minimal KYC/attestation allowlist of plaintext addresses (stands in for EAS/Zentity). Authorized attesters mark accounts verified, with optional expiry + country code. |
| **`CompliantConfidentialToken`** (cUSD) | ERC-7984 confidential stablecoin (`@openzeppelin/confidential-contracts`). `canTransact` = *attested AND not frozen*. Owner faucet `mint`, owner `setFrozen` (a deliberate compliance control — see Security). |
| **`PayrollVault`** | Treasury + payment engine. `setPolicy`, `payBatch`, threshold-gated disclosure, encrypted per-period aggregates, recipient/officer/auditor ACL grants. |

Frontend (`frontend/`): React 19 + Next.js 16 (App Router) + `@zama-fhe/relayer-sdk` (`/web`). Tabs:
Treasury & Admin · Pay Run · My Payments · Compliance Officer · Auditor.

### Stack (pinned)

`@fhevm/solidity@0.11.1` · `@openzeppelin/confidential-contracts@0.5.1` · `@openzeppelin/contracts@5.6.1` ·
`@fhevm/hardhat-plugin@0.4.2` · `@zama-fhe/relayer-sdk@0.4.x` · Hardhat 2.28 · solc 0.8.27 (cancun, runs 800) ·
ethers v6. FHEVM lives on **Sepolia** (chainId 11155111) — there is no FHEVM mainnet.

---

## Quick start

```bash
# 1. Contracts
cd aegis
npm install
npx hardhat compile
npx hardhat test            # 13 passing — proves the disclosure invariant on the mock

# 2. Local end-to-end (a standalone node runs the FHEVM mock)
npx hardhat node            # terminal A
npx hardhat deploy --network localhost                       # terminal B
npx hardhat --network localhost aegis:attest --account 0x...  # KYC a recipient
npx hardhat --network localhost aegis:pay --recipients 0xA,0xB --amounts 5000000,250000000
npx hardhat --network localhost aegis:disclosure --id 0       # officer: 0 (below threshold)
npx hardhat --network localhost aegis:disclosure --id 1       # officer: real amount
npx hardhat --network localhost aegis:aggregate --period 0    # auditor: period total
npx hardhat --network localhost aegis:treasury                # owner: treasury balance
```

### Deploy to Sepolia

```bash
npx hardhat vars set MNEMONIC
npx hardhat vars set INFURA_API_KEY
npx hardhat vars set ETHERSCAN_API_KEY
npx hardhat deploy --network sepolia       # deploys + attests vault + sets policy + mints treasury
npx hardhat verify --network sepolia <address>
```

Get Sepolia test ETH from the [Zama / Sepolia faucets](https://www.alchemy.com/faucets/ethereum-sepolia).
cUSDC/cUSDT do not exist on Sepolia, so Aegis deploys its own ERC-7984 cUSD with an owner faucet.

### Frontend

```bash
cd frontend
npm install
cp .env.example .env.local  # optional — config.ts ships wired-in Sepolia defaults; env overrides them
npm run dev
```

`namedAccounts`: `deployer`=0 (owner), `complianceOfficer`=1, `auditor`=2 (derived from the mnemonic).

---

## Demo script (Sepolia, ~3 min)

1. **Treasury** — owner mints cUSD, attests two recipient wallets, funds the vault.
2. **Pay Run** — submit a batch: one payment **below** the threshold, one **above**. Amounts are encrypted
   in the browser; Etherscan shows the counterparties but not the values.
3. **My Payments** — each recipient connects and decrypts **only** their own amount.
4. **Compliance Officer** — decrypts both disclosures: the below-threshold one returns **0**, the
   above-threshold one returns the real amount. *(the "wow")*
5. **Auditor** — decrypts the encrypted period total without seeing any individual salary.

---

## Security posture

Follows the [ethskills](https://ethskills.com) pre-deploy checklist:

- `Ownable2Step` + explicit access control on every privileged function; `ReentrancyGuard` on `payBatch`.
- Input validation: array-length match, batch cap (32), zero-address checks, policy-set checks.
- Events on every state change (event-first for indexers).
- ⚠️ **Censorship note (CROPS):** `setFrozen` lets a single owner key block an account — a deliberate
  sanctions/fraud control *and* a censorship vector. In production, transfer ownership to a multisig/timelock.
- ⚠️ **Silent-0 transfers:** ERC-7984 `FHESafeMath` sends `0` (no revert) on insufficient balance. Aegis
  records the **actually transferred** amount (`sent`), so disclosures and aggregates reflect reality.

A fresh-context security pass (general EVM checklist + FHEVM ACL/aliasing review, tracing every grant
against the library source) found **no critical or high issues** and judged it safe for a Sepolia demo.

### Known limitations (demo scope)

- **Unbounded list views** — `logIdsOf` returns an unbounded array; at very large scale a view could exceed
  RPC limits. Production: paginate.
- **Policy rotation** — rotating the officer/auditor does not retroactively grant/revoke access to *past*
  encrypted handles (you cannot un-grant a ciphertext). New roles see only items disclosed after the change.
- **Single-owner controls** — `mint`, `setFrozen`, and `setPolicy` are single-owner; move to a multisig/timelock
  for production.

### Deviations from generic EVM guidance (and why)

- **Hardhat, not Foundry** — Foundry can't run the FHEVM mock coprocessor; testing requires
  `@fhevm/hardhat-plugin`.
- **Hand-rolled React + Next.js, not Scaffold-ETH 2** — the relayer SDK needs the `/web` WASM entry.
- **Sepolia, not mainnet** — Zama's FHE coprocessor/KMS/gateway only exist on Sepolia.

---

## License

BSD-3-Clause-Clear (matching the Zama FHEVM toolchain).
