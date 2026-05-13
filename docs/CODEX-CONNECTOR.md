# Codex Connector Notes

Use this repository as a Codex-facing MCP server for SAP business data lookup.

The connector should call only the exposed business-safe tools:

- `Ping`
- `GetServerInfo`
- `ResolveDestination`
- `ConnectivityCheck`
- `GetSession`
- `ListBusinessTables`
- `DescribeTable`
- `ReadTableRows`
- `QueryBusinessData`

Do not ask the server for ABAP source edits, raw SQL, object activation, lock handling, or transport lifecycle operations. Those capabilities are intentionally outside the business query agent.
