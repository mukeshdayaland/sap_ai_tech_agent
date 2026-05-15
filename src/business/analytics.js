import { executeGeneratedSelect } from "../sap/table-reader.js";
import { normalizeLimit, validateTableName } from "./validators.js";

const SAFE_FIELD_PATTERN = /^[A-Z][A-Z0-9_]*$/;
const FILTER_OPERATORS = new Set(["eq", "ne", "lt", "le", "gt", "ge", "contains"]);
const AGGREGATES = new Set(["count", "sum", "avg", "min", "max"]);
const JOIN_TYPES = new Set(["inner", "left"]);

export const ANALYTICS_CAPABILITIES = {
  rowParsing: "SAP ADT XML data-preview rows are parsed into structured row objects when possible.",
  filters: ["eq", "ne", "lt", "le", "gt", "ge", "contains"],
  aggregates: ["count", "sum", "avg", "min", "max"],
  joins: ["inner", "left"],
  safeguards: [
    "allowlisted tables only",
    "validated table and field names only",
    "generated SQL only; raw SQL is refused",
    "bounded result size",
    "read-only SELECT statements",
  ],
  examples: [
    "Count PM orders by plant name with AUFK -> AFIH -> T001W.",
    "Group sales orders by customer or sales organization.",
    "Summarize accounting document counts by company code and document type.",
  ],
};

export async function analyzeBusinessData({ destination, bindings, args, config }) {
  const plan = buildAnalyticsPlan(args, config);
  const result = await executeGeneratedSelect({
    destination,
    bindings,
    sql: plan.sql,
    rowNumber: plan.limit,
    timeoutMs: config.outboundTimeoutMs,
  });
  return {
    plan,
    rows: result.rows,
    rowCount: result.rows.length,
    bodyPreview: result.rows.length ? undefined : result.rawBody.slice(0, 2000),
  };
}

export function buildAnalyticsPlan(args = {}, config) {
  assertNoRawSql(args);
  const baseTable = validateTableName(args.baseTable || args.tableName, config.allowedTables);
  const aliases = new Map([[baseTable, "T0"]]);
  const joins = normalizeJoins(args.joins || [], baseTable, aliases, config);
  const groupBy = normalizeFieldRefs(args.groupBy || [], baseTable, aliases, config, "groupBy");
  const filters = normalizeAnalyticsFilters(args.filters || [], baseTable, aliases, config);
  const measures = normalizeMeasures(args.measures || []);
  const limit = normalizeLimit(args.limit, { defaultTableRows: 100, maxTableRows: config.maxTableRows || 500 });
  const orderBy = normalizeOrderBy(args.orderBy || [], groupBy, measures);
  const sql = buildAnalyticsSql({ baseTable, aliases, joins, groupBy, filters, measures, orderBy });
  return {
    baseTable,
    joins,
    groupBy,
    filters,
    measures,
    orderBy,
    limit,
    sql,
  };
}

function normalizeJoins(joins, baseTable, aliases, config) {
  if (!Array.isArray(joins)) throw new Error("joins must be an array");
  return joins.map((join, index) => {
    const table = validateTableName(join.table, config.allowedTables);
    const alias = `T${index + 1}`;
    aliases.set(table, alias);
    const type = String(join.type || "inner").toLowerCase();
    if (!JOIN_TYPES.has(type)) throw new Error(`Unsupported join type: ${type}`);
    const left = normalizeFieldRef(join.left || { table: baseTable, field: join.leftField }, baseTable, aliases, config, "join.left");
    const right = normalizeFieldRef(join.right || { table, field: join.rightField }, table, aliases, config, "join.right");
    return { type, table, alias, left, right };
  });
}

function normalizeFieldRefs(values, baseTable, aliases, config, label) {
  if (!Array.isArray(values)) throw new Error(`${label} must be an array`);
  return values.map((value) => normalizeFieldRef(value, baseTable, aliases, config, label));
}

function normalizeFieldRef(value, defaultTable, aliases, config, label) {
  const raw = typeof value === "string" ? value : `${value.table || defaultTable}.${value.field || value.name || ""}`;
  const [tablePart, fieldPart] = raw.includes(".") ? raw.split(".", 2) : [defaultTable, raw];
  const table = validateTableName(tablePart, config.allowedTables);
  const field = String(fieldPart || "").trim().toUpperCase();
  if (!SAFE_FIELD_PATTERN.test(field)) throw new Error(`Invalid ${label} field: ${raw}`);
  const alias = aliases.get(table);
  if (!alias) throw new Error(`Table ${table} is not part of the analytics query`);
  const output = typeof value === "object" && value.alias ? safeAlias(value.alias) : `${table}_${field}`;
  return { table, alias, field, output };
}

