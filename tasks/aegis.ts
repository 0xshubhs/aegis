import { FhevmType } from "@fhevm/hardhat-plugin";
import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

/**
 * Aegis CLI — exercises the full confidential-payroll flow against --network localhost or --network sepolia.
 *
 *   npx hardhat --network localhost deploy
 *   npx hardhat --network localhost aegis:addresses
 *   npx hardhat --network localhost aegis:attest --account 0x...
 *   npx hardhat --network localhost aegis:mint --to <vault> --amount 1000000000
 *   npx hardhat --network localhost aegis:pay --recipients 0xAAA,0xBBB --amounts 500,50000000
 *   npx hardhat --network localhost aegis:disclosure --id 0           # officer view
 *   npx hardhat --network localhost aegis:aggregate --period 0        # auditor view
 *   npx hardhat --network localhost aegis:treasury                    # owner view
 */

async function getContracts(hre: any) {
  const { ethers, deployments } = hre;
  const registry = await ethers.getContractAt("AttestationRegistry", (await deployments.get("AttestationRegistry")).address);
  const token = await ethers.getContractAt("CompliantConfidentialToken", (await deployments.get("CompliantConfidentialToken")).address);
  const vault = await ethers.getContractAt("PayrollVault", (await deployments.get("PayrollVault")).address);
  return { registry, token, vault };
}

task("aegis:addresses", "Prints the deployed Aegis contract addresses").setAction(async function (_args, hre) {
  for (const name of ["AttestationRegistry", "CompliantConfidentialToken", "PayrollVault"]) {
    try {
      const d = await hre.deployments.get(name);
      console.log(`${name}: ${d.address}`);
    } catch {
      console.log(`${name}: <not deployed>`);
    }
  }
});

task("aegis:attest", "KYC-attest an account in the registry")
  .addParam("account", "Address to attest")
  .setAction(async function (args: TaskArguments, hre) {
    const { registry } = await getContracts(hre);
    await (await registry.attest(args.account, 0, 840)).wait();
    console.log(`Attested ${args.account}`);
  });

task("aegis:mint", "Mint cUSD (6-decimal base units) to an address")
  .addParam("to", "Recipient address")
  .addParam("amount", "Amount in base units")
  .setAction(async function (args: TaskArguments, hre) {
    await hre.fhevm.initializeCLIApi();
    const { token } = await getContracts(hre);
    await (await token.mint(args.to, BigInt(args.amount))).wait();
    console.log(`Minted ${args.amount} cUSD base units to ${args.to}`);
  });

task("aegis:set-policy", "Set the vault compliance policy")
  .addParam("threshold", "Disclosure threshold (base units)")
  .addParam("officer", "Compliance officer address")
  .addParam("auditor", "Auditor address")
  .setAction(async function (args: TaskArguments, hre) {
    const { vault } = await getContracts(hre);
    await (await vault.setPolicy(BigInt(args.threshold), args.officer, args.auditor)).wait();
    console.log(`Policy set.`);
  });

task("aegis:pay", "Submit a confidential payroll batch")
  .addParam("recipients", "Comma-separated recipient addresses")
  .addParam("amounts", "Comma-separated amounts (base units), aligned with recipients")
  .setAction(async function (args: TaskArguments, hre) {
    const { ethers, fhevm } = hre;
    await fhevm.initializeCLIApi();
    const { vault } = await getContracts(hre);
    const vaultAddr = await vault.getAddress();
    const signers = await ethers.getSigners();
    const owner = signers[0];

    const recipients: string[] = args.recipients.split(",").map((s: string) => s.trim());
    const amounts: bigint[] = args.amounts.split(",").map((s: string) => BigInt(s.trim()));
    if (recipients.length !== amounts.length) throw new Error("recipients and amounts length mismatch");

    const input = fhevm.createEncryptedInput(vaultAddr, owner.address);
    for (const a of amounts) input.add64(a);
    const enc = await input.encrypt();

    const tx = await vault.connect(owner).payBatch(recipients, enc.handles, enc.inputProof);
    console.log(`payBatch tx: ${tx.hash}`);
    await tx.wait();
    console.log(`Paid ${recipients.length} recipient(s) confidentially.`);
  });

task("aegis:disclosure", "Officer: decrypt the threshold-gated disclosure for a line item")
  .addParam("id", "Line item log id")
  .addOptionalParam("signer", "Signer index (default 1 = complianceOfficer)")
  .setAction(async function (args: TaskArguments, hre) {
    const { ethers, fhevm } = hre;
    await fhevm.initializeCLIApi();
    const { vault } = await getContracts(hre);
    const vaultAddr = await vault.getAddress();
    const signers = await ethers.getSigners();
    const officer = signers[args.signer ? parseInt(args.signer) : 1];

    const handle = await vault.getDisclosure(BigInt(args.id));
    const clear = await fhevm.userDecryptEuint(FhevmType.euint64, handle, vaultAddr, officer);
    console.log(`Disclosure for item ${args.id}: ${clear} (0 means below the disclosure threshold)`);
  });

task("aegis:aggregate", "Auditor: decrypt the encrypted period total")
  .addParam("period", "Reporting period id")
  .addOptionalParam("signer", "Signer index (default 2 = auditor)")
  .setAction(async function (args: TaskArguments, hre) {
    const { ethers, fhevm } = hre;
    await fhevm.initializeCLIApi();
    const { vault } = await getContracts(hre);
    const vaultAddr = await vault.getAddress();
    const signers = await ethers.getSigners();
    const auditor = signers[args.signer ? parseInt(args.signer) : 2];

    const handle = await vault.getPeriodAggregate(BigInt(args.period));
    const clear = await fhevm.userDecryptEuint(FhevmType.euint64, handle, vaultAddr, auditor);
    console.log(`Period ${args.period} total: ${clear} cUSD base units`);
  });

task("aegis:treasury", "Owner: disclose and decrypt the vault treasury balance").setAction(async function (_args, hre) {
  const { ethers, fhevm } = hre;
  await fhevm.initializeCLIApi();
  const { token, vault } = await getContracts(hre);
  const tokenAddr = await token.getAddress();
  const owner = (await ethers.getSigners())[0];

  await (await vault.discloseTreasuryTo(owner.address)).wait();
  const handle = await vault.treasuryBalance();
  const clear = await fhevm.userDecryptEuint(FhevmType.euint64, handle, tokenAddr, owner);
  console.log(`Treasury balance: ${clear} cUSD base units`);
});
