"use client";

import { useEffect, useState } from "react";
import { useWallet } from "../wallet";
import { ActionButton, AddressTag, Banner, Card, Field } from "../components/ui";
import { ADDRESSES } from "../config";
import { getContracts, parseError } from "../lib/contracts";
import { decryptHandle } from "../lib/decrypt";
import { CUSD_DECIMALS, formatCusd, isAddressLike, parseCusd } from "../lib/format";

export default function TreasuryPanel() {
  const { signer, address } = useWallet();
  const [owner, setOwner] = useState<string | null>(null);
  const [policy, setPolicy] = useState<{ threshold: bigint; officer: string; auditor: string } | null>(null);
  const [treasury, setTreasury] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "error" | "success" | "info"; text: string } | null>(null);

  // form state
  const [mintTo, setMintTo] = useState("");
  const [mintAmt, setMintAmt] = useState("");
  const [attestAddr, setAttestAddr] = useState("");
  const [freezeAddr, setFreezeAddr] = useState("");
  const [thr, setThr] = useState("");
  const [officer, setOfficer] = useState("");
  const [auditor, setAuditor] = useState("");

  const isOwner = !!owner && !!address && owner.toLowerCase() === address.toLowerCase();

  useEffect(() => {
    if (!signer) return;
    (async () => {
      try {
        const { vault } = getContracts(signer);
        const [o, t, off, aud] = await Promise.all([
          vault.owner(),
          vault.disclosureThreshold(),
          vault.complianceOfficer(),
          vault.auditor(),
        ]);
        setOwner(o);
        setPolicy({ threshold: t, officer: off, auditor: aud });
      } catch (e) {
        setMsg({ kind: "error", text: parseError(e) });
      }
    })();
  }, [signer]);

  async function revealTreasury() {
    if (!signer) return;
    setMsg(null);
    try {
      const { vault } = getContracts(signer);
      await (await vault.discloseTreasuryTo(address)).wait();
      const handle: string = await vault.treasuryBalance();
      const clear = await decryptHandle(handle, ADDRESSES.token, signer, [ADDRESSES.vault, ADDRESSES.token]);
      setTreasury(formatCusd(clear));
    } catch (e) {
      setMsg({ kind: "error", text: parseError(e) });
    }
  }

  return (
    <div className="grid">
      <Card title="Confidential treasury" subtitle="The vault's cUSD balance is encrypted on-chain. Reveal it only to yourself." accent>
        <div className="stat">{treasury ?? "•••••• cUSD"}</div>
        <p style={{ opacity: 0.85, fontSize: 13, margin: "8px 0 16px" }}>
          {treasury ? "Decrypted locally via the relayer SDK." : "Hidden — grant yourself access and decrypt."}
        </p>
        <ActionButton variant="ghost" onClick={revealTreasury} pendingLabel="Decrypting…">
          Reveal & decrypt treasury
        </ActionButton>
      </Card>

      <Card title="Compliance policy" subtitle="Current vault policy">
        {policy ? (
          <>
            <div className="row">
              <span className="muted">Disclosure threshold</span>
              <span className="value">{formatCusd(policy.threshold)}</span>
            </div>
            <div className="row">
              <span className="muted">Compliance officer</span>
              <AddressTag value={policy.officer} />
            </div>
            <div className="row">
              <span className="muted">Auditor</span>
              <AddressTag value={policy.auditor} />
            </div>
          </>
        ) : (
          <p className="muted">Loading…</p>
        )}
      </Card>

      {msg && <div style={{ gridColumn: "1 / -1" }}><Banner kind={msg.kind} onClose={() => setMsg(null)}>{msg.text}</Banner></div>}

      {!isOwner && (
        <div style={{ gridColumn: "1 / -1" }}>
          <Banner kind="info">
            Admin actions below require the treasury owner account {owner ? <AddressTag value={owner} /> : null}.
          </Banner>
        </div>
      )}

      <Card title="Mint cUSD (faucet)" subtitle="Owner-only. Recipient must be KYC-attested.">
        <Field label="To address">
          <input value={mintTo} onChange={(e) => setMintTo(e.target.value)} placeholder="0x… (e.g. the vault)" />
        </Field>
        <Field label="Amount (cUSD)" hint={`6 decimals · ${CUSD_DECIMALS}`}>
          <input value={mintAmt} onChange={(e) => setMintAmt(e.target.value)} placeholder="1000" />
        </Field>
        <ActionButton
          disabled={!isOwner || !isAddressLike(mintTo) || !mintAmt}
          pendingLabel="Minting…"
          onClick={async () => {
            if (!signer) return;
            setMsg(null);
            try {
              const { token } = getContracts(signer);
              const tx = await token.mint(mintTo, parseCusd(mintAmt));
              await tx.wait();
              setMsg({ kind: "success", text: `Minted ${mintAmt} cUSD to ${mintTo}` });
            } catch (e) {
              setMsg({ kind: "error", text: parseError(e) });
            }
          }}
        >
          Mint
        </ActionButton>
      </Card>

      <Card title="KYC attestation" subtitle="Owner/attester adds an address to the allowlist.">
        <Field label="Account to attest">
          <input value={attestAddr} onChange={(e) => setAttestAddr(e.target.value)} placeholder="0x…" />
        </Field>
        <ActionButton
          disabled={!isAddressLike(attestAddr)}
          pendingLabel="Attesting…"
          onClick={async () => {
            if (!signer) return;
            setMsg(null);
            try {
              const { registry } = getContracts(signer);
              const tx = await registry.attest(attestAddr, 0, 840);
              await tx.wait();
              setMsg({ kind: "success", text: `Attested ${attestAddr}` });
            } catch (e) {
              setMsg({ kind: "error", text: parseError(e) });
            }
          }}
        >
          Attest (KYC)
        </ActionButton>
      </Card>

      <Card title="Freeze / unfreeze" subtitle="Owner compliance control. ⚠ A single key freezing accounts is a censorship vector.">
        <Field label="Account">
          <input value={freezeAddr} onChange={(e) => setFreezeAddr(e.target.value)} placeholder="0x…" />
        </Field>
        <div className="inline-actions">
          <ActionButton
            variant="danger"
            disabled={!isOwner || !isAddressLike(freezeAddr)}
            pendingLabel="Freezing…"
            onClick={async () => {
              if (!signer) return;
              setMsg(null);
              try {
                const { token } = getContracts(signer);
                await (await token.setFrozen(freezeAddr, true)).wait();
                setMsg({ kind: "success", text: `Froze ${freezeAddr}` });
              } catch (e) {
                setMsg({ kind: "error", text: parseError(e) });
              }
            }}
          >
            Freeze
          </ActionButton>
          <ActionButton
            variant="ghost"
            disabled={!isOwner || !isAddressLike(freezeAddr)}
            pendingLabel="Unfreezing…"
            onClick={async () => {
              if (!signer) return;
              setMsg(null);
              try {
                const { token } = getContracts(signer);
                await (await token.setFrozen(freezeAddr, false)).wait();
                setMsg({ kind: "success", text: `Unfroze ${freezeAddr}` });
              } catch (e) {
                setMsg({ kind: "error", text: parseError(e) });
              }
            }}
          >
            Unfreeze
          </ActionButton>
        </div>
      </Card>

      <Card title="Set compliance policy" subtitle="Owner sets the disclosure threshold and roles.">
        <Field label="Disclosure threshold (cUSD)">
          <input value={thr} onChange={(e) => setThr(e.target.value)} placeholder="10" />
        </Field>
        <Field label="Compliance officer">
          <input value={officer} onChange={(e) => setOfficer(e.target.value)} placeholder="0x…" />
        </Field>
        <Field label="Auditor">
          <input value={auditor} onChange={(e) => setAuditor(e.target.value)} placeholder="0x…" />
        </Field>
        <ActionButton
          disabled={!isOwner || !thr || !isAddressLike(officer) || !isAddressLike(auditor)}
          pendingLabel="Saving…"
          onClick={async () => {
            if (!signer) return;
            setMsg(null);
            try {
              const { vault } = getContracts(signer);
              await (await vault.setPolicy(parseCusd(thr), officer, auditor)).wait();
              setMsg({ kind: "success", text: "Policy updated." });
              setPolicy({ threshold: parseCusd(thr), officer, auditor });
            } catch (e) {
              setMsg({ kind: "error", text: parseError(e) });
            }
          }}
        >
          Save policy
        </ActionButton>
      </Card>
    </div>
  );
}
