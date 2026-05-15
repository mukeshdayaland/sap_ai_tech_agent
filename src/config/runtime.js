import { loadBtpBindings } from "./vcap.js";
import { DEFAULT_ALLOWED_TABLES } from "../business/table-catalog.js";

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

export function loadRuntimeConfig(env = process.env) {
  const mode = env.BTP_RUNTIME_MODE || (env.VCAP_SERVICES ? "cf" : "local");
  const port = Number(env.PORT || env.MCP_HTTP_PORT || 3000);
  const host = env.HOST || env.MCP_HTTP_HOST || "0.0.0.0";
  const agentMode = normalizeAgentMode(env.SAP_AGENT_MODE || "business");
  const toolExposure = normalizeToolExposure(env.SAP_TOOL_EXPOSURE || env.MCP_TOOL_EXPOSURE || "business");
  const allowedTools = parseList(env.ALLOWED_TOOLS || BUSINESS_TOOLS.join(","));
  const requiredScopes = parseList(env.REQUIRED_SCOPES || "");
  const authMode = env.MCP_AUTH_MODE || "oauth";
  const publicBaseUrl = env.PUBLIC_BASE_URL || "";
  const mcpEndpoint = env.MCP_ENDPOINT || "/mcp";
  const oauthIssuerPath = env.OAUTH_ISSUER_PATH || "/oauth";
  const oauthAllowDynamicClients = parseBool(env.OAUTH_ALLOW_DYNAMIC_CLIENTS, true);
  const oauthDefaultScopes = parseList(env.OAUTH_DEFAULT_SCOPES || "openid");
  const defaultDestination = env.DEFAULT_SAP_DESTINATION || env.SAP_DESTINATION || "";
  const tableReadsEnabled = parseBool(env.ENABLE_TABLE_READS, true);
  const defaultTableRows = positiveInt(env.DEFAULT_TABLE_ROWS, 100);
  const maxTableRows = positiveInt(env.MAX_TABLE_ROWS, 500);
  const allowedTables = parseList(env.ALLOWED_TABLES || DEFAULT_ALLOWED_TABLES.join(",")).map((item) => item.toUpperCase());
  const authDisabled = env.DISABLE_XSUAA_AUTH === "true" || (mode === "local" && env.LOCAL_AUTH_DISABLED === "true");
  const bindings = loadBtpBindings(env);

  if (mode === "cf") {
    const missing = [];
    if (!bindings.xsuaa) missing.push("xsuaa");
    if (!bindings.destination) missing.push("destination");
    if (!bindings.connectivity) missing.push("connectivity");
    if (missing.length > 0) {
      throw new Error(`Missing required BTP service binding(s): ${missing.join(", ")}`);
    }
  }

  return {
    mode,
    agentMode,
    host,
    port,
    toolExposure,
    allowedTools,
    requiredScopes,
    authMode,
    publicBaseUrl,
    mcpEndpoint,
    oauthIssuerPath,
    oauthAllowDynamicClients,
    oauthDefaultScopes,
    defaultDestination,
    tableReadsEnabled,
    defaultTableRows,
    maxTableRows,
    allowedTables,
    authDisabled,
    bindings,
    outboundTimeoutMs: Number(env.OUTBOUND_TIMEOUT_MS || 30000),
  };
}

function parseList(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseBool(value, fallback) {
  if (value === undefined || value === "") return fallback;
  return ["true", "1", "yes", "on"].includes(String(value).toLowerCase());
}

function positiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function normalizeAgentMode(value) {
  return String(value || "business").toLowerCase() === "business" ? "business" : "business";
}

function normalizeToolExposure(value) {
  const mode = String(value || "business").trim().toLowerCase();
  if (["business", "readonly", "read-only"].includes(mode)) return "business";
  return "business";
}
