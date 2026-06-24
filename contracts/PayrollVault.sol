// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, ebool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {CompliantConfidentialToken} from "./CompliantConfidentialToken.sol";

/// @title PayrollVault
/// @notice Aegis treasury + programmable-compliance payment engine. The company (owner) funds the
///         vault with confidential cUSD, then disburses encrypted payroll/vendor batches. Every
///         amount stays encrypted end-to-end; selective decryption is granted by policy:
///           • recipient   → can decrypt their own line item;
///           • officer      → can decrypt a THRESHOLD-GATED disclosure handle (real amount only when
///                            the payment exceeds `disclosureThreshold`, otherwise an encrypted 0);
///           • auditor      → can decrypt the encrypted running TOTAL per period, never line items.
///
/// @dev THE core FHEVM constraint: you cannot branch Solidity control flow on an encrypted bool, so
///      "reveal to the officer only when amount > threshold" is NOT an `if`. Instead the officer is
///      granted ACL UNCONDITIONALLY over `disclosed = FHE.select(amount > threshold, amount, 0)`.
///      The grant always runs; the *content* is cryptographically conditional. A test asserts that a
///      below-threshold disclosure decrypts to exactly 0.
contract PayrollVault is ZamaEthereumConfig, Ownable2Step, ReentrancyGuard {
    /// @notice The confidential stablecoin used for disbursements.
    CompliantConfidentialToken public immutable token;

    /// @notice Maximum recipients per `payBatch` call (bounds gas / encrypted-input size).
    uint256 public constant MAX_BATCH = 32;

    /// @dev An immutable record of one confidential disbursement.
    struct LineItem {
        address recipient; // public counterparty (addresses are not private)
        euint64 amount; // actual transferred amount — recipient-decryptable
        euint64 disclosed; // threshold-gated handle — officer-decryptable (real amount or 0)
        uint64 timestamp; // block time of payment
        uint256 periodId; // reporting period this item belongs to
    }

    // ---- Compliance policy ----
    uint64 public disclosureThreshold; // amounts strictly greater than this are disclosed to the officer
    address public complianceOfficer;
    address public auditor;

    // ---- Reporting periods ----
    uint256 public currentPeriodId;
    mapping(uint256 periodId => euint64) private _periodAggregate;
    mapping(uint256 periodId => bool) private _periodInitialized;

    // ---- Audit log ----
    LineItem[] private _auditLog;
    mapping(address recipient => uint256[]) private _recipientLogIds;

    event PolicySet(uint64 disclosureThreshold, address indexed complianceOfficer, address indexed auditor);
    event PeriodRolled(uint256 indexed newPeriodId);
    event PaymentMade(uint256 indexed logId, address indexed recipient, uint256 indexed periodId);

    error LengthMismatch();
    error EmptyBatch();
    error BatchTooLarge(uint256 size);
    error PolicyNotSet();
    error ZeroAddress();
    error UnknownLogId(uint256 logId);

    /// @param token_ The deployed CompliantConfidentialToken.
    /// @param initialOwner The company/DAO treasury owner.
    constructor(CompliantConfidentialToken token_, address initialOwner) Ownable(initialOwner) {
        if (address(token_) == address(0) || initialOwner == address(0)) revert ZeroAddress();
        token = token_;
    }

    /// @notice Set the compliance policy: disclosure threshold (in cUSD base units, 6 decimals),
    ///         the compliance officer, and the auditor.
    function setPolicy(uint64 disclosureThreshold_, address complianceOfficer_, address auditor_) external onlyOwner {
        if (complianceOfficer_ == address(0) || auditor_ == address(0)) revert ZeroAddress();
        disclosureThreshold = disclosureThreshold_;
        complianceOfficer = complianceOfficer_;
        auditor = auditor_;
        emit PolicySet(disclosureThreshold_, complianceOfficer_, auditor_);
    }

    /// @notice Close the current reporting period and start a new one (e.g. monthly payroll runs).
    function rollPeriod() external onlyOwner {
        currentPeriodId += 1;
        emit PeriodRolled(currentPeriodId);
    }

    /// @notice Disburse a confidential payroll/vendor batch from the vault's cUSD treasury.
    /// @param recipients Plaintext recipient addresses (must be KYC-attested in the token).
    /// @param encryptedAmounts Encrypted per-recipient amounts (handles from one batched encryption).
    /// @param inputProof The single input proof covering all handles in `encryptedAmounts`.
    /// @dev Encrypt client-side against THIS vault and the calling owner:
    ///      `createEncryptedInput(vaultAddress, ownerAddress).add64(a0).add64(a1)…encrypt()`.
    function payBatch(
        address[] calldata recipients,
        externalEuint64[] calldata encryptedAmounts,
        bytes calldata inputProof
    ) external onlyOwner nonReentrant {
        uint256 n = recipients.length;
        if (n != encryptedAmounts.length) revert LengthMismatch();
        if (n == 0) revert EmptyBatch();
        if (n > MAX_BATCH) revert BatchTooLarge(n);
        if (complianceOfficer == address(0) || auditor == address(0)) revert PolicyNotSet();

        uint256 pid = currentPeriodId;
        uint64 threshold = disclosureThreshold;

        for (uint256 i = 0; i < n; i++) {
            address recipient = recipients[i];
            if (recipient == address(0)) revert ZeroAddress();

            // Import the encrypted amount (bound to this vault + msg.sender) and authorize the token to use it.
            euint64 amount = FHE.fromExternal(encryptedAmounts[i], inputProof);
            FHE.allowTransient(amount, address(token));

            // Pay from the vault's own confidential balance; `sent` is the ACTUAL amount moved
            // (FHESafeMath silently sends 0 on insufficient balance — we record what truly moved).
            euint64 sent = token.confidentialTransfer(recipient, amount);
            FHE.allowThis(sent);
            FHE.allow(sent, recipient); // recipient can decrypt their own line item

            // Threshold-gated selective disclosure to the compliance officer (unconditional ACL grant).
            ebool over = FHE.gt(sent, FHE.asEuint64(threshold));
            euint64 disclosed = FHE.select(over, sent, FHE.asEuint64(0));
            FHE.allowThis(disclosed);
            FHE.allow(disclosed, complianceOfficer);

            // Encrypted running total for the auditor. The aggregate is ALWAYS a fresh ciphertext
            // (output of an add), so it never aliases an individual line item's handle — otherwise
            // granting the auditor ACL on the first payment's aggregate would leak that line item.
            euint64 prev = _periodInitialized[pid] ? _periodAggregate[pid] : FHE.asEuint64(0);
            euint64 agg = FHE.add(prev, sent);
            _periodInitialized[pid] = true;
            FHE.allowThis(agg);
            FHE.allow(agg, auditor);
            _periodAggregate[pid] = agg;

            uint256 logId = _auditLog.length;
            _auditLog.push(
                LineItem({
                    recipient: recipient,
                    amount: sent,
                    disclosed: disclosed,
                    timestamp: uint64(block.timestamp),
                    periodId: pid
                })
            );
            _recipientLogIds[recipient].push(logId);
            emit PaymentMade(logId, recipient, pid);
        }
    }

    // ---------------------------------------------------------------------
    //  Views — return encrypted handles. Only ACL-authorized parties can
    //  actually decrypt them off-chain via the relayer SDK (userDecrypt).
    // ---------------------------------------------------------------------

    /// @notice Number of recorded line items.
    function auditLogLength() external view returns (uint256) {
        return _auditLog.length;
    }

    /// @notice Full line item by id. `amount` is recipient-decryptable; `disclosed` is officer-decryptable.
    function getLineItem(
        uint256 logId
    ) external view returns (address recipient, euint64 amount, euint64 disclosed, uint64 timestamp, uint256 periodId) {
        if (logId >= _auditLog.length) revert UnknownLogId(logId);
        LineItem storage li = _auditLog[logId];
        return (li.recipient, li.amount, li.disclosed, li.timestamp, li.periodId);
    }

    /// @notice The officer-decryptable disclosure handle for a line item.
    function getDisclosure(uint256 logId) external view returns (euint64) {
        if (logId >= _auditLog.length) revert UnknownLogId(logId);
        return _auditLog[logId].disclosed;
    }

    /// @notice The auditor-decryptable encrypted total for a reporting period.
    function getPeriodAggregate(uint256 periodId) external view returns (euint64) {
        return _periodAggregate[periodId];
    }

    /// @notice Log ids paid to a given recipient (for the recipient wallet view).
    function logIdsOf(address recipient) external view returns (uint256[] memory) {
        return _recipientLogIds[recipient];
    }

    /// @notice The vault's own confidential cUSD balance handle.
    /// @dev ACL-bound to the vault contract; use {discloseTreasuryTo} to let an EOA decrypt it.
    function treasuryBalance() external view returns (euint64) {
        return token.confidentialBalanceOf(address(this));
    }

    /// @notice Grant `viewer` permission to decrypt the vault's current treasury balance.
    /// @dev Lets the owner reveal the treasury total to themselves / the board without making it
    ///      public. The vault re-grants ACL on a handle it already controls (as the balance holder).
    function discloseTreasuryTo(address viewer) external onlyOwner {
        if (viewer == address(0)) revert ZeroAddress();
        euint64 bal = token.confidentialBalanceOf(address(this));
        FHE.allow(bal, viewer);
    }
}
