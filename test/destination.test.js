import test from "node:test";
import assert from "node:assert/strict";
import { normalizeDestination } from "../src/btp/destination-service.js";

test("normalizeDestination maps destination properties without dropping SAP client", () => {
  const destination = normalizeDestination("S4", {
    URL: "https://s4.example",
    Authentication: "BasicAuthentication",
    ProxyType: "OnPremise",
    "sap-client": "100",
    CloudConnectorLocationId: "LOC1",
    User: "USER",
    Password: "SECRET",
  });
  assert.equal(destination.name, "S4");
  assert.equal(destination.url, "https://s4.example");
  assert.equal(destination.sapClient, "100");
  assert.equal(destination.proxyType, "OnPremise");
  assert.equal(destination.cloudConnectorLocationId, "LOC1");
});
