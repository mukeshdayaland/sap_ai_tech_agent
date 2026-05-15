import test from "node:test";
import assert from "node:assert/strict";
import { callTool, listAllowedTools } from "../src/tools/registry.js";

const BUSINESS_TOOLS = [
  "Ping",
  "GetServerInfo",
  "ResolveDestination",
  "ConnectivityCheck",
  "GetSession",
  "ListBusinessTables",
  "DescribeTable",
  "ReadTableRows",
  "QueryBusinessData",
  "GetAnalyticsCapabilities",
  "AnalyzeBusinessData",
];

test("listAllowedTools only exposes business tools", () => {
  const tools = listAllowedTools({ allowedTools: BUSINESS_TOOLS, toolExposure: "business" }).map((tool) => tool.name);
  assert.deepEqual(tools, BUSINESS_TOOLS);
  assert.equal(tools.includes("ExecuteAdtRequest"), false);
  assert.equal(tools.includes("UpdateObjectSource"), false);
  assert.equal(tools.includes("ActivateObjects"), false);
});

test("callTool rejects removed developer tools", async () => {
  await assert.rejects(
    () => callTool({ name: "ExecuteAdtRequest", args: {}, config: { allowedTools: BUSINESS_TOOLS } }),
    /not exposed/,
  );
});

test("Ping tool returns safe liveness payload", async () => {
  const result = await callTool({ name: "Ping", args: {}, config: { allowedTools: ["Ping"] } });
  assert.equal(result.ok, true);
  assert.ok(result.timestamp);
});

test("GetServerInfo reports read-only business policy", async () => {
  const result = await callTool({
    name: "GetServerInfo",
    args: {},
    config: {
      allowedTools: ["GetServerInfo"],
      mode: "local",
      agentMode: "business",
      toolExposure: "business",
      authDisabled: true,
      defaultDestination: "S4",
      tableReadsEnabled: true,
      defaultTableRows: 100,
      maxTableRows: 500,
      allowedTables: ["VBAK", "VBAP"],
    },
  });
  assert.equal(result.agentMode, "business");
  assert.match(result.policy, /read-only/);
  assert.equal(result.tools.includes("GetServerInfo"), true);
});
