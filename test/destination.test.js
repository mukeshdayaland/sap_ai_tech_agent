import test from "node:test";
import assert from "node:assert/strict";
import { normalizeDestination } from "../src/btp/destination-service.js";
import { buildConnectivityProxy, connectivitySummary } from "../src/btp/connectivity-service.js";

test("normalizeDestination maps SAP BTP Destination fields", () => {
  const destination = normalizeDestination("S4HANA_DEV", {
    URL: "https://virtual-host",
    Authentication: "BasicAuthentication",
    ProxyType: "OnPremise",
    "sap-client": "100",
    CloudConnectorLocationId: "LOC1",
    User: "DEVUSER",
    Password: "secret",
  });
  assert.equal(destination.name, "S4HANA_DEV");
  assert.equal(destination.proxyType, "OnPremise");
  assert.equal(destination.sapClient, "100");
  assert.equal(destination.cloudConnectorLocationId, "LOC1");
});

test("connectivitySummary marks Internet destinations as not requiring proxy", () => {
  assert.deepEqual(connectivitySummary(null), { required: false });
});

test("buildConnectivityProxy does nothing for Internet destinations", async () => {
  const proxy = await buildConnectivityProxy({
    destination: { proxyType: "Internet" },
    bindings: {},
  });
  assert.equal(proxy, null);
});
