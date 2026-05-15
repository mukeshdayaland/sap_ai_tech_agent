import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ALLOWED_TABLES, describeKnownTable } from "../src/business/table-catalog.js";
import { mapBusinessQuery } from "../src/business/query-mapper.js";
import { normalizeTableReadArgs, buildSafeSelect, parseRows } from "../src/sap/table-reader.js";

const config = {
  allowedTables: ["VBAK", "VBAP", "KNA1", "EKKO", "BKPF", "AUFK"],
  defaultTableRows: 100,
  maxTableRows: 500,
};

test("attached SAP table list seeds the default allowlist", () => {
  assert.equal(DEFAULT_ALLOWED_TABLES.includes("VBAK"), true);
  assert.equal(DEFAULT_ALLOWED_TABLES.includes("EKKO"), true);
  assert.equal(DEFAULT_ALLOWED_TABLES.includes("BKPF"), true);
});

test("describeKnownTable returns friendly metadata for core business tables", () => {
  const table = describeKnownTable("VBAK");
  assert.equal(table.description, "Sales document header");
  assert.deepEqual(table.keyFields, ["VBELN"]);
  assert.equal(describeKnownTable("AUFK").description, "Order master data");
});

test("table read normalization enforces allowlist", () => {
  assert.throws(
    () => normalizeTableReadArgs({ tableName: "USR02" }, config),
    /not in ALLOWED_TABLES/,
  );
});

test("table read normalization rejects unsafe names and raw SQL inputs", () => {
  assert.throws(
    () => normalizeTableReadArgs({ tableName: "VBAK;DELETE" }, config),
    /Invalid or unsafe/,
  );
  assert.throws(
    () => normalizeTableReadArgs({ tableName: "VBAK", sql: "SELECT * FROM VBAK" }, config),
    /Raw SQL/,
  );
});

test("table read normalization validates columns filters and caps limits", () => {
  const normalized = normalizeTableReadArgs({
    tableName: "VBAK",
    columns: ["vbeln", "kunnr"],
    filters: [{ field: "kunnr", operator: "eq", value: "1000" }],
    limit: 10000,
  }, config);
  assert.equal(normalized.tableName, "VBAK");
  assert.deepEqual(normalized.columns, ["VBELN", "KUNNR"]);
  assert.equal(normalized.limit, 500);
});

test("buildSafeSelect generates bounded internal SQL without accepting raw SQL", () => {
  const normalized = normalizeTableReadArgs({
    tableName: "VBAK",
    columns: ["VBELN"],
    filters: [{ field: "KUNNR", operator: "contains", value: "ACME" }],
  }, config);
  assert.equal(buildSafeSelect(normalized), "SELECT VBELN FROM VBAK WHERE UPPER(KUNNR) LIKE '%ACME%'");
});

test("QueryBusinessData maps business objects to expected tables", () => {
  const mapped = mapBusinessQuery({
    businessObject: "purchase_order",
    criteria: { vendor: "V100", companyCode: "1000" },
  });
  assert.equal(mapped.tableName, "EKKO");
  assert.deepEqual(mapped.filters, [
    { field: "LIFNR", operator: "eq", value: "V100" },
    { field: "BUKRS", operator: "eq", value: "1000" },
  ]);
});

test("parseRows reads simple data-preview style XML", () => {
  const rows = parseRows("<root><row><VBELN>1</VBELN><KUNNR>100</KUNNR></row></root>");
  assert.deepEqual(rows, [{ VBELN: "1", KUNNR: "100" }]);
});
