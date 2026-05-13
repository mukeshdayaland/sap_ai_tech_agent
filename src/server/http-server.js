import http from "node:http";
import { authenticateXsuaaRequest } from "../btp/xsuaa-auth.js";
import * as oauth from "../oauth/dcr.js";
import { callTool, listAllowedTools } from "../tools/registry.js";

export function createServer({ config, logger }) {
  return http.createServer(async (request, response) => {
    const requestId = request.headers["x-request-id"] || cryptoRandomId();
    const pathname = new URL(request.url, "http://localhost").pathname;
    try {
      if (request.method === "GET" && pathname === "/health") {
        return sendJson(response, 200, { ok: true, mode: config.mode, agentMode: config.agentMode, requestId });
      }
      if (request.method === "GET" && pathname === "/") {
        return sendJson(response, 200, {
          name: "SAP Business Query Agent",
          server: "sap-business-query-agent",
          status: "ok",
          mcpEndpoint: config.mcpEndpoint,
          authMode: config.authMode,
          oauthProtectedResource: `${oauth.baseUrl(request, config)}/.well-known/oauth-protected-resource/mcp`,
          timestamp: new Date().toISOString(),
          requestId,
        });
      }
      if (request.method === "GET" && pathname === config.mcpEndpoint) {
        return sendJson(response, 200, {
          name: "SAP Business Query Agent MCP",
          endpoint: config.mcpEndpoint,
          transport: "http-json-rpc-2.0",
          methods: ["initialize", "notifications/initialized", "tools/list", "tools/call", "resources/list", "prompts/list"],
          tools: listAllowedTools(config).map((tool) => tool.name),
          auth: {
            type: "oauth",
            protectedResourceMetadata: `${oauth.baseUrl(request, config)}/.well-known/oauth-protected-resource/mcp`,
          },
          requestId,
        });
      }
      const oauthHandled = await handleOAuthRoutes({ request, response, config, pathname });
      if (oauthHandled) return;
      if (request.method !== "POST" || ![config.mcpEndpoint, "/mcp/stream/http"].includes(pathname)) {
        return sendJson(response, 404, { error: "not_found", requestId });
      }
      await authenticateRequest(request, config);
      const payload = await readJson(request);
      const result = await handleJsonRpc(payload, config);
      return sendJson(response, 200, { jsonrpc: "2.0", id: payload.id ?? null, result, requestId });
    } catch (error) {
      logger.warn("request.failed", { requestId, status: error.status || 500, code: error.code, message: error.message });
      const headers = error.status === 401 ? { "www-authenticate": authenticateHeader(config) } : {};
      return sendJson(response, error.status || 500, {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: error.status || 500,
          message: secureMessage(error),
          data: { reason: error.code || "server_error", requestId },
        },
      }, headers);
    }
  });
}

async function authenticateRequest(request, config) {
  if (config.authDisabled) return;
  await authenticateXsuaaRequest({
    authorization: request.headers.authorization || "",
    xsuaa: config.bindings.xsuaa,
    requiredScopes: config.requiredScopes,
    timeoutMs: config.outboundTimeoutMs,
  });
}

async function handleOAuthRoutes({ request, response, config, pathname }) {
  if (request.method === "GET" && ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"].includes(pathname)) {
    sendJson(response, 200, oauth.protectedResourceMetadata(request, config));
    return true;
  }
  if (request.method === "GET" && [
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-authorization-server/oauth",
    "/.well-known/openid-configuration",
    "/.well-known/openid-configuration/oauth",
    "/.well-known/openid-configuration/mcp",
    `${config.mcpEndpoint}/.well-known/openid-configuration`,
    `${config.oauthIssuerPath}/.well-known/openid-configuration`,
  ].includes(pathname)) {
    sendJson(response, 200, oauth.authorizationServerMetadata(request, config));
    return true;
  }
  if (request.method === "GET" && pathname === `${config.oauthIssuerPath}/authorize`) {
    oauth.authorize(request, response, config);
    return true;
  }
  if (request.method === "GET" && pathname === `${config.oauthIssuerPath}/callback`) {
    oauth.callback(request, response, config);
    return true;
  }
  if (request.method === "POST" && pathname === `${config.oauthIssuerPath}/register`) {
    const body = await readJson(request, 256_000);
    sendJson(response, 201, oauth.registerClient(body, config));
    return true;
  }
  if (request.method === "POST" && pathname === `${config.oauthIssuerPath}/token`) {
    const contentType = request.headers["content-type"] || "";
    const body = contentType.includes("application/json")
      ? await readJson(request, 256_000)
      : await readForm(request, 256_000);
    sendJson(response, 200, await oauth.token(body, request, config));
    return true;
  }
  return false;
}

async function handleJsonRpc(payload, config) {
  switch (payload.method) {
    case "initialize":
      return {
        protocolVersion: "2024-11-05",
        serverInfo: { name: "sap-business-query-agent", version: "0.2.0" },
        capabilities: { tools: {} },
      };
    case "notifications/initialized":
      return {};
    case "tools/list":
      return { tools: listAllowedTools(config) };
    case "resources/list":
      return { resources: [] };
    case "prompts/list":
      return { prompts: [] };
    case "tools/call": {
      const name = payload.params?.name;
      const args = payload.params?.arguments || {};
      const result = await callTool({ name, args, config });
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
    }
    default:
      throw Object.assign(new Error(`Unsupported MCP method: ${payload.method}`), { status: 404, code: "unsupported_method" });
  }
}

function readJson(request, maxBytes = 1_000_000) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > maxBytes) reject(Object.assign(new Error("Request body too large"), { status: 413 }));
    });
    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { status: 400, code: "invalid_json" }));
      }
    });
    request.on("error", reject);
  });
}

function readForm(request, maxBytes = 1_000_000) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > maxBytes) reject(Object.assign(new Error("Request body too large"), { status: 413 }));
    });
    request.on("end", () => {
      resolve(Object.fromEntries(new URLSearchParams(body)));
    });
    request.on("error", reject);
  });
}

function sendJson(response, status, body, headers = {}) {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(body));
}

function secureMessage(error) {
  if (error.status && error.status < 500) return error.message;
  return "Internal server error";
}

function cryptoRandomId() {
  return Math.random().toString(36).slice(2);
}

function authenticateHeader(config) {
  const baseUrl = config.publicBaseUrl || "";
  const resource = baseUrl ? `${baseUrl}/.well-known/oauth-protected-resource/mcp` : config.mcpEndpoint;
  const scopes = config.requiredScopes.length > 0 ? config.requiredScopes.join(" ") : config.oauthDefaultScopes.join(" ");
  return `Bearer resource_metadata="${resource}", scope="${scopes}"`;
}
