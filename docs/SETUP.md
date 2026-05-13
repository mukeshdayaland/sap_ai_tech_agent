# Setup Guide

## SAP BTP Services

Create and bind these Cloud Foundry services:

- XSUAA: protects the MCP endpoint and provides OAuth tokens.
- Destination Service: stores the SAP ABAP destination.
- Connectivity Service: routes OnPremise destinations through Cloud Connector.

Example service names expected by `manifest.yml`:

```text
codex-sap-xsuaa
codex-sap-destination
codex-sap-connectivity
```

## Destination Properties

Internet ABAP Cloud example:

```text
Name=ABAP_CLOUD_DEV
Type=HTTP
URL=https://your-abap-system.abap.region.hana.ondemand.com
ProxyType=Internet
Authentication=NoAuthentication
sap-client=100
```

OnPremise through Cloud Connector example:

```text
Name=S4HANA_DEV
Type=HTTP
URL=https://virtual-host:443
ProxyType=OnPremise
Authentication=BasicAuthentication
User=<technical-user>
Password=<technical-password>
sap-client=100
CloudConnectorLocationId=<optional-location-id>
```

## Deploy

```bash
cf push
cf bind-service codex-sap-btp-mcp codex-sap-xsuaa
cf bind-service codex-sap-btp-mcp codex-sap-destination
cf bind-service codex-sap-btp-mcp codex-sap-connectivity
cf restage codex-sap-btp-mcp
```

## Test

Health check:

```bash
curl https://<route>/health
```

MCP initialize:

```bash
curl -X POST https://<route>/mcp \
  -H "Authorization: Bearer <xsuaa-token>" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}'
```

List tools:

```bash
curl -X POST https://<route>/mcp \
  -H "Authorization: Bearer <xsuaa-token>" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'
```

Run SAP ADT smoke test:

```bash
curl -X POST https://<route>/mcp \
  -H "Authorization: Bearer <xsuaa-token>" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"GetSession","arguments":{"destinationName":"S4HANA_DEV"}}}'
```
