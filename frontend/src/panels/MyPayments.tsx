"use client";

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "../wallet";
import { AddressTag, Banner, Card, Reveal } from "../components/ui";
import { ADDRESSES } from "../config";
import { getContracts, parseError } from "../lib/contracts";
import { decryptHandle, isUninitialized } from "../lib/decrypt";
import { formatCusd } from "../lib/format";

type Item = { logId: bigint; amount: string; timestamp: number; periodId: bigint };

export default function MyPaymentsPanel() {
  const { signer, address } = useWallet();
  const [items, setItems] = useState<Item[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!signer || !address) return;
    setErr(null);
    try {
      const { vault } = getContracts(signer);
      const ids: bigint[] = await vault.logIdsOf(address);
      const out: Item[] = [];
      for (const id of ids) {
        const li = await vault.getLineItem(id);
        out.push({ logId: id, amount: li.amount, timestamp: Number(li.timestamp), periodId: li.periodId });
      }
      setItems(out);
    } catch (e) {
      setErr(parseError(e));
    }
  }, [signer, address]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Card title="My payments" subtitle="Confidential line items addressed to your wallet. Decrypt each to reveal the amount — only you can.">
      {err && <Banner kind="error">{err}</Banner>}
      {items && items.length === 0 && <p className="muted">No payments to your address yet.</p>}
      {!items && <p className="muted">Loading…</p>}
      {items?.map((it) => (
        <div className="row" key={it.logId.toString()}>
          <div className="row-main">
            <span>Payment #{it.logId.toString()}</span>
            <span className="muted">
              {new Date(it.timestamp * 1000).toLocaleString()} · period {it.periodId.toString()}
            </span>
          </div>
          {isUninitialized(it.amount) ? (
            <span className="muted">no value</span>
          ) : (
            <Reveal
              hiddenLabel="•••••• cUSD"
              load={async () => formatCusd(await decryptHandle(it.amount, ADDRESSES.vault, signer!, [ADDRESSES.vault, ADDRESSES.token]))}
            />
          )}
        </div>
      ))}
      <p className="help" style={{ marginTop: 12 }}>
        Connected as <AddressTag value={address ?? ""} />. Decryption requires a one-time EIP-712 signature authorizing
        the relayer for this session.
      </p>
    </Card>
  );
}
