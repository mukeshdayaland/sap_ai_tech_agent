import crypto from "node:crypto";
import { tokenUrl } from "../btp/oauth.js";

const clientRegistrations = new Map();
const authTransactions = new Map();
const XSUAA_ALLOWED_SCOPES = new Set(["openid"]);

export function baseUrl(request, config) {
  if (config.publicBaseUrl) return config.publicBaseUrl.replace(/\/$/, "");
  const proto = request.headers["x-forwarded-proto"] || "https";
  return `${proto}://${request.headers.host}`;
}

export function issuer(request, config) {
  return advertisedIssuer(config);
}

export function proxyIssuer(request, config) {
  return `${baseUrl(request, config)}${config.oauthIssuerPath}`;
}

export function resource(request, config) {
  return `${baseUrl(request, config)}${config.mcpEndpoint}`;
}

export function protectedResourceMetadata(request, config) {
  return {
    resource: resource(request, config),
    authorization_servers: [proxyIssuer(request, config)],
    scopes_supported: config.oauthDefaultScopes,
    bearer_methods_supported: ["header"],
    resource_documentation: `${baseUrl(request, config)}/`,
  };
}

export function authorizationServerMetadata(request, config) {
  const xsuaa = xsuaaEndpoints(config);
  const currentIssuer = proxyIssuer(request, config);
  return {
    issuer: advertisedIssuer(config),
    authorization_endpoint: `${currentIssuer}/authorize`,
    token_endpoint: `${currentIssuer}/token`,
    registration_endpoint: `${currentIssuer}/register`,
    jwks_uri: xsuaa.jwksUrl,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256", "plain"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: config.oauthDefaultScopes,
    protected_resources: [resource(request, config)],
  };
}

export function registerClient(body, config) {
  if (!config.oauthAllowDynamicClients) {
    throw oauthError(403, "DYNAMIC_CLIENT_REGISTRATION_DISABLED", "OAuth dynamic client registration is disabled.");
  }
  const clientId = `sap-agent-${crypto.randomUUID()}`;
  const redirectUris = Array.isArray(body?.redirect_uris) ? body.redirect_uris : [];
  clientRegistrations.set(clientId, {
    clientId,
    redirectUris,
    clientName: body?.client_name || "SAP Business Query Agent MCP Client",
    createdAt: new Date().toISOString(),
  });
  return {
    client_id: clientId,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: body?.client_name || "SAP Business Query Agent MCP Client",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    redirect_uris: redirectUris,
    scope: config.oauthDefaultScopes.join(" "),
    token_endpoint_auth_method: "none",
  };
}

export function authorize(request, response, config) {
  const xsuaa = xsuaaEndpoints(config);
  const url = new URL(request.url, baseUrl(request, config));
  const query = url.searchParams;
  if (query.get("response_type") !== "code") {
    throw oauthError(400, "UNSUPPORTED_RESPONSE_TYPE", "Only OAuth authorization_code flow is supported.");
  }
  const redirectUri = query.get("redirect_uri");
  if (!redirectUri) throw oauthError(400, "REDIRECT_URI_REQUIRED", "redirect_uri is required.");
  validateRegisteredRedirect(query.get("client_id"), redirectUri);

  const transactionId = crypto.randomUUID();
  const state = query.get("state") || crypto.randomUUID();
  authTransactions.set(transactionId, {
    clientId: query.get("client_id"),
    originalRedirectUri: redirectUri,
    originalState: state,
    createdAt: Date.now(),
  });

  const callbackUri = `${proxyIssuer(request, config)}/callback`;
  const params = new URLSearchParams({
    response_type: "code",
    client_id: xsuaa.binding.clientid || xsuaa.binding.client_id,
    redirect_uri: callbackUri,
    state: transactionId,
    scope: sanitizeXsuaaScopes(query.get("scope") || config.oauthDefaultScopes.join(" ")),
  });
  if (query.get("code_challenge")) params.set("code_challenge", query.get("code_challenge"));
  if (query.get("code_challenge_method")) params.set("code_challenge_method", query.get("code_challenge_method"));
  params.set("resource", resource(request, config));
  redirect(response, `${xsuaa.authorizeUrl}?${params.toString()}`);
}

