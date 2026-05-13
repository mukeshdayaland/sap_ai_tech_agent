# Setup Guide

## SAP BTP Services

Create and bind these Cloud Foundry services:

- XSUAA: protects the MCP endpoint and supports OAuth flows.
- Destination Service: stores SAP backend destinations.
- Connectivity Service: routes OnPremise destinations through Cloud Connector.

Service names used by `manifest.yml`:

```text
sap-agent-xsuaa
sap-agent-destination
sap-agent-connectivity
```

## Destination Properties

Internet ABAP system example:

```text
Name=MCP_ODATA_DEV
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

## Business Agent Configuration

Core environment variables:

```text
SAP_AGENT_MODE=business
SAP_TOOL_EXPOSURE=business
ENABLE_TABLE_READS=true
DEFAULT_SAP_DESTINATION=MCP_ODATA_DEV
DEFAULT_TABLE_ROWS=100
MAX_TABLE_ROWS=500
ALLOWED_TABLES=VBAK,VBAP,KNA1,LFA1,EKKO,EKPO,MARA,MARC,BKPF,BSEG,MKPF,MSEG
```

If `ALLOWED_TABLES` is omitted, the runtime falls back to the standard SAP table names seeded from the attached table reference. For production, prefer a tighter destination-specific allowlist.

## Deploy

```bash
cf push
cf bind-service sap-agent sap-agent-xsuaa
cf bind-service sap-agent sap-agent-destination
cf bind-service sap-agent sap-agent-connectivity
cf restage sap-agent
```

## Test

Health check:

```bash
curl https://<route>/health
```

List MCP tools:

```bash
curl -X POST https://<route>/mcp \
  -H "Authorization: Bearer <xsuaa-token>" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

Read allowlisted table rows:

```bash
curl -X POST https://<route>/mcp \
  -H "Authorization: Bearer <xsuaa-token>" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"ReadTableRows","arguments":{"tableName":"VBAK","columns":["VBELN","KUNNR","ERDAT"],"filters":[{"field":"KUNNR","operator":"eq","value":"100000"}],"limit":25}}}'
```
