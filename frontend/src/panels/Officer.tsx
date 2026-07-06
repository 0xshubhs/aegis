"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "../wallet";
import { AddressTag, Banner, Card, Pill, Reveal } from "../components/ui";
import { ADDRESSES } from "../config";
import { getContracts, parseError } from "../lib/contracts";
import { decryptHandle } from "../lib/decrypt";
import { formatCusd } from "../lib/format";

type Entry = { logId: number; recipient: string; disclosed: string; timestamp: number; periodId: bigint };

export default function OfficerPanel() {
  const { signer, address } = useWallet();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [officer, setOfficer] = useState<string | null>(null);
  const [threshold, setThreshold] = useState<bigint>(0n);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!signer) return;
    setErr(null);
    try {
      const { vault } = getContracts(signer);
      const [len, off, thr] = await Promise.all([vault.auditLogLength(), vault.complianceOfficer(), vault.disclosureThreshold()]);
      setOfficer(off);
      setThreshold(thr);
      const total = Number(len);
      const start = Math.max(0, total - 50); // last 50
      const out: Entry[] = [];
      for (let i = total - 1; i >= start; i--) {
        const li = await vault.getLineItem(i);
        out.push({ logId: i, recipient: li.recipient, disclosed: li.disclosed, timestamp: Number(li.timestamp), periodId: li.periodId });
      }
      setEntries(out);
    } catch (e) {
      setErr(parseError(e));
    }
  }, [signer]);

  useEffect(() => {
    load();
  }, [load]);

  const isOfficer = !!officer && !!address && officer.toLowerCase() === address.toLowerCase();

  return (
    <Card
      title="Compliance officer dashboard"
      subtitle={`Threshold-gated disclosure. Payments above ${formatCusd(threshold)} decrypt to their real amount; below, they decrypt to 0.`}
    >
      {officer && !isOfficer && (
        <Banner kind="info">
          Selective disclosure is granted to the officer account <AddressTag value={officer} />. Connect as that account
          to decrypt.
        </Banner>
      )}
      {err && <Banner kind="error">{err}</Banner>}
      {entries && entries.length === 0 && <p className="muted">No payments recorded yet.</p>}
      {!entries && <p className="muted">Loading audit log…</p>}
      {entries?.map((e) => (
        <div className="row" key={e.logId}>
          <div className="row-main">
            <span>
              Item #{e.logId} → <AddressTag value={e.recipient} />
            </span>
            <span className="muted">
              {new Date(e.timestamp * 1000).toLocaleString()} · period {e.periodId.toString()}
            </span>
          </div>
          <Reveal
            hiddenLabel="•••••• cUSD"
            load={async () => {
              const v = await decryptHandle(e.disclosed, ADDRESSES.vault, signer!, [ADDRESSES.vault, ADDRESSES.token]);
              return v === 0n ? "0 cUSD · below threshold" : formatCusd(v);
            }}
            render={(v) => (v.startsWith("0 cUSD") ? <Pill tone="muted">{v}</Pill> : <strong>{v}</strong>)}
          />
        </div>
      ))}
      <p className="help" style={{ marginTop: 12 }}>
        A below-threshold item decrypting to exactly <code>0</code> is the proof that disclosure is cryptographically
        conditional — the officer is granted access unconditionally, but the ciphertext only holds the real amount when
        policy triggers.
      </p>
    </Card>
  );
}
