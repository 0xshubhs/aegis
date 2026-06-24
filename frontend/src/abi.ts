// Human-readable ABI fragments (ethers v6). euint64/externalEuint64 handles are bytes32 on the wire.

// Shared custom errors so ethers can decode reverts into readable names.
const OWNABLE_ERRORS = ["error OwnableUnauthorizedAccount(address account)", "error ZeroAddress()"];

export const REGISTRY_ABI = [
  "function attest(address account, uint64 validUntil, uint16 countryCode)",
  "function revoke(address account)",
  "function isVerified(address account) view returns (bool)",
  "function isAttester(address attester) view returns (bool)",
  "function setAttester(address attester, bool allowed)",
  "function owner() view returns (address)",
  "error NotAttester(address caller)",
  ...OWNABLE_ERRORS,
];

export const TOKEN_ABI = [
  "function mint(address to, uint64 amount)",
  "function setFrozen(address account, bool frozen)",
  "function isFrozen(address account) view returns (bool)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function setOperator(address operator, uint48 until)",
  "function isOperator(address holder, address spender) view returns (bool)",
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function owner() view returns (address)",
  "error UserRestricted(address account)",
  ...OWNABLE_ERRORS,
];

export const VAULT_ABI = [
  "function setPolicy(uint64 disclosureThreshold, address complianceOfficer, address auditor)",
  "function rollPeriod()",
  "function payBatch(address[] recipients, bytes32[] encryptedAmounts, bytes inputProof)",
  "function disclosureThreshold() view returns (uint64)",
  "function complianceOfficer() view returns (address)",
  "function auditor() view returns (address)",
  "function currentPeriodId() view returns (uint256)",
  "function auditLogLength() view returns (uint256)",
  "function getLineItem(uint256 logId) view returns (address recipient, bytes32 amount, bytes32 disclosed, uint64 timestamp, uint256 periodId)",
  "function getDisclosure(uint256 logId) view returns (bytes32)",
  "function getPeriodAggregate(uint256 periodId) view returns (bytes32)",
  "function logIdsOf(address recipient) view returns (uint256[])",
  "function treasuryBalance() view returns (bytes32)",
  "function discloseTreasuryTo(address viewer)",
  "function owner() view returns (address)",
  "error LengthMismatch()",
  "error EmptyBatch()",
  "error BatchTooLarge(uint256 size)",
  "error PolicyNotSet()",
  "error UnknownLogId(uint256 logId)",
  ...OWNABLE_ERRORS,
];
