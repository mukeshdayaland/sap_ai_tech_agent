# SAP AI Tech Agent

Codex-native SAP assistant for SAP BTP Cloud Foundry, XSUAA, Destination Service, Connectivity Service, and SAP ADT.

Upload note: this repository was seeded from Codex using the GitHub connector. The local environment does not have `git` or `gh`, and the connector only accepts explicit text payloads per file, so bulk folder upload requires either Git/GitHub CLI availability or a follow-up file-by-file connector upload.

Current deployed endpoint:

- MCP: https://sap-agent.cfapps.sa30.hana.ondemand.com/mcp

Core runtime:

- Node.js ESM
- SAP BTP Cloud Foundry
- XSUAA OAuth/DCR
- Destination Service
- Connectivity Service
- SAP ADT read/write lifecycle tools with `confirmMutation=true` for mutations
