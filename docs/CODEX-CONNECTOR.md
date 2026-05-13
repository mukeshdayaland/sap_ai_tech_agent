# Codex Connector

Use `sap-agent` as an HTTP MCP server with OAuth dynamic client registration.

```json
{
  "name": "sap-agent",
  "transport": "http",
  "url": "https://sap-agent.cfapps.sa30.hana.ondemand.com/mcp",
  "auth": {
    "type": "oauth",
    "protectedResourceMetadata": "https://sap-agent.cfapps.sa30.hana.ondemand.com/.well-known/oauth-protected-resource/mcp"
  }
}
```

OAuth discovery endpoints:

- Protected resource: `https://sap-agent.cfapps.sa30.hana.ondemand.com/.well-known/oauth-protected-resource/mcp`
- Authorization server: `https://sap-agent.cfapps.sa30.hana.ondemand.com/.well-known/oauth-authorization-server/oauth`
- DCR: `https://sap-agent.cfapps.sa30.hana.ondemand.com/oauth/register`
- MCP: `https://sap-agent.cfapps.sa30.hana.ondemand.com/mcp`

The server accepts OAuth bearer tokens and does not use `AUTH_REQUIRED_PROFILE`.
