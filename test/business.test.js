import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ALLOWED_TABLES, describeKnownTable } from "../src/business/table-catalog.js";
import { mapBusinessQuery } from "../src/business/query-mapper.js";
import { buildAnalyticsPlan } from "../src/business/analytics.js";
import { normalizeTableReadArgs, buildSafeSelect, parseRows } from "../src/sap/table-reader.js";

const config = {
  allowedTables: ["VBAK", "VBAP", "KNA1", "EKKO", "BKPF", "AUFK", "AFIH", "T001W"],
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

test("parseRows reads ADT XML data-preview rows with column metadata", () => {
  const rows = parseRows(`
    <DATA_PREVIEW>
      <COLUMNS>
        <item><NAME>AUFNR</NAME></item>
        <item><NAME>IWERK</NAME></item>
      </COLUMNS>
      <ROWS>
        <item><AUFNR>1000001</AUFNR><IWERK>P001</IWERK></item>
        <item><AUFNR>1000002</AUFNR><IWERK>P002</IWERK></item>
      </ROWS>
    </DATA_PREVIEW>
  `);
  assert.deepEqual(rows, [
    { AUFNR: "1000001", IWERK: "P001" },
    { AUFNR: "1000002", IWERK: "P002" },
  ]);
});

test("buildAnalyticsPlan creates safe PM order plant breakdown query", () => {
  const plan = buildAnalyticsPlan({
    baseTable: "AUFK",
    joins: [
      {
        type: "inner",
        table: "AFIH",
        left: { table: "AUFK", field: "AUFNR" },
        right: { table: "AFIH", field: "AUFNR" },
      },
      {
        type: "left",
        table: "T001W",
        left: { table: "AFIH", field: "IWERK" },
        right: { table: "T001W", field: "WERKS" },
      },
    ],
    filters: [
      { field: { table: "AUFK", field: "ERDAT" }, operator: "ge", value: "20260401" },
      { field: { table: "AUFK", field: "ERDAT" }, operator: "le", value: "20260430" },
      { field: { table: "AUFK", field: "AUTYP" }, operator: "eq", value: "30" },
    ],
    groupBy: [{ table: "T001W", field: "NAME1", alias: "PLANT_NAME" }],
    measures: [{ aggregate: "count", alias: "ORDER_COUNT" }],
    orderBy: [{ field: "ORDER_COUNT", direction: "desc" }],
    limit: 1000,
  }, config);

  assert.equal(plan.limit, 500);
  assert.match(plan.sql, /FROM AUFK T0/);
  assert.match(plan.sql, /INNER JOIN AFIH T1 ON T0\.AUFNR = T1\.AUFNR/);
  assert.match(plan.sql, /LEFT OUTER JOIN T001W T2 ON T1\.IWERK = T2\.WERKS/);
  assert.match(plan.sql, /T2\.NAME1 AS PLANT_NAME/);
  assert.match(plan.sql, /COUNT\(\*\) AS ORDER_COUNT/);
  assert.match(plan.sql, /GROUP BY T2\.NAME1/);
  assert.match(plan.sql, /ORDER BY ORDER_COUNT DESC/);
});

test("buildAnalyticsPlan rejects raw SQL and non-allowlisted joins", () => {
  assert.throws(
    () => buildAnalyticsPlan({ baseTable: "AUFK", where: "1=1" }, config),
    /Raw SQL/,
  );
  assert.throws(
    () => buildAnalyticsPlan({ baseTable: "AUFK", joins: [{ table: "USR02", leftField: "AUFNR", rightField: "BNAME" }] }, config),
    /not in ALLOWED_TABLES/,
  );
});
