// Chain + contract configuration. Addresses come from `.env` (see .env.example), populated after
// `npx hardhat deploy --network sepolia`.

export const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID ?? 11155111);
export const CHAIN_ID_HEX = "0x" + CHAIN_ID.toString(16);

// Deployed on Ethereum Sepolia (wired in code — no .env required; env still overrides if set).
export const ADDRESSES = {
  registry: (import.meta.env.VITE_ATTESTATION_REGISTRY ?? "0x296C4131fc1Cea11BEa41624415d23b3D3A8Dd66") as string,
  token: (import.meta.env.VITE_TOKEN ?? "0xb4DC9e8459c476478014e7b3BddC1017bCB5Ebd8") as string,
  vault: (import.meta.env.VITE_PAYROLL_VAULT ?? "0xA8c84dBD9D33e2b0d31Aae1232bf661FF653CB2A") as string,
};

export function addressesConfigured(): boolean {
  const ok = (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a) && a !== "0x0000000000000000000000000000000000000000";
  return ok(ADDRESSES.registry) && ok(ADDRESSES.token) && ok(ADDRESSES.vault);
}

// Used to add Sepolia to the wallet if missing.
export const SEPOLIA_PARAMS = {
  chainId: "0xaa36a7",
  chainName: "Sepolia",
  nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"],
  blockExplorerUrls: ["https://sepolia.etherscan.io"],
};

export const EXPLORER = "https://sepolia.etherscan.io";