function normalizeAnalyticsFilters(filters, baseTable, aliases, config) {
  if (!Array.isArray(filters)) throw new Error("filters must be an array");
  return filters.map((filter) => {
    const ref = normalizeFieldRef(filter.field || filter.column || filter, filter.table || baseTable, aliases, config, "filter");
    const operator = String(filter.operator || "eq").toLowerCase();
    if (!FILTER_OPERATORS.has(operator)) throw new Error(`Unsupported filter operator: ${operator}`);
    if (filter.value === undefined || filter.value === null) throw new Error(`Filter value is required for ${ref.table}.${ref.field}`);
    return { ...ref, operator, value: filter.value };
  });
}

function normalizeMeasures(measures) {
  if (!Array.isArray(measures) || measures.length === 0) {
    return [{ aggregate: "count", field: "*", output: "ROW_COUNT" }];
  }
  return measures.map((measure) => {
    const aggregate = String(measure.aggregate || measure.fn || "count").toLowerCase();
    if (!AGGREGATES.has(aggregate)) throw new Error(`Unsupported aggregate: ${aggregate}`);
    const field = aggregate === "count" && !measure.field ? "*" : String(measure.field || "").trim().toUpperCase();
    if (field !== "*" && !SAFE_FIELD_PATTERN.test(field)) throw new Error(`Invalid aggregate field: ${measure.field}`);
    return {
      aggregate,
      field,
      output: safeAlias(measure.alias || `${aggregate}_${field === "*" ? "rows" : field}`),
    };
  });
}

function normalizeOrderBy(orderBy, groupBy, measures) {
  if (!Array.isArray(orderBy)) throw new Error("orderBy must be an array");
  const outputs = new Set([...groupBy.map((item) => item.output), ...measures.map((item) => item.output)]);
  return orderBy.map((item) => {
    const field = safeAlias(typeof item === "string" ? item : item.field);
    const direction = String(item.direction || "asc").toLowerCase() === "desc" ? "DESC" : "ASC";
    if (!outputs.has(field)) throw new Error(`orderBy field must be a selected group or measure alias: ${field}`);
    return { field, direction };
  });
}

function buildAnalyticsSql({ baseTable, aliases, joins, groupBy, filters, measures, orderBy }) {
  const select = [
    ...groupBy.map((item) => `${item.alias}.${item.field} AS ${item.output}`),
    ...measures.map((item) => aggregateExpression(item)),
  ];
  const from = `FROM ${baseTable} ${aliases.get(baseTable)}`;
  const joinSql = joins.map((join) => {
    const keyword = join.type === "left" ? "LEFT OUTER JOIN" : "INNER JOIN";
    return `${keyword} ${join.table} ${join.alias} ON ${join.left.alias}.${join.left.field} = ${join.right.alias}.${join.right.field}`;
  });
  const where = filters.length
    ? `WHERE ${filters.map(filterExpression).join(" AND ")}`
    : "";
  const group = groupBy.length
    ? `GROUP BY ${groupBy.map((item) => `${item.alias}.${item.field}`).join(", ")}`
    : "";
  const order = orderBy.length
    ? `ORDER BY ${orderBy.map((item) => `${item.field} ${item.direction}`).join(", ")}`
    : "";
  return [`SELECT ${select.join(", ")}`, from, ...joinSql, where, group, order].filter(Boolean).join(" ");
}

function aggregateExpression(item) {
  if (item.aggregate === "count" && item.field === "*") return `COUNT(*) AS ${item.output}`;
  return `${item.aggregate.toUpperCase()}(${item.field}) AS ${item.output}`;
}

function filterExpression(filter) {
  const field = `${filter.alias}.${filter.field}`;
  const value = sqlLiteral(filter.value);
  switch (filter.operator) {
    case "eq": return `${field} = ${value}`;
    case "ne": return `${field} <> ${value}`;
    case "lt": return `${field} < ${value}`;
    case "le": return `${field} <= ${value}`;
    case "gt": return `${field} > ${value}`;
    case "ge": return `${field} >= ${value}`;
    case "contains": return `UPPER(${field}) LIKE ${sqlLiteral(`%${String(filter.value).toUpperCase()}%`)}`;
    default: throw new Error(`Unsupported filter operator: ${filter.operator}`);
  }
}

function safeAlias(value) {
  const alias = String(value || "").trim().toUpperCase();
  if (!SAFE_FIELD_PATTERN.test(alias)) throw new Error(`Invalid analytics alias: ${value}`);
  return alias;
}

function sqlLiteral(value) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "'X'" : "''";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function assertNoRawSql(args = {}) {
  for (const key of ["sql", "query", "where", "from"]) {
    if (Object.hasOwn(args, key)) throw new Error(`Raw SQL input is not accepted: ${key}`);
  }
}
