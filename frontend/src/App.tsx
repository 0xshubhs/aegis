import { useState } from "react";
import { useWallet } from "./wallet";
import { ActionButton, AddressTag, Banner, Card, Pill } from "./components/ui";
import { ADDRESSES, addressesConfigured } from "./config";
import { shortAddr } from "./lib/format";
import TreasuryPanel from "./panels/Treasury";
import PayRunPanel from "./panels/PayRun";
import MyPaymentsPanel from "./panels/MyPayments";
import OfficerPanel from "./panels/Officer";
import AuditorPanel from "./panels/Auditor";

const TABS = [
  { id: "treasury", label: "Treasury & Admin", el: <TreasuryPanel /> },
  { id: "payrun", label: "Pay Run", el: <PayRunPanel /> },
  { id: "mine", label: "My Payments", el: <MyPaymentsPanel /> },
  { id: "officer", label: "Compliance Officer", el: <OfficerPanel /> },
  { id: "auditor", label: "Auditor", el: <AuditorPanel /> },
];

function Brand() {
  return (
    <div className="brand">
      <img className="brand-logo" src="/favicon.svg" alt="Aegis" />
      <div>
        <div className="brand-name">Aegis</div>
        <div className="brand-tag">Confidential payroll · programmable compliance</div>
      </div>
    </div>
  );
}

export default function App() {
  const { address, hasWallet, rightNetwork, connecting, error, connect, switchNetwork } = useWallet();
  const [tab, setTab] = useState(TABS[0].id);

  return (
    <div className="app">
      <header className="topbar">
        <Brand />
        <div className="topbar-right">
          {address ? (
            <>
              <Pill tone={rightNetwork ? "good" : "warn"}>{rightNetwork ? "Sepolia" : "Wrong network"}</Pill>
              <Pill>{shortAddr(address)}</Pill>
            </>
          ) : (
            hasWallet && (
              <ActionButton onClick={connect} pendingLabel="Connecting…">
                Connect Wallet
              </ActionButton>
            )
          )}
        </div>
      </header>

      {!addressesConfigured() && (
        <Banner kind="info">
          Contract addresses are not configured. Copy <code>.env.example</code> → <code>.env</code> and set the deployed
          addresses (printed by <code>npx hardhat deploy --network sepolia</code>).
        </Banner>
      )}
      {error && <Banner kind="error">{error}</Banner>}

      {!address ? (
        <Disconnected hasWallet={hasWallet} connecting={connecting} connect={connect} />
      ) : !rightNetwork ? (
        <Card title="Wrong network" subtitle="Aegis runs on Sepolia, where Zama's FHEVM coprocessor lives.">
          <ActionButton onClick={switchNetwork} pendingLabel="Switching…">
            Switch to Sepolia
          </ActionButton>
        </Card>
      ) : (
        <>
          <nav className="tabs">
            {TABS.map((t) => (
              <button key={t.id} className={"tab" + (tab === t.id ? " tab-active" : "")} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
          <ContractBar />
          {TABS.find((t) => t.id === tab)?.el}
        </>
      )}

      <footer className="help" style={{ marginTop: 40, textAlign: "center" }}>
        Amounts are encrypted with Zama FHEVM. Counterparty addresses, the transaction graph, and timing remain public
        on-chain — only the values are private. Built for the Zama confidential-payments track.
      </footer>
    </div>
  );
}

function Disconnected({ hasWallet, connecting, connect }: { hasWallet: boolean; connecting: boolean; connect: () => Promise<void> }) {
  return (
    <div className="hero">
      <h1>Pay confidentially.<br />Comply provably.</h1>
      <p>
        Aegis sends payroll and vendor payments where every amount is encrypted by default. Selective decryption is
        granted by policy — recipients see their own line item, a compliance officer sees a threshold-gated disclosure,
        and an auditor sees only encrypted totals.
      </p>
      {hasWallet ? (
        <ActionButton onClick={connect} pendingLabel="Connecting…">
          <span className="btn-lg">Connect Wallet</span>
        </ActionButton>
      ) : (
        <Banner kind="error">No Ethereum wallet detected. Install MetaMask to continue.</Banner>
      )}
      <div className="hero-points">
        <Card title="Encrypted by default">Amounts are euint64 ciphertexts. Etherscan shows the transfer happened, never how much.</Card>
        <Card title="Threshold disclosure">Officers decrypt a payment only when it exceeds a policy threshold — otherwise they see 0.</Card>
        <Card title="Auditor totals">Auditors decrypt encrypted period aggregates without ever seeing individual salaries.</Card>
      </div>
    </div>
  );
}

function ContractBar() {
  return (
    <div className="inline-actions" style={{ marginBottom: 16 }}>
      <span className="muted">Contracts:</span>
      <AddressTag value={ADDRESSES.vault} label="Vault" />
      <AddressTag value={ADDRESSES.token} label="cUSD" />
      <AddressTag value={ADDRESSES.registry} label="Registry" />
    </div>
  );
}
