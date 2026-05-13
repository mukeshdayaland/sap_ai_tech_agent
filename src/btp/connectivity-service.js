import { getClientCredentialsToken } from "./oauth.js";

export async function buildConnectivityProxy({ destination, bindings, timeoutMs = 30000 }) {
  if ((destination.proxyType || "").toLowerCase() !== "onpremise") return null;
  const connectivity = bindings.connectivity;
  if (!connectivity?.credentials) throw new Error("Connectivity service binding is missing for OnPremise destination");
  const token = await getClientCredentialsToken(connectivity.credentials, timeoutMs);
  const host = connectivity.credentials.onpremise_proxy_host || connectivity.credentials.proxy_host;
  const port = Number(connectivity.credentials.onpremise_proxy_port || connectivity.credentials.proxy_port);
  if (!host || !port) throw new Error("Connectivity service proxy host/port are missing");
  return {
    host,
    port,
    authorization: `Bearer ${token}`,
    locationId: destination.cloudConnectorLocationId || "",
  };
}

export function connectivitySummary(proxy) {
  if (!proxy) return { required: false };
  return {
    required: true,
    proxyHost: proxy.host,
    proxyPort: proxy.port,
    locationId: proxy.locationId || "",
  };
}
