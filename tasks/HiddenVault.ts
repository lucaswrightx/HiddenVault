import { FhevmType } from "@fhevm/hardhat-plugin";
import { task } from "hardhat/config";
import type { TaskArguments } from "hardhat/types";

task("task:hiddenvault:address", "Prints the HiddenVault address").setAction(async function (_taskArguments: TaskArguments, hre) {
  const { deployments } = hre;
  const hiddenVault = await deployments.get("HiddenVault");
  console.log("HiddenVault address is " + hiddenVault.address);
});

task("task:hiddenvault:create-db", "Create an encrypted database with an address handle")
  .addParam("name", "Human readable database name")
  .addParam("access", "The clear address to encrypt (e.g. 0xabc...)")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers, fhevm } = hre;
    await fhevm.initializeCLIApi();

    const deployment = await deployments.get("HiddenVault");
    const contract = await ethers.getContractAt("HiddenVault", deployment.address);
    const signer = (await ethers.getSigners())[0];

    const encryptedInput = await fhevm
      .createEncryptedInput(deployment.address, signer.address)
      .addAddress(taskArguments.access)
      .encrypt();

    const tx = await contract
      .connect(signer)
      .createDatabase(taskArguments.name, encryptedInput.handles[0], encryptedInput.inputProof);
    await tx.wait();

    const databaseId = await contract.computeDatabaseId(signer.address, taskArguments.name);
    console.log(`Database created: ${taskArguments.name}`);
    console.log(`Database id: ${databaseId}`);
  });

task("task:hiddenvault:add-number", "Store an encrypted number in a database")
  .addParam("name", "Database name used during creation")
  .addParam("value", "Numeric value to encrypt")
  .addOptionalParam("label", "Label to describe the entry", "encrypted number")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers, fhevm } = hre;
    await fhevm.initializeCLIApi();

    const deployment = await deployments.get("HiddenVault");
    const contract = await ethers.getContractAt("HiddenVault", deployment.address);
    const signer = (await ethers.getSigners())[0];

    const value = BigInt(taskArguments.value);

    const databaseId = await contract.computeDatabaseId(signer.address, taskArguments.name);
    const encryptedInput = await fhevm
      .createEncryptedInput(deployment.address, signer.address)
      .add128(value)
      .encrypt();

    const tx = await contract
      .connect(signer)
      .storeEncryptedNumber(databaseId, encryptedInput.handles[0], encryptedInput.inputProof, taskArguments.label);
    await tx.wait();

    console.log(`Stored encrypted number '${taskArguments.label}' in database ${databaseId}`);
  });

task("task:hiddenvault:decrypt-number", "Decrypt a stored encrypted number")
  .addParam("name", "Database name used during creation")
  .addOptionalParam("index", "Index in the number array", "0")
  .setAction(async function (taskArguments: TaskArguments, hre) {
    const { deployments, ethers, fhevm } = hre;
    await fhevm.initializeCLIApi();

    const deployment = await deployments.get("HiddenVault");
    const contract = await ethers.getContractAt("HiddenVault", deployment.address);
    const signer = (await ethers.getSigners())[0];

    const databaseId = await contract.computeDatabaseId(signer.address, taskArguments.name);
    const entries = await contract.getNumberEntries(databaseId);
    const index = Number(taskArguments.index);
    if (index < 0 || index >= entries.length) {
      throw new Error(`Invalid index ${index}`);
    }

    const encryptedHandle = entries[index].encryptedValue;
    const decrypted = await fhevm.userDecryptEuint(FhevmType.euint128, encryptedHandle, deployment.address, signer);
    console.log(`Decrypted entry[${index}] = ${decrypted.toString()}`);
  });
