# Codex SAP BTP MCP Architecture

This workspace implements a Codex-native SAP assistant scaffold. It reuses the useful architectural ideas from `abap-mcp-adt-powerup` while avoiding a wholesale port of `sc4sap`.

## Target Shape

```text
Codex
  -> Codex SAP skill/instructions
    -> stripped SAP MCP server
      -> SAP BTP Cloud Foundry
        -> XSUAA + Destination Service + Connectivity Service
          -> SAP ABAP system via ADT
```

## Reused Concepts

- HTTP MCP-style transport.
- Handler registry and explicit tool exposure.
- SAP ADT request layer.
- JWT/XSUAA-oriented auth.
- Destination-oriented SAP connection resolution.
- Read-only deployment posture.

## Deliberately Not Ported

- Claude Code slash commands.
- Claude Code plugin marketplace metadata.
- Claude hooks and status line.
- Local `~/.sc4sap` profile management.
- Broad CRUD, SQL/table extraction, runtime diagnostics, and RFC utility installation.

## MVP Tools

- `Ping`
- `GetServerInfo`
- `ResolveDestination`
- `ConnectivityCheck`
- `GetSession`
- `ReadObjectMetadata` as an optional safe metadata probe

The allowlist is controlled with `ALLOWED_TOOLS`. The default remains read-only.

## Runtime Modes

- `local`: local development. Set `LOCAL_AUTH_DISABLED=true` for unauthenticated test calls.
- `cf`: Cloud Foundry mode. Requires `xsuaa`, `destination`, and `connectivity` bindings in `VCAP_SERVICES`.

## Security Posture

- XSUAA protects the MCP endpoint unless explicitly disabled for local development.
- Tool list is deny-by-default through an allowlist.
- No mutation tools are present.
- Logs are JSON and redact token/secret/password/key-like fields.
- Destination responses are summarized without secrets.
