# HiddenVault

HiddenVault is a private, on-chain data room built on Zama FHEVM. Each database stores an FHE-encrypted access address plus fully encrypted data entries: numeric values encrypted with FHE and text payloads encrypted with AES-GCM using the access address as the key. Users must decrypt the access address before they can encrypt new data or decrypt stored data.

## Project Overview

HiddenVault delivers encrypted databases that live on-chain without exposing plaintext to the network. It combines FHE for on-chain confidentiality with client-side AES for arbitrary text, keeping all sensitive content encrypted at rest and in transit.

## Problem Statement

Most on-chain storage is transparent. Even when data is hashed or obfuscated, it can often be reconstructed or inferred. Users need a way to:
- Store and retrieve data on-chain without revealing plaintext.
- Control access without centralized custodians.
- Encrypt both numeric data (useful for on-chain compute) and free-form text.

## Solution and Advantages

- End-to-end confidentiality: data remains encrypted on-chain and only decrypts client-side.
- FHE for numbers: enables encrypted numeric storage using Zama FHE types.
- AES-GCM for text: supports arbitrary strings and payloads without leaking content.
- Deterministic database IDs: computed from owner + name for predictable lookups.
- Wallet-based ownership: ownership is tied to EVM accounts; no extra identity system.
- Frontend uses real on-chain calls only: no mocks or placeholder data.

## Core Workflow

1. Create a database:
   - The frontend generates a random EVM address A.
   - Address A is encrypted with Zama FHE and stored on-chain with the database name.
2. Unlock a database:
   - The encrypted address is retrieved and decrypted client-side.
3. Write data:
   - Numeric values are FHE-encrypted using the database access address.
   - Text payloads are AES-GCM encrypted using the database access address.
4. Read data:
   - Decrypt the access address.
   - Use it to decrypt all stored entries client-side.

## Data and Encryption Model

- Access address A:
  - Generated client-side and stored as an FHE-encrypted eaddress.
  - Only the database owner can decrypt it.
- Numeric entries:
  - Stored as FHE-encrypted euint128 values.
  - Decryption happens off-chain via the FHEVM client.
- Text entries:
  - Encrypted client-side with AES-GCM.
  - Stored as encrypted payload bytes plus IV.

## Repository Layout

- `contracts/` - Solidity contracts.
- `deploy/` - Hardhat deploy scripts.
- `deployments/` - Deployment artifacts (Sepolia ABI used by the UI).
- `tasks/` - Hardhat tasks for CLI workflows.
- `test/` - Contract tests.
- `app/` - Frontend application.

## Smart Contracts

Main contract: `contracts/HiddenVault.sol`

Key on-chain features:
- Database creation with encrypted access address.
- Encrypted number storage using FHE.
- Encrypted text storage as AES payload + IV.
- Read-only views for metadata and encrypted entries.

Public functions to know:
- `createDatabase(name, encryptedAccessPoint, inputProof)`
- `getDatabase(databaseId)`
- `listDatabaseIds(owner)`
- `getEncryptedAddress(databaseId)`
- `storeEncryptedNumber(databaseId, encryptedValue, inputProof, label)`
- `storeEncryptedText(databaseId, encryptedPayload, iv, label)`
- `getNumberEntries(databaseId)`
- `getTextEntries(databaseId)`

Database IDs are computed as `keccak256(abi.encodePacked(owner, name))`.

## Frontend

Location: `app/`

Key rules and behavior:
- React + Vite UI with RainbowKit wallet connection.
- Read operations use viem; write operations use ethers.
- ABI is copied from `deployments/sepolia/HiddenVault.json` into TypeScript (no JSON imports).
- No localhost networks; UI is configured for Sepolia.
- No frontend environment variables, no local storage.
- No Tailwind; styling stays in standard CSS.

## Local Development

Requirements:
- Node.js 20+
- npm

Install and compile:

```bash
npm install
npm run compile
```

Run tests (FHE mock environment):

```bash
npm test
```

Hardhat deployment to local node:

```bash
npx hardhat deploy --network hardhat
```

Deploy to Sepolia:

1. Ensure `.env` contains:
   - `PRIVATE_KEY` (no 0x prefix)
   - `INFURA_API_KEY`
   - Optional: `ETHERSCAN_API_KEY`
2. Run tasks/tests locally and confirm they pass.
3. Deploy:

```bash
npx hardhat deploy --network sepolia
```

## Hardhat Tasks

These tasks are defined in `tasks/HiddenVault.ts`:

```bash
npx hardhat task:hiddenvault:address
npx hardhat task:hiddenvault:create-db --name "MyDB" --access 0xabc...
npx hardhat task:hiddenvault:add-number --name "MyDB" --value 42 --label "score"
npx hardhat task:hiddenvault:decrypt-number --name "MyDB" --index 0
```

## ABI for the Frontend

The contract ABI is generated at `deployments/sepolia/HiddenVault.json`.
Copy the `abi` array into `app/src/config/contracts.ts` and update the contract address there after deployment.
Do not import JSON in the frontend code.

## UI Usage Flow

1. Connect wallet on Sepolia.
2. Create a database (generates and encrypts the access address).
3. Decrypt the access address when prompted to unlock.
4. Add encrypted numbers and text entries.
5. Read entries and decrypt locally.

All UI actions use real contract calls with live chain data.

## Security and Privacy Notes

- All sensitive data is encrypted before it hits the chain.
- Only the database owner can decrypt the access address.
- AES-GCM payloads are opaque on-chain.
- FHE encrypted values are opaque and are never stored as plaintext.

## Limitations

- Encrypted values cannot be meaningfully queried on-chain without FHE operations.
- Data size is bounded by on-chain storage costs.
- Access address must be securely handled client-side.

## Future Roadmap

- Expand encrypted data types and metadata support.
- Add pagination and batch reads for large datasets.
- Add optional sharing workflows with explicit permissions.
- Improve UI UX for large entry sets and search.
- Add monitoring dashboards for storage and gas usage.

## License

See `LICENSE`.
