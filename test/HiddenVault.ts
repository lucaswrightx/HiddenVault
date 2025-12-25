import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { HiddenVault, HiddenVault__factory } from "../types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

type Signers = {
  owner: HardhatEthersSigner;
  other: HardhatEthersSigner;
};

async function deployFixture() {
  const factory = (await ethers.getContractFactory("HiddenVault")) as HiddenVault__factory;
  const contract = (await factory.deploy()) as HiddenVault;
  const address = await contract.getAddress();
  return { contract, address };
}

describe("HiddenVault", function () {
  let signers: Signers;
  let contract: HiddenVault;
  let contractAddress: string;

  before(async function () {
    const accounts: HardhatEthersSigner[] = await ethers.getSigners();
    signers = { owner: accounts[0], other: accounts[1] };
  });

  beforeEach(async function () {
    if (!fhevm.isMock) {
      console.warn("HiddenVault tests run only against the local FHEVM mock");
      this.skip();
    }

    ({ contract, address: contractAddress } = await deployFixture());
  });

  async function createDatabase(name: string, accessAddress: string) {
    const encryptedInput = await fhevm
      .createEncryptedInput(contractAddress, signers.owner.address)
      .addAddress(accessAddress)
      .encrypt();

    await contract
      .connect(signers.owner)
      .createDatabase(name, encryptedInput.handles[0], encryptedInput.inputProof);

    return contract.computeDatabaseId(signers.owner.address, name);
  }

  it("creates a database with an encrypted address that can be user-decrypted", async function () {
    const accessAddress = ethers.Wallet.createRandom().address;
    const name = "vault-alpha";

    const databaseId = await createDatabase(name, accessAddress);
    const db = await contract.getDatabase(databaseId);

    expect(db.owner).to.eq(signers.owner.address);
    expect(db.name).to.eq(name);
    expect(db.createdAt).to.be.gt(0);

    const decryptedAddress = await fhevm.userDecryptEaddress(
      db.encryptedAccessPoint,
      contractAddress,
      signers.owner,
    );

    expect(decryptedAddress.toLowerCase()).to.eq(accessAddress.toLowerCase());
  });

  it("stores encrypted number entries and makes them decryptable", async function () {
    const databaseId = await createDatabase("vault-numeric", ethers.Wallet.createRandom().address);

    const encryptedNumber = await fhevm
      .createEncryptedInput(contractAddress, signers.owner.address)
      .add128(1234n)
      .encrypt();

    await contract
      .connect(signers.owner)
      .storeEncryptedNumber(databaseId, encryptedNumber.handles[0], encryptedNumber.inputProof, "score");

    const db = await contract.getDatabase(databaseId);
    expect(db.numberCount).to.eq(1);

    const storedNumbers = await contract.getNumberEntries(databaseId);
    expect(storedNumbers.length).to.eq(1);

    const clearValue = await fhevm.userDecryptEuint(
      FhevmType.euint128,
      storedNumbers[0].encryptedValue,
      contractAddress,
      signers.owner,
    );

    expect(clearValue).to.eq(1234n);
  });

  it("rejects non-owners storing new entries", async function () {
    const databaseId = await createDatabase("vault-locked", ethers.Wallet.createRandom().address);

    const encryptedNumber = await fhevm
      .createEncryptedInput(contractAddress, signers.other.address)
      .add128(33)
      .encrypt();

    await expect(
      contract
        .connect(signers.other)
        .storeEncryptedNumber(databaseId, encryptedNumber.handles[0], encryptedNumber.inputProof, "intruder"),
    ).to.be.revertedWith("Not database owner");
  });

  it("stores encrypted text blobs", async function () {
    const databaseId = await createDatabase("vault-text", ethers.Wallet.createRandom().address);
    const cipherHex = ethers.hexlify(ethers.toUtf8Bytes("ciphertext"));
    const ivBytes = ethers.randomBytes(12);

    await contract.connect(signers.owner).storeEncryptedText(databaseId, cipherHex, ivBytes, "note-one");

    const db = await contract.getDatabase(databaseId);
    expect(db.textCount).to.eq(1);

    const entries = await contract.getTextEntries(databaseId);
    expect(entries.length).to.eq(1);
    expect(entries[0].encryptedPayload).to.eq(cipherHex);
    expect(ethers.getBytes(entries[0].iv).length).to.eq(ivBytes.length);
  });
});
