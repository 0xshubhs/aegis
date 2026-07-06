"use client";

import { useState } from "react";
import { useWallet } from "../wallet";
import { ActionButton, Banner, Card, TxLink } from "../components/ui";
import { ADDRESSES } from "../config";
import { getContracts, parseError } from "../lib/contracts";
import { encryptAmounts } from "../lib/encrypt";
import { isAddressLike, parseCusd } from "../lib/format";

type Row = { recipient: string; amount: string };

export default function PayRunPanel() {
  const { signer, address } = useWallet();
  const [rows, setRows] = useState<Row[]>([
    { recipient: "", amount: "" },
    { recipient: "", amount: "" },
  ]);
  const [tx, setTx] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);

  const valid = rows.length > 0 && rows.every((r) => isAddressLike(r.recipient) && r.amount.trim() !== "" && Number(r.amount) > 0);

  function update(i: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }

  async function pay() {
    if (!signer || !address) return;
    setMsg(null);
    setTx(null);
    try {
      const recipients = rows.map((r) => r.recipient.trim());
      const amounts = rows.map((r) => parseCusd(r.amount));
      const enc = await encryptAmounts(ADDRESSES.vault, address, amounts);
      const { vault } = getContracts(signer);
      const t = await vault.payBatch(recipients, enc.handles, enc.inputProof);
      setTx(t.hash);
      await t.wait();
      setMsg({ kind: "success", text: `Paid ${recipients.length} recipient(s) confidentially. Amounts never appeared on-chain.` });
    } catch (e) {
      setMsg({ kind: "error", text: parseError(e) });
    }
  }

  return (
    <Card title="Confidential pay run" subtitle="Each amount is encrypted in your browser before it ever touches the chain. Recipients must be KYC-attested.">
      {rows.map((r, i) => (
        <div className="pay-row" key={i}>
          <input
            placeholder="Recipient 0x…"
            value={r.recipient}
            onChange={(e) => update(i, { recipient: e.target.value })}
          />
          <input placeholder="Amount (cUSD)" value={r.amount} onChange={(e) => update(i, { amount: e.target.value })} />
          <button className="btn btn-ghost" title="Remove" onClick={() => setRows((rs) => rs.filter((_, idx) => idx !== i))}>
            ×
          </button>
        </div>
      ))}

      <div className="inline-actions" style={{ marginTop: 6 }}>
        <button className="btn btn-ghost" onClick={() => setRows((rs) => [...rs, { recipient: "", amount: "" }])}>
          + Add recipient
        </button>
        <ActionButton onClick={pay} disabled={!valid} pendingLabel="Encrypting & paying…">
          Pay confidentially
        </ActionButton>
        {tx && <TxLink hash={tx} />}
      </div>

      {msg && (
        <div style={{ marginTop: 12 }}>
          <Banner kind={msg.kind} onClose={() => setMsg(null)}>
            {msg.text}
          </Banner>
        </div>
      )}

      <p className="help" style={{ marginTop: 14 }}>
        Up to 32 recipients per batch. If a payment exceeds the disclosure threshold it becomes officer-decryptable;
        every payment adds to the auditor's encrypted period total.
      </p>
    </Card>
  );
}
