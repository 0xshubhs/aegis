"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "../wallet";
import { AddressTag, Banner, Card, Reveal } from "../components/ui";
import { ADDRESSES } from "../config";
import { getContracts, parseError } from "../lib/contracts";
import { decryptHandle, isUninitialized } from "../lib/decrypt";
import { formatCusd } from "../lib/format";

export default function AuditorPanel() {
  const { signer, address } = useWallet();
  const [periods, setPeriods] = useState<{ id: number; handle: string }[] | null>(null);
  const [auditor, setAuditor] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!signer) return;
    setErr(null);
    try {
      const { vault } = getContracts(signer);
      const [cur, aud] = await Promise.all([vault.currentPeriodId(), vault.auditor()]);
      setAuditor(aud);
      const current = Number(cur);
      const out: { id: number; handle: string }[] = [];
      for (let p = 0; p <= current; p++) {
        const handle: string = await vault.getPeriodAggregate(p);
        out.push({ id: p, handle });
      }
      setPeriods(out.reverse());
    } catch (e) {
      setErr(parseError(e));
    }
  }, [signer]);

  useEffect(() => {
    load();
  }, [load]);

  const isAuditor = !!auditor && !!address && auditor.toLowerCase() === address.toLowerCase();

  return (
    <Card
      title="Auditor dashboard"
      subtitle="Decrypt the encrypted total disbursed per reporting period — without ever seeing an individual salary."
    >
      {auditor && !isAuditor && (
        <Banner kind="info">
          Aggregate access is granted to the auditor account <AddressTag value={auditor} />. Connect as that account to
          decrypt totals.
        </Banner>
      )}
      {err && <Banner kind="error">{err}</Banner>}
      {!periods && <p className="muted">Loading periods…</p>}
      {periods?.map((p) => (
        <div className="row" key={p.id}>
          <div className="row-main">
            <span>Reporting period {p.id}</span>
            <span className="muted">Encrypted sum of all payments in the period</span>
          </div>
          {isUninitialized(p.handle) ? (
            <span className="muted">no payments</span>
          ) : (
            <Reveal
              hiddenLabel="•••••• cUSD"
              load={async () => formatCusd(await decryptHandle(p.handle, ADDRESSES.vault, signer!, [ADDRESSES.vault, ADDRESSES.token]))}
            />
          )}
        </div>
      ))}
      <p className="help" style={{ marginTop: 12 }}>
        Each period total is a fresh ciphertext derived by homomorphic addition — it is never aliased to any single
        line-item handle, so decrypting the total cannot reveal an individual payment.
      </p>
    </Card>
  );
}
