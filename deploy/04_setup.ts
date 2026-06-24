import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

/**
 * Demo wiring so a fresh deployment is immediately usable:
 *  - attest the vault (it must be a verified holder to custody cUSD),
 *  - attest any demo recipients,
 *  - set the compliance policy (disclosure threshold, officer, auditor),
 *  - mint an initial confidential treasury into the vault.
 *
 * NOTE: FHE operations (mint) inside a deploy script require a coprocessor, which is only available
 * on `--network localhost` (a standalone `hardhat node`) or `--network sepolia`. On the in-process
 * `hardhat` network the contracts still deploy and the non-FHE wiring runs; mint is skipped (use the
 * `aegis:mint` task, or the test suite, which run the mock directly).
 *
 * Tunable via env:
 *  - AEGIS_THRESHOLD   (cUSD base units, 6 decimals; default 10_000_000 == 10 cUSD)
 *  - AEGIS_TREASURY    (cUSD base units; default 1_000_000_000 == 1,000 cUSD)
 *  - AEGIS_RECIPIENTS  (comma-separated addresses to KYC-attest for the demo)
 */
const ISO_US = 840;

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { ethers, fhevm, getNamedAccounts, deployments } = hre;
  const { deployer, complianceOfficer, auditor } = await getNamedAccounts();

  const registry = await ethers.getContractAt(
    "AttestationRegistry",
    (await deployments.get("AttestationRegistry")).address,
  );
  const token = await ethers.getContractAt(
    "CompliantConfidentialToken",
    (await deployments.get("CompliantConfidentialToken")).address,
  );
  const vault = await ethers.getContractAt("PayrollVault", (await deployments.get("PayrollVault")).address);

  const vaultAddr = await vault.getAddress();
  const threshold = BigInt(process.env.AEGIS_THRESHOLD ?? "10000000"); // 10 cUSD
  const treasury = BigInt(process.env.AEGIS_TREASURY ?? "1000000000"); // 1,000 cUSD

  // 1. Attest the vault so it can hold cUSD.
  if (!(await registry.isVerified(vaultAddr))) {
    await (await registry.attest(vaultAddr, 0, ISO_US)).wait();
    console.log(`Attested vault ${vaultAddr}`);
  }

  // 2. Attest any demo recipients passed via AEGIS_RECIPIENTS.
  const recipients = (process.env.AEGIS_RECIPIENTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => ethers.isAddress(s));
  for (const r of recipients) {
    if (!(await registry.isVerified(r))) {
      await (await registry.attest(r, 0, ISO_US)).wait();
      console.log(`Attested recipient ${r}`);
    }
  }

  // 3. Set the compliance policy.
  await (await vault.setPolicy(threshold, complianceOfficer, auditor)).wait();
  console.log(`Policy set: threshold=${threshold} officer=${complianceOfficer} auditor=${auditor}`);

  // 4. Mint the initial confidential treasury into the vault (FHE op — coprocessor required).
  const coprocessorAvailable = hre.network.name === "localhost" || hre.network.name === "sepolia";
  if (coprocessorAvailable) {
    await fhevm.initializeCLIApi();
    await (await token.mint(vaultAddr, treasury)).wait();
    console.log(`Minted treasury ${treasury} cUSD base units to the vault`);
  } else {
    console.log(
      `Skipped treasury mint on the in-process 'hardhat' network. ` +
        `Deploy with --network localhost or --network sepolia, or run: npx hardhat aegis:mint --to ${vaultAddr} --amount ${treasury}`,
    );
  }

  console.log(`\nAegis is wired. deployer=${deployer}`);
};

export default func;
func.id = "aegis_demo_setup";
func.tags = ["Setup", "Aegis"];
func.dependencies = ["PayrollVault"];
