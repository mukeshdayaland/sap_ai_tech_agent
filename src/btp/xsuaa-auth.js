import crypto from "node:crypto";
import { requestJson } from "../util/http.js";

export async function validateBearerToken({ authorization, xsuaa, requiredScopes = [], timeoutMs = 30000 }) {
  if (!authorization?.startsWith("Bearer ")) {
    throw authError(401, "missing_bearer_token", "Missing Authorization Bearer token");
  }
  const token = authorization.slice("Bearer ".length);
  const decoded = decodeJwt(token);
  validateClaims(decoded.payload, xsuaa, requiredScopes);
  await verifySignature(token, decoded, xsuaa, timeoutMs);
  return {
    subject: decoded.payload.sub,
    clientId: decoded.payload.client_id || decoded.payload.cid,
    scopes: scopesFrom(decoded.payload),
    profile: profileFromScopes(scopesFrom(decoded.payload)),
  };
}

export async function authenticateXsuaaRequest({ authorization, xsuaa, requiredScopes = [], timeoutMs = 30000 }) {
  if (!authorization?.startsWith("Bearer ")) {
    throw authError(401, "missing_bearer_token", "Missing Authorization: Bearer <JWT> header");
  }
  const token = authorization.slice("Bearer ".length);
  const xssecAuth = await trySapXssec(token, xsuaa).catch(() => null);
  const auth = xssecAuth || await validateBearerToken({ authorization, xsuaa, requiredScopes, timeoutMs });
  enforceScopes(auth.scopes, requiredScopes);
  return { ...auth, jwt: token, authMode: "xsuaa" };
}

export function decodeJwt(token) {
  const parts = token.split(".");
  if (parts.length !== 3) throw authError(401, "invalid_jwt", "JWT must contain three parts");
  return {
    header: JSON.parse(base64urlDecode(parts[0])),
    payload: JSON.parse(base64urlDecode(parts[1])),
    signature: parts[2],
    signingInput: `${parts[0]}.${parts[1]}`,
  };
}

export function profileFromScopes(scopes = []) {
  const values = scopes.map(String);
  if (values.some((scope) => scope.endsWith(".admin"))) return "admin";
  if (values.some((scope) => scope.endsWith(".developer"))) return "developer";
  return "viewer";
}

async function trySapXssec(token, xsuaa) {
  if (!xsuaa?.credentials) throw new Error("XSUAA binding is missing");
  const xssec = await import("@sap/xssec");
  const binding = xsuaa.credentials;
  let context;
  if (typeof xssec.XsuaaService === "function") {
    const service = new xssec.XsuaaService(binding);
    context = await xssec.createSecurityContext(service, { jwt: token });
  } else if (typeof xssec.createSecurityContext === "function") {
    context = await new Promise((resolve, reject) => {
      xssec.createSecurityContext(token, binding, (error, securityContext) => error ? reject(error) : resolve(securityContext));
    });
  } else {
    throw new Error("@sap/xssec createSecurityContext API is unavailable");
  }
  const scopes = readXssecScopes(context);
  return {
    subject: readXssecUserId(context),
    clientId: context.token?.payload?.client_id || context.token?.payload?.cid || "",
    scopes,
    profile: profileFromScopes(scopes),
  };
}

function readXssecScopes(context) {
  if (Array.isArray(context.scopes)) return context.scopes;
  if (typeof context.getScopes === "function") return context.getScopes();
  if (Array.isArray(context.token?.payload?.scope)) return context.token.payload.scope;
  if (typeof context.token?.payload?.scope === "string") return context.token.payload.scope.split(/\s+/).filter(Boolean);
  return [];
}

function readXssecUserId(context) {
  if (typeof context.getLogonName === "function") return context.getLogonName();
  if (typeof context.getEmail === "function") return context.getEmail();
  return context.token?.email || context.token?.subject || context.token?.payload?.user_name || context.token?.payload?.sub || "xsuaa-user";
}

function enforceScopes(scopes, requiredScopes) {
  for (const scope of requiredScopes) {
    if (!scopes.includes(scope)) throw authError(403, "missing_scope", `JWT is missing required scope: ${scope}`);
  }
}

function validateClaims(payload, xsuaa, requiredScopes) {
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && payload.exp < now) throw authError(401, "token_expired", "JWT is expired");
  const issuer = xsuaa.credentials.url || xsuaa.credentials.uaa?.url;
  if (issuer && payload.iss && !payload.iss.startsWith(issuer)) {
    throw authError(401, "invalid_issuer", "JWT issuer does not match bound XSUAA service");
  }
  const clientId = xsuaa.credentials.clientid || xsuaa.credentials.client_id;
  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud].filter(Boolean);
  const accepted = new Set([clientId, payload.cid, payload.client_id].filter(Boolean));
  if (clientId && audience.length > 0 && !audience.some((entry) => accepted.has(entry))) {
    throw authError(403, "invalid_audience", "JWT audience does not include this application");
  }
  const scopes = scopesFrom(payload);
  for (const scope of requiredScopes) {
    if (!scopes.includes(scope)) throw authError(403, "missing_scope", `JWT is missing required scope: ${scope}`);
  }
}

async function verifySignature(token, decoded, xsuaa, timeoutMs) {
  const algorithm = decoded.header.alg;
  if (algorithm !== "RS256") throw authError(401, "unsupported_alg", `Unsupported JWT alg: ${algorithm}`);
  const key = await resolveVerificationKey(decoded.header.kid, xsuaa.credentials, timeoutMs);
  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(decoded.signingInput);
  verifier.end();
  const ok = verifier.verify(key, base64urlToBuffer(decoded.signature));
  if (!ok) throw authError(401, "bad_signature", "JWT signature verification failed");
}

async function resolveVerificationKey(kid, credentials, timeoutMs) {
  if (credentials.verificationkey) return credentials.verificationkey;
  const base = credentials.url || credentials.uaa?.url;
  if (!base) throw authError(401, "missing_xsuaa_url", "XSUAA url is missing");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const keys = await requestJson(`${base.replace(/\/$/, "")}/token_keys`, { signal: controller.signal });
    const jwk = (keys.keys || []).find((key) => !kid || key.kid === kid);
    if (!jwk) throw authError(401, "missing_jwk", "No matching XSUAA token key found");
    return crypto.createPublicKey({ key: jwk, format: "jwk" });
  } finally {
    clearTimeout(timer);
  }
}

function scopesFrom(payload) {
  if (Array.isArray(payload.scope)) return payload.scope;
  if (typeof payload.scope === "string") return payload.scope.split(/\s+/).filter(Boolean);
  if (Array.isArray(payload.scopes)) return payload.scopes;
  return [];
}

function base64urlDecode(value) {
  return Buffer.from(base64urlNormalize(value), "base64").toString("utf8");
}

function base64urlToBuffer(value) {
  return Buffer.from(base64urlNormalize(value), "base64");
}

function base64urlNormalize(value) {
  return value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
}

function authError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}
