import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";

import { AttestationRegistry, CompliantConfidentialToken, PayrollVault } from "../types";

const US = 840; // ISO-3166 numeric country code, just for flavor
const TREASURY = 1_000_000; // 1 cUSD in 6-decimal base units == 1,000,000

describe("Aegis", function () {
  let owner: HardhatEthersSigner;
  let officer: HardhatEthersSigner;
  let auditor: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;
  let outsider: HardhatEthersSigner;

  let registry: AttestationRegistry;
  let token: CompliantConfidentialToken;
  let vault: PayrollVault;
  let tokenAddr: string;
  let vaultAddr: string;

  before(async function () {
    [owner, officer, auditor, alice, bob, outsider] = await ethers.getSigners();
  });

  beforeEach(async function () {
    // These suites exercise FHE decryption and only run on the in-process mock coprocessor.
    if (!fhevm.isMock) {
      console.warn("Aegis tests require the FHEVM mock; skipping on a live network.");
      this.skip();
    }

    const Registry = await ethers.getContractFactory("AttestationRegistry");
    registry = (await Registry.deploy(owner.address)) as AttestationRegistry;

    const Token = await ethers.getContractFactory("CompliantConfidentialToken");
    token = (await Token.deploy(
      "Compliant USD",
      "cUSD",
      "https://aegis.example/cusd.json",
      await registry.getAddress(),
      owner.address,
    )) as CompliantConfidentialToken;
    tokenAddr = await token.getAddress();

    const Vault = await ethers.getContractFactory("PayrollVault");
    vault = (await Vault.deploy(tokenAddr, owner.address)) as PayrollVault;
    vaultAddr = await vault.getAddress();

    // KYC the token holders (vault is a holder; officer/auditor are not).
    await (await registry.attest(vaultAddr, 0, US)).wait();
    await (await registry.attest(alice.address, 0, US)).wait();
    await (await registry.attest(bob.address, 0, US)).wait();

    await (await vault.setPolicy(1000, officer.address, auditor.address)).wait();
    await (await token.mint(vaultAddr, TREASURY)).wait();
  });

  async function encryptAmounts(values: number[]) {
    const input = fhevm.createEncryptedInput(vaultAddr, owner.address);
    for (const v of values) input.add64(v);
    return input.encrypt();
  }

  it("treasury is funded and the owner can disclose-and-decrypt it", async function () {
    await (await vault.discloseTreasuryTo(owner.address)).wait();
    const bal = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await vault.treasuryBalance(),
      tokenAddr,
      owner,
    );
    expect(bal).to.eq(TREASURY);
  });

  it("recipients can decrypt ONLY their own line item amount", async function () {
    const enc = await encryptAmounts([500, 50_000]);
    await (
      await vault.payBatch([alice.address, bob.address], [enc.handles[0], enc.handles[1]], enc.inputProof)
    ).wait();

    const aliceItem = await vault.getLineItem(0);
    const bobItem = await vault.getLineItem(1);

    expect(await fhevm.userDecryptEuint(FhevmType.euint64, aliceItem.amount, vaultAddr, alice)).to.eq(500);
    expect(await fhevm.userDecryptEuint(FhevmType.euint64, bobItem.amount, vaultAddr, bob)).to.eq(50_000);

    // Bob is NOT allowed to decrypt Alice's amount.
    await expect(
      fhevm.userDecryptEuint(FhevmType.euint64, aliceItem.amount, vaultAddr, bob),
    ).to.be.rejected;
  });

  it("THE compliance invariant: below-threshold disclosure == 0, above-threshold == real amount", async function () {
    // threshold is 1000; 500 is below, 50000 is above.
    const enc = await encryptAmounts([500, 50_000]);
    await (
      await vault.payBatch([alice.address, bob.address], [enc.handles[0], enc.handles[1]], enc.inputProof)
    ).wait();

    const discBelow = await fhevm.userDecryptEuint(FhevmType.euint64, await vault.getDisclosure(0), vaultAddr, officer);
    const discAbove = await fhevm.userDecryptEuint(FhevmType.euint64, await vault.getDisclosure(1), vaultAddr, officer);

    expect(discBelow).to.eq(0); // ← the "wow" moment: officer sees 0 for a sub-threshold payment
    expect(discAbove).to.eq(50_000); // ← officer sees the real amount only above threshold
  });

  it("auditor decrypts the encrypted period TOTAL without seeing line items", async function () {
    const enc = await encryptAmounts([500, 50_000, 9_500]);
    await (
      await vault.payBatch(
        [alice.address, bob.address, alice.address],
        [enc.handles[0], enc.handles[1], enc.handles[2]],
        enc.inputProof,
      )
    ).wait();

    const total = await fhevm.userDecryptEuint(FhevmType.euint64, await vault.getPeriodAggregate(0), vaultAddr, auditor);
    expect(total).to.eq(60_000);

    // The auditor cannot decrypt an individual line item.
    await expect(
      fhevm.userDecryptEuint(FhevmType.euint64, (await vault.getLineItem(0)).amount, vaultAddr, auditor),
    ).to.be.rejected;
  });

  it("aggregates are tracked per reporting period", async function () {
    let enc = await encryptAmounts([2_000]);
    await (await vault.payBatch([alice.address], [enc.handles[0]], enc.inputProof)).wait();
    await (await vault.rollPeriod()).wait();
    enc = await encryptAmounts([7_000]);
    await (await vault.payBatch([bob.address], [enc.handles[0]], enc.inputProof)).wait();

    const p0 = await fhevm.userDecryptEuint(FhevmType.euint64, await vault.getPeriodAggregate(0), vaultAddr, auditor);
    const p1 = await fhevm.userDecryptEuint(FhevmType.euint64, await vault.getPeriodAggregate(1), vaultAddr, auditor);
    expect(p0).to.eq(2_000);
    expect(p1).to.eq(7_000);
  });

  it("logIdsOf returns a recipient's payment history", async function () {
    const enc = await encryptAmounts([100, 200, 300]);
    await (
      await vault.payBatch(
        [alice.address, bob.address, alice.address],
        [enc.handles[0], enc.handles[1], enc.handles[2]],
        enc.inputProof,
      )
    ).wait();
    const aliceLogs = await vault.logIdsOf(alice.address);
    expect(aliceLogs.map((x) => Number(x))).to.deep.eq([0, 2]);
  });

  describe("access control & validation", function () {
    it("only the owner can payBatch", async function () {
      const enc = await encryptAmounts([100]);
      await expect(
        vault.connect(alice).payBatch([alice.address], [enc.handles[0]], enc.inputProof),
      ).to.be.revertedWithCustomError(vault, "OwnableUnauthorizedAccount");
    });

    it("reverts on array length mismatch", async function () {
      const enc = await encryptAmounts([100, 200]);
      await expect(
        vault.payBatch([alice.address], [enc.handles[0], enc.handles[1]], enc.inputProof),
      ).to.be.revertedWithCustomError(vault, "LengthMismatch");
    });

    it("reverts on an empty batch", async function () {
      await expect(vault.payBatch([], [], "0x")).to.be.revertedWithCustomError(vault, "EmptyBatch");
    });

    it("reverts when the policy is not set", async function () {
      const Vault = await ethers.getContractFactory("PayrollVault");
      const fresh = (await Vault.deploy(tokenAddr, owner.address)) as PayrollVault;
      await (await registry.attest(await fresh.getAddress(), 0, US)).wait();
      await (await token.mint(await fresh.getAddress(), 1000)).wait();
      const input = fresh.connect(owner);
      const enc = await fhevm.createEncryptedInput(await fresh.getAddress(), owner.address).add64(100).encrypt();
      await expect(
        input.payBatch([alice.address], [enc.handles[0]], enc.inputProof),
      ).to.be.revertedWithCustomError(fresh, "PolicyNotSet");
    });
  });

  describe("token compliance gating", function () {
    it("blocks minting to a non-attested address", async function () {
      await expect(token.mint(outsider.address, 100)).to.be.revertedWithCustomError(token, "UserRestricted");
    });

    it("owner can freeze an attested account (censorship control)", async function () {
      await (await token.setFrozen(alice.address, true)).wait();
      expect(await token.isFrozen(alice.address)).to.eq(true);
      await expect(token.mint(alice.address, 100)).to.be.revertedWithCustomError(token, "UserRestricted");
      await (await token.setFrozen(alice.address, false)).wait();
      await expect(token.mint(alice.address, 100)).to.not.be.reverted;
    });

    it("only the owner can mint and set policy", async function () {
      await expect(token.connect(alice).mint(bob.address, 1)).to.be.revertedWithCustomError(
        token,
        "OwnableUnauthorizedAccount",
      );
      await expect(
        vault.connect(alice).setPolicy(1, officer.address, auditor.address),
      ).to.be.revertedWithCustomError(vault, "OwnableUnauthorizedAccount");
    });
  });
});
