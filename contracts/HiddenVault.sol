// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, eaddress, euint128, externalEaddress, externalEuint128} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title HiddenVault
/// @notice Manages encrypted databases that store an encrypted access address plus encrypted user data.
contract HiddenVault is ZamaEthereumConfig {
    struct Database {
        address owner;
        string name;
        eaddress encryptedAccessPoint;
        uint256 createdAt;
        uint256 textCount;
        uint256 numberCount;
        bool exists;
    }

    struct TextEntry {
        bytes encryptedPayload;
        bytes iv;
        string label;
        uint256 createdAt;
    }

    struct NumberEntry {
        euint128 encryptedValue;
        string label;
        uint256 createdAt;
    }

    mapping(bytes32 => Database) private databases;
    mapping(address => bytes32[]) private userDatabases;
    mapping(bytes32 => TextEntry[]) private textEntries;
    mapping(bytes32 => NumberEntry[]) private numberEntries;

    event DatabaseCreated(address indexed owner, bytes32 indexed databaseId, string name);
    event EncryptedTextStored(address indexed owner, bytes32 indexed databaseId, uint256 entryIndex, string label);
    event EncryptedNumberStored(address indexed owner, bytes32 indexed databaseId, uint256 entryIndex, string label);

    modifier onlyExistingDatabase(bytes32 databaseId) {
        require(databases[databaseId].exists, "Database not found");
        _;
    }

    modifier onlyDatabaseOwner(bytes32 databaseId) {
        require(databases[databaseId].owner == msg.sender, "Not database owner");
        _;
    }

    /// @notice Computes a deterministic database id using the owner and database name.
    function computeDatabaseId(address owner, string memory name) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(owner, name));
    }

    /// @notice Creates a new encrypted database using an FHE encrypted access address.
    function createDatabase(
        string calldata name,
        externalEaddress encryptedAccessPoint,
        bytes calldata inputProof
    ) external {
        bytes32 databaseId = computeDatabaseId(msg.sender, name);
        require(!databases[databaseId].exists, "Database already exists");

        eaddress encryptedAddress = FHE.fromExternal(encryptedAccessPoint, inputProof);
        FHE.allowThis(encryptedAddress);
        FHE.allow(encryptedAddress, msg.sender);

        Database storage vault = databases[databaseId];
        vault.owner = msg.sender;
        vault.name = name;
        vault.encryptedAccessPoint = encryptedAddress;
        vault.createdAt = block.timestamp;
        vault.exists = true;

        userDatabases[msg.sender].push(databaseId);

        emit DatabaseCreated(msg.sender, databaseId, name);
    }

    /// @notice Returns metadata for a database by its id.
    function getDatabase(bytes32 databaseId) external view onlyExistingDatabase(databaseId) returns (Database memory) {
        return databases[databaseId];
    }

    /// @notice Lists all database ids owned by an address.
    function listDatabaseIds(address owner) external view returns (bytes32[] memory) {
        return userDatabases[owner];
    }

    /// @notice Returns the encrypted access address for a database.
    function getEncryptedAddress(bytes32 databaseId)
        external
        view
        onlyExistingDatabase(databaseId)
        returns (eaddress)
    {
        return databases[databaseId].encryptedAccessPoint;
    }

    /// @notice Stores AES-encrypted text payloads that were encrypted with the database access address.
    function storeEncryptedText(
        bytes32 databaseId,
        bytes calldata encryptedPayload,
        bytes calldata iv,
        string calldata label
    ) external onlyExistingDatabase(databaseId) onlyDatabaseOwner(databaseId) {
        TextEntry memory entry = TextEntry({
            encryptedPayload: encryptedPayload,
            iv: iv,
            label: label,
            createdAt: block.timestamp
        });

        textEntries[databaseId].push(entry);
        databases[databaseId].textCount += 1;

        emit EncryptedTextStored(msg.sender, databaseId, textEntries[databaseId].length - 1, label);
    }

    /// @notice Stores an FHE encrypted numeric payload.
    function storeEncryptedNumber(
        bytes32 databaseId,
        externalEuint128 encryptedValue,
        bytes calldata inputProof,
        string calldata label
    ) external onlyExistingDatabase(databaseId) onlyDatabaseOwner(databaseId) {
        euint128 validatedValue = FHE.fromExternal(encryptedValue, inputProof);
        FHE.allowThis(validatedValue);
        FHE.allow(validatedValue, msg.sender);

        NumberEntry memory entry = NumberEntry({encryptedValue: validatedValue, label: label, createdAt: block.timestamp});
        numberEntries[databaseId].push(entry);
        databases[databaseId].numberCount += 1;

        emit EncryptedNumberStored(msg.sender, databaseId, numberEntries[databaseId].length - 1, label);
    }

    /// @notice Reads all encrypted text records for a database.
    function getTextEntries(bytes32 databaseId)
        external
        view
        onlyExistingDatabase(databaseId)
        returns (TextEntry[] memory)
    {
        return textEntries[databaseId];
    }

    /// @notice Reads all encrypted numeric records for a database.
    function getNumberEntries(bytes32 databaseId)
        external
        view
        onlyExistingDatabase(databaseId)
        returns (NumberEntry[] memory)
    {
        return numberEntries[databaseId];
    }

    /// @notice Returns the owner address for a database id.
    function databaseOwner(bytes32 databaseId) external view onlyExistingDatabase(databaseId) returns (address) {
        return databases[databaseId].owner;
    }
}