export function callback(request, response, config) {
  const url = new URL(request.url, baseUrl(request, config));
  const transactionId = url.searchParams.get("state");
  const transaction = authTransactions.get(transactionId);
  if (!transaction) throw oauthError(400, "OAUTH_TRANSACTION_NOT_FOUND", "OAuth authorization transaction was not found or expired.");

  const returnedError = url.searchParams.get("error");
  if (returnedError) {
    const params = new URLSearchParams({ error: returnedError, state: transaction.originalState });
    const description = url.searchParams.get("error_description");
    if (description) params.set("error_description", description);
    redirect(response, `${transaction.originalRedirectUri}?${params.toString()}`);
    return;
  }

  const code = url.searchParams.get("code");
  if (!code) throw oauthError(400, "AUTHORIZATION_CODE_MISSING", "XSUAA callback did not include an authorization code.");
  transaction.xsuaaCode = code;
  transaction.codeIssuedAt = Date.now();
  const params = new URLSearchParams({ code: transactionId, state: transaction.originalState, iss: advertisedIssuer(config) });
  redirect(response, `${transaction.originalRedirectUri}?${params.toString()}`);
}

export async function token(body, request, config) {
  const xsuaa = xsuaaEndpoints(config);
  if (body.grant_type === "refresh_token") {
    return exchangeWithXsuaa(xsuaa, {
      grant_type: "refresh_token",
      refresh_token: body.refresh_token,
    });
  }
  if (body.grant_type !== "authorization_code") {
    throw oauthError(400, "UNSUPPORTED_GRANT_TYPE", "Only authorization_code and refresh_token grants are supported.");
  }
  const transaction = authTransactions.get(body.code);
  if (!transaction?.xsuaaCode) {
    throw oauthError(400, "AUTHORIZATION_CODE_INVALID", "Authorization code is invalid or expired.");
  }
  validateRegisteredRedirect(body.client_id || transaction.clientId, transaction.originalRedirectUri);
  const tokenResponse = await exchangeWithXsuaa(xsuaa, {
    grant_type: "authorization_code",
    code: transaction.xsuaaCode,
    redirect_uri: `${proxyIssuer(request, config)}/callback`,
    code_verifier: body.code_verifier,
  });
  authTransactions.delete(body.code);
  return tokenResponse;
}

export function sanitizeXsuaaScopes(scopeText) {
  const requested = String(scopeText || "").split(/\s+/).map((scope) => scope.trim()).filter(Boolean);
  const safe = requested.filter((scope) => XSUAA_ALLOWED_SCOPES.has(scope));
  return (safe.length ? safe : ["openid"]).join(" ");
}

function xsuaaEndpoints(config) {
  const binding = config.bindings.xsuaa?.credentials;
  if (!binding?.url || !(binding.clientid || binding.client_id) || !(binding.clientsecret || binding.client_secret)) {
    throw oauthError(503, "XSUAA_BINDING_MISSING", "OAuth mode requires a bound XSUAA service instance with url, clientid, and clientsecret.");
  }
  const base = binding.url.replace(/\/$/, "");
  return {
    binding,
    authorizeUrl: `${base}/oauth/authorize`,
    tokenUrl: tokenUrl(binding),
    jwksUrl: `${base}/token_keys`,
  };
}

function advertisedIssuer(config) {
  const base = config.bindings.xsuaa?.credentials?.url;
  return base ? base.replace(/\/$/, "") : "";
}

async function exchangeWithXsuaa(xsuaa, fields) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, value);
  }
  const clientId = xsuaa.binding.clientid || xsuaa.binding.client_id;
  const clientSecret = xsuaa.binding.clientsecret || xsuaa.binding.client_secret;
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await fetch(xsuaa.tokenUrl, {
    method: "POST",
    headers: {
      authorization: `Basic ${basic}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });
  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { raw: text };
  }
  if (!response.ok) {
    const error = oauthError(502, "XSUAA_TOKEN_EXCHANGE_FAILED", "XSUAA token exchange failed.");
    error.details = { status: response.status, response: payload };
    throw error;
  }
  return payload;
}

function validateRegisteredRedirect(clientId, redirectUri) {
  if (!clientId) return;
  const registration = clientRegistrations.get(clientId);
  if (!registration) return;
  if (registration.redirectUris.length && !registration.redirectUris.includes(redirectUri)) {
    throw oauthError(400, "REDIRECT_URI_INVALID", "redirect_uri was not registered for this OAuth client.");
  }
}

function redirect(response, location) {
  response.writeHead(302, { location });
  response.end();
}

function oauthError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}
