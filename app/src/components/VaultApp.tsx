import { useEffect, useMemo, useState } from 'react';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { Contract, Wallet } from 'ethers';
import { useAccount, useReadContract } from 'wagmi';

import { HIDDEN_VAULT_ABI, HIDDEN_VAULT_ADDRESS } from '../config/contracts';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { decryptWithAddressKey, encryptWithAddressKey } from '../utils/crypto';
import '../styles/Vault.css';

type DatabaseView = {
  owner: string;
  name: string;
  encryptedAccessPoint: `0x${string}`;
  createdAt: bigint;
  textCount: bigint;
  numberCount: bigint;
  exists: boolean;
};

type NumberEntry = {
  encryptedValue: `0x${string}`;
  label: string;
  createdAt: bigint;
};

type TextEntry = {
  encryptedPayload: `0x${string}`;
  iv: `0x${string}`;
  label: string;
  createdAt: bigint;
};

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

function formatDate(timestamp?: bigint) {
  if (!timestamp) return '--';
  return new Date(Number(timestamp) * 1000).toLocaleString();
}

function shortenHash(value: string, size = 6) {
  if (!value.startsWith('0x')) return value;
  return `${value.slice(0, size + 2)}...${value.slice(-size)}`;
}

export function VaultApp() {
  const { address: userAddress, isConnected } = useAccount();
  const signer = useEthersSigner();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();

  const [selectedDatabaseId, setSelectedDatabaseId] = useState<`0x${string}` | null>(null);
  const [dbNameInput, setDbNameInput] = useState('');
  const [textLabel, setTextLabel] = useState('Encrypted note');
  const [textPayload, setTextPayload] = useState('');
  const [numberLabel, setNumberLabel] = useState('Encrypted number');
  const [numberPayload, setNumberPayload] = useState('');
  const [isCreatingDb, setIsCreatingDb] = useState(false);
  const [isStoringText, setIsStoringText] = useState(false);
  const [isStoringNumber, setIsStoringNumber] = useState(false);
  const [decryptingAddress, setDecryptingAddress] = useState(false);
  const [decryptedAddress, setDecryptedAddress] = useState<string | null>(null);
  const [lastGeneratedAddress, setLastGeneratedAddress] = useState<string | null>(null);
  const [numberDecryptions, setNumberDecryptions] = useState<Record<number, string>>({});
  const [textDecryptions, setTextDecryptions] = useState<Record<number, string>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [contractAddressInput, setContractAddressInput] = useState<string>(HIDDEN_VAULT_ADDRESS);

  const activeContractAddress = useMemo(
    () => (contractAddressInput ? contractAddressInput : HIDDEN_VAULT_ADDRESS),
    [contractAddressInput]
  );

  const isContractReady = useMemo(
    () => /^0x[0-9a-fA-F]{40}$/.test(activeContractAddress) && activeContractAddress !== ZERO_ADDRESS,
    [activeContractAddress]
  );

  const {
    data: databaseIds,
    refetch: refetchDatabases,
  } = useReadContract({
    address: isContractReady ? (activeContractAddress as `0x${string}`) : undefined,
    abi: HIDDEN_VAULT_ABI,
    functionName: 'listDatabaseIds',
    args: userAddress ? [userAddress] : undefined,
    query: {
      enabled: Boolean(userAddress && isContractReady),
    },
  });

  const {
    data: databaseInfo,
    refetch: refetchDatabaseInfo,
  } = useReadContract({
    address: isContractReady ? (activeContractAddress as `0x${string}`) : undefined,
    abi: HIDDEN_VAULT_ABI,
    functionName: 'getDatabase',
    args: selectedDatabaseId ? [selectedDatabaseId] : undefined,
    query: {
      enabled: Boolean(selectedDatabaseId && isContractReady),
    },
  }) as { data?: DatabaseView; refetch?: () => Promise<unknown> };

  const {
    data: numberEntriesData,
    refetch: refetchNumbers,
  } = useReadContract({
    address: isContractReady ? (activeContractAddress as `0x${string}`) : undefined,
    abi: HIDDEN_VAULT_ABI,
    functionName: 'getNumberEntries',
    args: selectedDatabaseId ? [selectedDatabaseId] : undefined,
    query: { enabled: Boolean(selectedDatabaseId && isContractReady) },
  }) as { data?: readonly NumberEntry[]; refetch?: () => Promise<unknown> };

  const {
    data: textEntriesData,
    refetch: refetchTexts,
  } = useReadContract({
    address: isContractReady ? (activeContractAddress as `0x${string}`) : undefined,
    abi: HIDDEN_VAULT_ABI,
    functionName: 'getTextEntries',
    args: selectedDatabaseId ? [selectedDatabaseId] : undefined,
    query: { enabled: Boolean(selectedDatabaseId && isContractReady) },
  }) as { data?: readonly TextEntry[]; refetch?: () => Promise<unknown> };

  useEffect(() => {
    if (databaseIds && databaseIds.length > 0 && !selectedDatabaseId) {
      setSelectedDatabaseId(databaseIds[0] as `0x${string}`);
    }
  }, [databaseIds, selectedDatabaseId]);

  useEffect(() => {
    setDecryptedAddress(null);
    setNumberDecryptions({});
    setTextDecryptions({});
  }, [selectedDatabaseId]);

  const readyDatabaseIds = (databaseIds as readonly `0x${string}`[] | undefined) ?? [];
  const numberEntries = numberEntriesData ?? [];
  const textEntries = textEntriesData ?? [];

  const requireContractAddress = () => {
    if (!isContractReady) {
      setStatusMessage('Please paste the deployed HiddenVault contract address from deployments/sepolia/HiddenVault.json.');
      return true;
    }
    return false;
  };

  const handleCreateDatabase = async () => {
    if (!isConnected || !userAddress) {
      setStatusMessage('Connect your wallet first.');
      return;
    }
    if (!instance || zamaLoading || zamaError) {
      setStatusMessage('Waiting for Zama relayer to initialise.');
      return;
    }
    if (requireContractAddress()) {
      return;
    }
    if (!dbNameInput.trim()) {
      setStatusMessage('Database name is required.');
      return;
    }

    const resolvedSigner = await signer;
    if (!resolvedSigner) {
      setStatusMessage('Unable to find wallet signer.');
      return;
    }

    setIsCreatingDb(true);
    setStatusMessage(null);

    try {
      const generatedAddress = Wallet.createRandom().address;
      const encryptedInput = await instance
        .createEncryptedInput(activeContractAddress, userAddress)
        .addAddress(generatedAddress)
        .encrypt();

      const contract = new Contract(activeContractAddress, HIDDEN_VAULT_ABI, resolvedSigner);
      const tx = await contract.createDatabase(dbNameInput.trim(), encryptedInput.handles[0], encryptedInput.inputProof);
      await tx.wait();

      const databaseId: string = await contract.computeDatabaseId(userAddress, dbNameInput.trim());
      setSelectedDatabaseId(databaseId as `0x${string}`);
      setDecryptedAddress(generatedAddress);
      setLastGeneratedAddress(generatedAddress);
      setDbNameInput('');

      await refetchDatabases?.();
      await refetchDatabaseInfo?.();
      await refetchNumbers?.();
      await refetchTexts?.();
    } catch (error) {
      console.error(error);
      setStatusMessage(error instanceof Error ? error.message : 'Failed to create database.');
    } finally {
      setIsCreatingDb(false);
    }
  };

  const decryptAccessAddress = async () => {
    if (!selectedDatabaseId || !databaseInfo || !instance || !userAddress) {
      setStatusMessage('Database selection and wallet are required.');
      return;
    }
    if (requireContractAddress()) {
      return;
    }
    const resolvedSigner = await signer;
    if (!resolvedSigner) {
      setStatusMessage('Unable to find wallet signer.');
      return;
    }

    setDecryptingAddress(true);
    setStatusMessage(null);

    try {
      const keypair = instance.generateKeypair();
      const handle = databaseInfo.encryptedAccessPoint as string;
      const handleContractPairs = [{ handle, contractAddress: activeContractAddress }];

      const startTimestamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '10';

      const eip712 = instance.createEIP712(keypair.publicKey, [activeContractAddress], startTimestamp, durationDays);
      const signature = await resolvedSigner.signTypedData(
        eip712.domain,
        {
          UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification,
        },
        eip712.message
      );

      const decrypted = await instance.userDecrypt(
        handleContractPairs,
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        [activeContractAddress],
        userAddress,
        startTimestamp,
        durationDays
      );

      const unlocked = decrypted[handle] as string;
      setDecryptedAddress(unlocked);
      setStatusMessage(`Unlocked database address ${unlocked}`);
    } catch (error) {
      console.error(error);
      setStatusMessage(error instanceof Error ? error.message : 'Unable to decrypt access address.');
    } finally {
      setDecryptingAddress(false);
    }
  };

  const storeEncryptedText = async () => {
    if (!selectedDatabaseId || !decryptedAddress) {
      setStatusMessage('Decrypt the database access address before writing data.');
      return;
    }
    if (!textPayload.trim()) {
      setStatusMessage('Message cannot be empty.');
      return;
    }
    if (requireContractAddress()) {
      return;
    }

    const resolvedSigner = await signer;
    if (!resolvedSigner) {
      setStatusMessage('Unable to find wallet signer.');
      return;
    }
    setIsStoringText(true);
    setStatusMessage(null);

    try {
      const encrypted = await encryptWithAddressKey(decryptedAddress, textPayload);
      const contract = new Contract(activeContractAddress, HIDDEN_VAULT_ABI, resolvedSigner);
      const tx = await contract.storeEncryptedText(
        selectedDatabaseId,
        encrypted.ciphertext,
        encrypted.iv,
        textLabel.trim() || 'Encrypted text'
      );
      await tx.wait();
      setTextPayload('');
      await refetchTexts?.();
      await refetchDatabaseInfo?.();
    } catch (error) {
      console.error(error);
      setStatusMessage(error instanceof Error ? error.message : 'Failed to store encrypted text.');
    } finally {
      setIsStoringText(false);
    }
  };

  const storeEncryptedNumber = async () => {
    if (!selectedDatabaseId || !decryptedAddress) {
      setStatusMessage('Decrypt the database access address before writing data.');
      return;
    }
    if (!numberPayload.trim()) {
      setStatusMessage('Provide a numeric value.');
      return;
    }
    if (requireContractAddress()) {
      return;
    }
    const value = BigInt(numberPayload);
    const resolvedSigner = await signer;
    if (!resolvedSigner || !instance || !userAddress) {
      setStatusMessage('Encryption utilities are not ready.');
      return;
    }

    setIsStoringNumber(true);
    setStatusMessage(null);

    try {
      const encryptedInput = await instance
        .createEncryptedInput(activeContractAddress, userAddress)
        .add128(value)
        .encrypt();

      const contract = new Contract(activeContractAddress, HIDDEN_VAULT_ABI, resolvedSigner);
      const tx = await contract.storeEncryptedNumber(
        selectedDatabaseId,
        encryptedInput.handles[0],
        encryptedInput.inputProof,
        numberLabel.trim() || 'Encrypted number'
      );
      await tx.wait();
      setNumberPayload('');
      await refetchNumbers?.();
      await refetchDatabaseInfo?.();
    } catch (error) {
      console.error(error);
      setStatusMessage(error instanceof Error ? error.message : 'Failed to store encrypted number.');
    } finally {
      setIsStoringNumber(false);
    }
  };

  const decryptNumberEntry = async (handle: string, index: number) => {
    if (!instance || !userAddress || requireContractAddress()) {
      return;
    }
    const resolvedSigner = await signer;
    if (!resolvedSigner) {
      setStatusMessage('Unable to find wallet signer.');
      return;
    }

    try {
      const keypair = instance.generateKeypair();
      const startTimestamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '5';
      const eip712 = instance.createEIP712(keypair.publicKey, [activeContractAddress], startTimestamp, durationDays);
      const signature = await resolvedSigner.signTypedData(
        eip712.domain,
        { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
        eip712.message
      );

      const decrypted = await instance.userDecrypt(
        [{ handle, contractAddress: activeContractAddress }],
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        [activeContractAddress],
        userAddress,
        startTimestamp,
        durationDays
      );

      const clearValue = decrypted[handle] as string;
      setNumberDecryptions(prev => ({ ...prev, [index]: clearValue }));
    } catch (error) {
      console.error(error);
      setStatusMessage(error instanceof Error ? error.message : 'Failed to decrypt number.');
    }
  };

  const decryptTextEntry = async (entry: TextEntry, index: number) => {
    if (!decryptedAddress) {
      setStatusMessage('Decrypt the database access address first.');
      return;
    }
    try {
      const plaintext = await decryptWithAddressKey(decryptedAddress, entry.encryptedPayload, entry.iv);
      setTextDecryptions(prev => ({ ...prev, [index]: plaintext }));
    } catch (error) {
      console.error(error);
      setStatusMessage(error instanceof Error ? error.message : 'Failed to decrypt text.');
    }
  };

  return (
    <div className="vault-app">
      <div className="vault-hero">
        <div>
          <p className="eyebrow">Fully Homomorphic Encrypted data room</p>
          <h1>HiddenVault</h1>
          <p className="subtitle">
            Create encrypted databases, unlock the access address with Zama, and store numbers or notes without revealing them on-chain.
          </p>
          <div className="hero-actions">
            <ConnectButton />
            <div className="contract-input">
              <label>Contract address</label>
              <input
                value={contractAddressInput}
                onChange={(e) => setContractAddressInput(e.target.value)}
                placeholder="Paste Sepolia HiddenVault address"
              />
              <small>
                ABI is synced from <code>deployments/sepolia/HiddenVault.json</code>. Set the Sepolia address to interact.
              </small>
            </div>
          </div>
          {statusMessage && <div className="status-banner">{statusMessage}</div>}
          {zamaError && <div className="status-banner error">{zamaError}</div>}
        </div>
      </div>

      <div className="vault-grid">
        <section className="panel glass">
          <header className="panel-head">
            <div>
              <p className="panel-eyebrow">Create</p>
              <h3>New encrypted database</h3>
            </div>
            <span className="pill">Step 1</span>
          </header>
          <div className="form-row">
            <label>Database name</label>
            <input
              value={dbNameInput}
              onChange={(e) => setDbNameInput(e.target.value)}
              placeholder="e.g. research-storage"
            />
          </div>
          <button
            className="primary"
            onClick={handleCreateDatabase}
            disabled={isCreatingDb || !isConnected || zamaLoading}
          >
            {zamaLoading ? 'Preparing encryption...' : isCreatingDb ? 'Creating...' : 'Create database'}
          </button>
          {lastGeneratedAddress && (
            <div className="info-box">
              <p className="muted">Generated address A</p>
              <p className="code">{lastGeneratedAddress}</p>
              <p className="muted">Encrypted version is already stored on-chain.</p>
            </div>
          )}
        </section>

        <section className="panel">
          <header className="panel-head">
            <div>
              <p className="panel-eyebrow">Databases</p>
              <h3>Your vaults</h3>
            </div>
            <span className="pill neutral">{readyDatabaseIds.length} total</span>
          </header>
          {!isConnected && <p className="muted">Connect your wallet to load your databases.</p>}
          {isConnected && !isContractReady && (
            <p className="muted">Set the deployed contract address to fetch databases.</p>
          )}
          {readyDatabaseIds.length > 0 && (
            <div className="db-list">
              {readyDatabaseIds.map((id) => (
                <button
                  key={id}
                  className={`db-item ${selectedDatabaseId === id ? 'active' : ''}`}
                  onClick={() => setSelectedDatabaseId(id)}
                >
                  <div>
                    <p className="muted">ID</p>
                    <p className="code">{shortenHash(id)}</p>
                  </div>
                  <div>
                    <p className="muted">Entries</p>
                    <p className="code">
                      {selectedDatabaseId === id && databaseInfo
                        ? `${(databaseInfo.numberCount ?? 0n).toString()} numbers / ${(databaseInfo.textCount ?? 0n).toString()} notes`
                        : 'Select to inspect'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
          {databaseInfo && (
            <div className="info-box">
              <div className="info-row">
                <span className="muted">Name</span>
                <span className="code">{databaseInfo.name}</span>
              </div>
              <div className="info-row">
                <span className="muted">Created</span>
                <span>{formatDate(databaseInfo.createdAt)}</span>
              </div>
              <div className="info-row">
                <span className="muted">Encrypted address</span>
                <span className="code">{shortenHash(databaseInfo.encryptedAccessPoint)}</span>
              </div>
              <button className="secondary" onClick={decryptAccessAddress} disabled={decryptingAddress || !isContractReady}>
                {decryptingAddress ? 'Decrypting...' : 'Decrypt address A'}
              </button>
              {decryptedAddress && (
                <div className="info-row">
                  <span className="muted">Address A</span>
                  <span className="code">{decryptedAddress}</span>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="panel glass">
          <header className="panel-head">
            <div>
              <p className="panel-eyebrow">Store</p>
              <h3>Encrypted entries</h3>
            </div>
            <span className="pill">Step 2</span>
          </header>
          <div className="form-grid">
            <div className="form-card">
              <label>Secret note</label>
              <input value={textLabel} onChange={(e) => setTextLabel(e.target.value)} placeholder="Label for this note" />
              <textarea
                value={textPayload}
                onChange={(e) => setTextPayload(e.target.value)}
                placeholder="Any string, encrypted with address A (AES-GCM)"
              />
              <button className="primary" onClick={storeEncryptedText} disabled={isStoringText || !decryptedAddress}>
                {isStoringText ? 'Encrypting...' : 'Encrypt & store text'}
              </button>
            </div>
            <div className="form-card">
              <label>Numeric payload</label>
              <input value={numberLabel} onChange={(e) => setNumberLabel(e.target.value)} placeholder="Label for the number" />
              <input
                value={numberPayload}
                onChange={(e) => setNumberPayload(e.target.value)}
                placeholder="Enter a number to encrypt with Zama"
              />
              <button className="primary" onClick={storeEncryptedNumber} disabled={isStoringNumber || !decryptedAddress}>
                {isStoringNumber ? 'Encrypting...' : 'Encrypt & store number'}
              </button>
            </div>
          </div>
        </section>

        <section className="panel">
          <header className="panel-head">
            <div>
              <p className="panel-eyebrow">Numbers</p>
              <h3>Decrypt FHE values</h3>
            </div>
          </header>
          {numberEntries.length === 0 && <p className="muted">No encrypted numbers yet.</p>}
          <div className="entry-list">
            {numberEntries.map((entry, idx) => (
              <div key={idx} className="entry-card">
                <div className="entry-row">
                  <span className="muted">Label</span>
                  <span className="code">{entry.label}</span>
                </div>
                <div className="entry-row">
                  <span className="muted">Created</span>
                  <span>{formatDate(entry.createdAt)}</span>
                </div>
                <div className="entry-row">
                  <span className="muted">Encrypted handle</span>
                  <span className="code">{shortenHash(entry.encryptedValue)}</span>
                </div>
                <button className="secondary" onClick={() => decryptNumberEntry(entry.encryptedValue, idx)}>
                  {numberDecryptions[idx] ? `Decrypted: ${numberDecryptions[idx]}` : 'Decrypt number'}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <header className="panel-head">
            <div>
              <p className="panel-eyebrow">Notes</p>
              <h3>Decrypt AES payloads</h3>
            </div>
          </header>
          {textEntries.length === 0 && <p className="muted">No encrypted text yet.</p>}
          <div className="entry-list">
            {textEntries.map((entry, idx) => (
              <div key={idx} className="entry-card">
                <div className="entry-row">
                  <span className="muted">Label</span>
                  <span className="code">{entry.label}</span>
                </div>
                <div className="entry-row">
                  <span className="muted">Created</span>
                  <span>{formatDate(entry.createdAt)}</span>
                </div>
                <div className="entry-row">
                  <span className="muted">Cipher</span>
                  <span className="code">{shortenHash(entry.encryptedPayload)}</span>
                </div>
                <button className="secondary" onClick={() => decryptTextEntry(entry, idx)}>
                  {textDecryptions[idx] ? 'Hide decrypted text' : 'Decrypt text'}
                </button>
                {textDecryptions[idx] && (
                  <div className="plaintext">
                    <p className="muted">Decrypted</p>
                    <p>{textDecryptions[idx]}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
