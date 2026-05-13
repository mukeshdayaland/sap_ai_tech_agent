# Upstream Reuse Notes

## `babamba2/abap-mcp-adt-powerup`

Reusable ideas:

- Main server as MCP protocol adapter.
- HTTP transport for team deployment.
- Handler registration pattern.
- Auth boundary around XSUAA/JWT/token refresh.
- Connection boundary around SAP ADT HTTP requests.
- Exposition/allowlist idea to avoid exposing every tool.

Adapted here:

- A minimal built-in Node HTTP server replaces the full upstream runtime for the MVP scaffold.
- BTP bindings come from `VCAP_SERVICES`, not local service-key files.
- Destination means SAP BTP Destination Service, not a local auth-broker filename.
- Tool surface is read-only and intentionally tiny.

## `babamba2/superclaude-for-sap`

Reusable ideas:

- SAP-specialized roles.
- SAP safety posture.
- Dev/QA/Prod caution.
- Module-aware consulting model.
- Workflow thinking for analysis, planning, review, testing, and documentation.

Not ported:

- Claude Code slash commands.
- Claude plugin metadata.
- PreToolUse hooks.
- HUD/status line.
- Local profile wizard.
- Broad ABAP object creation workflows.
