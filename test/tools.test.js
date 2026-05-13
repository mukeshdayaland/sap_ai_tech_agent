import test from "node:test";
import assert from "node:assert/strict";
import { listAllowedTools, callTool } from "../src/tools/registry.js";

test("listAllowedTools only exposes the configured allowlist", () => {
  const tools = listAllowedTools(["Ping", "GetServerInfo"]);
  assert.deepEqual(tools.map((tool) => tool.name), ["Ping", "GetServerInfo"]);
});

test("callTool rejects disallowed tools", async () => {
  await assert.rejects(
    () => callTool({ name: "GetSession", args: {}, config: { allowedTools: ["Ping"] } }),
    /not allowed/,
  );
});

test("Ping tool returns safe liveness payload", async () => {
  const result = await callTool({ name: "Ping", args: {}, config: { allowedTools: ["Ping"] } });
  assert.equal(result.ok, true);
  assert.ok(result.timestamp);
});
