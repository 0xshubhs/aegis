"use client";

import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useWallet } from "@/wallet";
import { ActionButton, AddressTag, Banner, Card, Pill } from "@/components/ui";
import { ADDRESSES, addressesConfigured } from "@/config";
import { shortAddr } from "@/lib/format";
import TreasuryPanel from "@/panels/Treasury";
import PayRunPanel from "@/panels/PayRun";
import MyPaymentsPanel from "@/panels/MyPayments";
import OfficerPanel from "@/panels/Officer";
import AuditorPanel from "@/panels/Auditor";

/* ---- Line icons (18×18, stroke = currentColor) ---- */
const S = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};
const VaultIcon = () => (
  <svg {...S}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="12" cy="12" r="3.2" /><path d="M12 8.8v.4M12 14.8v.4M8.8 12h.4M14.8 12h.4" /></svg>
);
const SendIcon = () => (
  <svg {...S}><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7Z" /></svg>
);
const ReceiptIcon = () => (
  <svg {...S}><path d="M4 2v20l2-1.5L8 22l2-1.5L12 22l2-1.5L16 22l2-1.5L20 22V2l-2 1.5L16 2l-2 1.5L12 2l-2 1.5L8 2 6 3.5 4 2Z" /><path d="M8 8h8M8 12h5" /></svg>
);
const ShieldIcon = () => (
  <svg {...S}><path d="M12 2 4 5v6c0 5 3.4 8.4 8 10 4.6-1.6 8-5 8-10V5l-8-3Z" /><path d="m9 12 2 2 4-4" /></svg>
);
const ChartIcon = () => (
  <svg {...S}><path d="M3 3v18h18" /><rect x="7" y="12" width="3" height="6" rx="0.6" /><rect x="12.5" y="8" width="3" height="10" rx="0.6" /><rect x="18" y="5" width="3" height="13" rx="0.6" /></svg>
);

const TABS = [
  { id: "treasury", label: "Treasury & Admin", sub: "Fund · roles", icon: <VaultIcon />, el: <TreasuryPanel /> },
  { id: "payrun", label: "Pay Run", sub: "Encrypted batch", icon: <SendIcon />, el: <PayRunPanel /> },
  { id: "mine", label: "My Payments", sub: "Your line items", icon: <ReceiptIcon />, el: <MyPaymentsPanel /> },
  { id: "officer", label: "Compliance Officer", sub: "Threshold view", icon: <ShieldIcon />, el: <OfficerPanel /> },
  { id: "auditor", label: "Auditor", sub: "Encrypted totals", icon: <ChartIcon />, el: <AuditorPanel /> },
];

function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <span
      className="inline-flex items-center justify-center rounded-[10px] border border-border-strong bg-surface-2 text-accent"
      style={{ width: size, height: size }}
    >
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2 4 5v6c0 5 3.4 8.4 8 10 4.6-1.6 8-5 8-10V5l-8-3Z" />
        <rect x="9.2" y="11" width="5.6" height="5" rx="1" />
        <path d="M10.4 11v-1.2a1.6 1.6 0 0 1 3.2 0V11" />
      </svg>
    </span>
  );
}

