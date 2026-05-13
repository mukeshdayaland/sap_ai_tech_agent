import { buildConnectivityProxy } from "../btp/connectivity-service.js";
import { requestText } from "../util/http.js";
import { hostOnly } from "../util/redact.js";

export async function getSession({ destination, bindings, timeoutMs = 30000 }) {
  const proxy = await buildConnectivityProxy({ destination, bindings, timeoutMs });
  const headers = sapHeaders(destination, proxy);
  const url = `${destination.url.replace(/\/$/, "")}/sap/bc/adt/discovery`;
  const response = await requestText(url, { headers, proxy, timeoutMs });
  if (response.status >= 400) throw classifySapError(response.status, response.body);
  return {
    reachable: true,
    destination: destination.name,
    sapHost: hostOnly(destination.url),
    authentication: destination.authentication,
    proxyType: destination.proxyType,
    sapClient: destination.sapClient || "",
    httpStatus: response.status,
  };
}

export function sapHeaders(destination, proxy) {
  const headers = {
    accept: "application/xml, text/xml, application/json, */*",
  };
  if (destination.sapClient) headers["sap-client"] = destination.sapClient;
  if (proxy?.locationId) headers["SAP-Connectivity-SCC-Location_ID"] = proxy.locationId;
  if (isBasicAuthentication(destination.authentication) && destination.user && destination.password) {
    headers.authorization = `Basic ${Buffer.from(`${destination.user}:${destination.password}`).toString("base64")}`;
  }
  return headers;
}

function isBasicAuthentication(authentication) {
  return ["basic", "basicauthentication"].includes(String(authentication || "").toLowerCase());
}

function classifySapError(status, body) {
  const message = status === 401 || status === 403
    ? "SAP backend authentication or authorization failed"
    : `SAP backend request failed with HTTP ${status}`;
  const error = new Error(message);
  error.status = status;
  error.bodyPreview = String(body || "").slice(0, 500);
  return error;
}
