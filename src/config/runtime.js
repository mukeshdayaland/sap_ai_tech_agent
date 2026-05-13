import { loadBtpBindings } from "./vcap.js";

const DEFAULT_TOOLS = ["*"];

export function loadRuntimeConfig(env = process.env) {
  const mode = env.BTP_RUNTIME_MODE || (env.VCAP_SERVICES ? "cf" : "local");
  const port = Number(env.PORT || env.MCP_HTTP_PORT || 3000);
  const host = env.HOST || env.MCP_HTTP_HOST || "0.0.0.0";
  const toolExposure = normalizeToolExposure(env.SAP_TOOL_EXPOSURE || env.MCP_TOOL_EXPOSURE || env.TOOL_EXPOSURE || "full");
  const allowedTools = parseList(env.ALLOWED_TOOLS || DEFAULT_TOOLS.join(","));
  const requiredScopes = parseList(env.REQUIRED_SCOPES || "");
  const authMode = env.MCP_AUTH_MODE || "xsuaa";
  const publicBaseUrl = env.PUBLIC_BASE_URL || "";
  const mcpEndpoint = env.MCP_ENDPOINT || "/mcp";
  const oauthIssuerPath = env.OAUTH_ISSUER_PATH || "/oauth";
  const oauthAllowDynamicClients = parseBool(env.OAUTH_ALLOW_DYNAMIC_CLIENTS, true);
  const oauthDefaultScopes = parseList(env.OAUTH_DEFAULT_SCOPES || "openid");
  const defaultDestination = env.DEFAULT_SAP_DESTINATION || env.SAP_DESTINATION || "";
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

function normalizeToolExposure(value) {
  const mode = String(value || "full").trim().toLowerCase();
  if (["minimal", "core"].includes(mode)) return "minimal";
  if (["readonly", "read-only", "review"].includes(mode)) return "readonly";
  if (["developer", "dev"].includes(mode)) return "developer";
  if (["admin", "all", "full"].includes(mode)) return "full";
  return "readonly";
}