export default function Page() {
  const { address, hasWallet, rightNetwork, connecting, error, connect, switchNetwork } = useWallet();
  const [tab, setTab] = useState(TABS[0].id);
  const active = TABS.find((t) => t.id === tab) ?? TABS[0];

  /* ---------- Disconnected: landing ---------- */
  if (!address) {
    return <Landing hasWallet={hasWallet} connecting={connecting} connect={connect} error={error} />;
  }

  /* ---------- Wrong network ---------- */
  if (!rightNetwork) {
    return (
      <Centered>
        <Card title="Wrong network" subtitle="Aegis runs on Ethereum Sepolia, where Zama's FHEVM coprocessor lives." accent>
          <ActionButton onClick={switchNetwork} pendingLabel="Switching…">
            Switch to Ethereum Sepolia
          </ActionButton>
        </Card>
      </Centered>
    );
  }

  /* ---------- Dashboard ---------- */
  return (
    <div className="relative z-[1] mx-auto grid min-h-screen w-full max-w-[1240px] grid-cols-1 md:grid-cols-[264px_1fr]">
      {/* Sidebar */}
      <aside className="flex flex-col gap-6 border-b border-border px-5 py-5 md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r md:py-7">
        <div className="flex items-center gap-3">
          <BrandMark />
          <div>
            <div className="text-[17px] font-semibold leading-none tracking-[-0.02em]">Aegis</div>
            <div className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-faint">Confidential payroll</div>
          </div>
        </div>

        <nav className="flex gap-1.5 overflow-x-auto md:flex-col md:overflow-visible">
          {TABS.map((t) => (
            <button key={t.id} data-active={t.id === tab} onClick={() => setTab(t.id)} className="nav-item shrink-0 md:shrink">
              <span className="nav-ico">{t.icon}</span>
              <span className="flex flex-col leading-tight">
                <span>{t.label}</span>
                <span className="nav-label-sub hidden md:block">{t.sub}</span>
              </span>
            </button>
          ))}
        </nav>

        <div className="mt-auto hidden flex-col gap-3 md:flex">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="good">Ethereum Sepolia</Pill>
            <Pill>{shortAddr(address)}</Pill>
          </div>
          <div className="flex flex-col gap-2 rounded-[12px] border border-border bg-surface/60 p-3">
            <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-faint">Contracts</span>
            <AddressTag value={ADDRESSES.vault} label="Vault" />
            <AddressTag value={ADDRESSES.token} label="cUSD" />
            <AddressTag value={ADDRESSES.registry} label="Registry" />
          </div>
        </div>
      </aside>

      {/* Main */}
      <main className="px-5 py-6 md:px-10 md:py-9">
        <div className="mx-auto w-full max-w-[860px]">
          <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="hero-eyebrow mb-3">{active.sub}</span>
              <h1 className="text-[26px] font-semibold tracking-[-0.02em]">{active.label}</h1>
            </div>
            <div className="flex items-center gap-2 md:hidden">
              <Pill tone="good">Sepolia</Pill>
              <Pill>{shortAddr(address)}</Pill>
            </div>
          </header>

          {!addressesConfigured() && (
            <Banner kind="info">
              Contract addresses are not configured. Set them in <code>.env</code> (see <code>.env.example</code>).
            </Banner>
          )}
          {error && <Banner kind="error">{error}</Banner>}

          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              {active.el}
            </motion.div>
          </AnimatePresence>

          <footer className="help mt-12 border-t border-border pt-6">
            Amounts are encrypted with Zama FHEVM. Counterparty addresses, the transaction graph, and timing remain public
            on-chain — only the values are private.
          </footer>
        </div>
      </main>
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="relative z-[1] mx-auto flex min-h-screen max-w-[560px] items-center justify-center px-5">{children}</div>;
}

function Landing({
  hasWallet,
  connecting,
  connect,
  error,
}: {
  hasWallet: boolean;
  connecting: boolean;
  connect: () => Promise<void>;
  error: string | null;
}) {
  void connecting;
  return (
    <div className="relative z-[1] mx-auto max-w-[1080px] px-6">
      <header className="flex items-center justify-between py-6">
        <div className="flex items-center gap-3">
          <BrandMark size={38} />
          <div>
            <div className="text-[19px] font-semibold leading-none tracking-[-0.02em]">Aegis</div>
            <div className="mt-1.5 font-mono text-[9.5px] uppercase tracking-[0.14em] text-faint">Confidential payroll · Zama FHEVM</div>
          </div>
        </div>
        {hasWallet && (
          <ActionButton onClick={connect} pendingLabel="Connecting…">
            Connect Wallet
          </ActionButton>
        )}
      </header>

      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="px-2 pb-10 pt-[68px] text-center"
      >
        <span className="hero-eyebrow">Programmable compliance · encrypted by default</span>
        <h1 className="hero-title my-[18px] text-[clamp(2.6rem,6vw,4.4rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
          Pay <em>confidentially.</em>
          <br />
          Comply provably.
        </h1>
        <p className="mx-auto mb-8 max-w-[640px] text-[16.5px] leading-[1.6] text-muted-foreground">
          Aegis sends payroll and vendor payments where every amount is encrypted by default. Disclosure is granted by
          policy — recipients see their own line item, a compliance officer sees a threshold-gated view, and an auditor
          sees only encrypted totals.
        </p>
        {hasWallet ? (
          <ActionButton onClick={connect} pendingLabel="Connecting…">
            <span className="btn-lg">Connect Wallet</span>
          </ActionButton>
        ) : (
          <div className="mx-auto max-w-[440px]">
            <Banner kind="error">No Ethereum wallet detected. Install MetaMask to continue.</Banner>
          </div>
        )}
        {error && (
          <div className="mx-auto mt-4 max-w-[440px]">
            <Banner kind="error">{error}</Banner>
          </div>
        )}
      </motion.section>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
        className="mx-auto mb-16 grid max-w-[940px] grid-cols-[repeat(auto-fit,minmax(250px,1fr))] gap-4 text-left"
      >
        <Card title="Encrypted by default">Amounts are euint64 ciphertexts. Etherscan shows the transfer happened, never how much.</Card>
        <Card title="Threshold disclosure">Officers decrypt a payment only when it exceeds a policy threshold — otherwise they see 0.</Card>
        <Card title="Auditor totals">Auditors decrypt encrypted period aggregates without ever seeing individual salaries.</Card>
      </motion.div>
    </div>
  );
}
