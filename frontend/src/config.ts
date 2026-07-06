// Chain + contract configuration. Addresses come from `.env` (see .env.example), populated after
// `npx hardhat deploy --network sepolia`.

export const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 11155111);
export const CHAIN_ID_HEX = "0x" + CHAIN_ID.toString(16);

// Deployed on Ethereum Sepolia (wired in code — no .env required; env still overrides if set).
export const ADDRESSES = {
  registry: (process.env.NEXT_PUBLIC_ATTESTATION_REGISTRY ?? "0xDbD0221953F92C0471c4d64D4CFc0DDE229d89eD") as string,
  token: (process.env.NEXT_PUBLIC_TOKEN ?? "0x7A50a43A3DAEbB52370d6F54D7731E67b12E230f") as string,
  vault: (process.env.NEXT_PUBLIC_PAYROLL_VAULT ?? "0x922065cbd8aF0c70d0d7dEEad4486B2F48b86367") as string,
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
