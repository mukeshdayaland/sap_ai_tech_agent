# SAP Business Query Agent

Codex-native SAP BTP MCP server for read-only business transaction and master-data queries.

The agent exposes a small business-safe toolset for bounded SAP table reads through SAP BTP Destination Service and Connectivity Service. It is intentionally not an ABAP development server: there are no public source editing, lock, unlock, activation, checkrun, or raw mutation tools.

Current deployed endpoint:

- MCP: https://sap-agent.cfapps.sa30.hana.ondemand.com/mcp

## What It Does

- Resolves configured SAP BTP destinations without returning secrets.
- Checks Cloud Connector proxy metadata for OnPremise destinations.
- Runs a safe SAP backend discovery smoke test.
- Lists allowlisted SAP business tables.
- Describes common business tables from a local catalog seeded from the supplied SAP standard table list.
- Reads bounded rows from allowlisted tables using generated read-only query input.
- Translates supported business objects into safe table reads.

Supported business objects:

- `sales_order`
- `purchase_order`
- `material`
- `customer`
- `vendor`
- `accounting_document`
- `material_document`

## Safety Model

- Read-only by design.
- No arbitrary SQL input.
- No joins in the first implementation.
- No table reads outside `ALLOWED_TABLES`.
- Row limits are enforced by `DEFAULT_TABLE_ROWS` and `MAX_TABLE_ROWS`.
- Credentials, tokens, cookies, and destination secrets are never returned by tools.

## Runtime

- Node.js ESM
- SAP BTP Cloud Foundry
- XSUAA OAuth/DCR
- Destination Service
- Connectivity Service
- SAP ADT data preview endpoint for generated read-only table queries

## Tools

- `Ping`
- `GetServerInfo`
- `ResolveDestination`
- `ConnectivityCheck`
- `GetSession`
- `ListBusinessTables`
- `DescribeTable`
- `ReadTableRows`
- `QueryBusinessData`

## Test

```bash
npm test
```
