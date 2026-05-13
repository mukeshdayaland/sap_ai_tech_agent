# SAP Business Query Agent Architecture

This repository implements a focused MCP server for read-only SAP business transaction queries. The old broad SAP ADT/developer surface has been removed from public exposure.

## Target Shape

```text
Codex or MCP client
  -> SAP Business Query Agent
    -> SAP BTP Cloud Foundry
      -> XSUAA + Destination Service + Connectivity Service
        -> SAP backend through safe read-only requests
```

## Kept From The Original Scaffold

- HTTP JSON-RPC MCP transport.
- XSUAA-protected `/mcp` endpoint.
- OAuth protected resource and dynamic client registration routes.
- Destination Service resolution.
- Connectivity Service proxy support for OnPremise destinations.
- JSON logging with secret redaction.
- VCAP-based Cloud Foundry configuration.

## Removed From Public Tool Exposure

- ABAP source read/edit tool aliases.
- Raw ADT request tool.
- Lock and unlock object tools.
- Syntax/checkrun tools.
- Activation tools.
- Source update tools.
- Any developer/full exposure mode.

## Business Tool Surface

- `Ping`
- `GetServerInfo`
- `ResolveDestination`
- `ConnectivityCheck`
- `GetSession`
- `ListBusinessTables`
- `DescribeTable`
- `ReadTableRows`
- `QueryBusinessData`

## Table Read Flow

1. Validate the requested table against `ALLOWED_TABLES`.
2. Validate column names and simple filters.
3. Enforce `DEFAULT_TABLE_ROWS` and `MAX_TABLE_ROWS`.
4. Generate an internal read-only SQL statement.
5. Execute the request through the configured SAP destination.
6. Return rows when parseable, plus safe request metadata.

The caller never supplies raw SQL. Joins are not supported in this version.

## Business Object Mapping

The first implementation maps one business object to one primary SAP table:

- `sales_order` -> `VBAK`
- `purchase_order` -> `EKKO`
- `material` -> `MARA`
- `customer` -> `KNA1`
- `vendor` -> `LFA1`
- `accounting_document` -> `BKPF`
- `material_document` -> `MKPF`

Item-table expansion is structured for later enhancement:

- `sales_order` -> `VBAP`
- `purchase_order` -> `EKPO`
- `material` -> `MARC`
- `accounting_document` -> `BSEG`
- `material_document` -> `MSEG`

## Security Posture

- Read-only runtime posture.
- Allowlisted table access.
- Hard row caps.
- No raw SQL input.
- No SAP mutations.
- No secrets in tool responses.
- Destination summaries expose host/auth/proxy/client only.
