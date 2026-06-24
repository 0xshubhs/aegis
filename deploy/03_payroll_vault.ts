import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy, get } = hre.deployments;

  const token = await get("CompliantConfidentialToken");

  const vault = await deploy("PayrollVault", {
    from: deployer,
    args: [token.address, deployer],
    log: true,
  });

  console.log(`PayrollVault: ${vault.address}`);
};

export default func;
func.id = "deploy_payroll_vault";
func.tags = ["PayrollVault", "Aegis"];
func.dependencies = ["CompliantConfidentialToken"];
