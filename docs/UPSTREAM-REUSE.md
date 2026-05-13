# Upstream Reuse Notes

This project originally reused ideas from an SAP ADT MCP/developer assistant scaffold. The current implementation keeps only the pieces needed for a secure business query agent:

- HTTP MCP transport.
- XSUAA/OAuth protection.
- Destination Service resolution.
- Connectivity Service proxy support.
- Safe backend smoke testing.
- Tool registry pattern.

The broad ABAP developer surface has been removed from public exposure. Table reads are now routed through bounded, generated, read-only requests based on validated structured input.
