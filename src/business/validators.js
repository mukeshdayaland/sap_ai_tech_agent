const SAFE_TABLE_PATTERN = /^(?:\/[A-Z0-9_]+\/)?[A-Z][A-Z0-9_]*$/;
const SAFE_COLUMN_PATTERN = /^[A-Z][A-Z0-9_]*$/;
const OPERATORS = new Set(["eq", "ne", "lt", "le", "gt", "ge", "contains"]);

export function validateTableName(tableName, allowedTables = []) {
  const name = String(tableName || "").trim().toUpperCase();
  if (!SAFE_TABLE_PATTERN.test(name)) throw new Error(`Invalid or unsafe SAP table name: ${tableName}`);
  const allowed = new Set(allowedTables.map((item) => String(item).toUpperCase()));
  if (!allowed.has(name)) throw new Error(`SAP table is not in ALLOWED_TABLES: ${name}`);
  return name;
}

export function validateColumns(columns = []) {
  if (columns === undefined || columns === null) return [];
  if (!Array.isArray(columns)) throw new Error("columns must be an array of field names");
  return columns.map((column) => {
    const name = String(column || "").trim().toUpperCase();
    if (!SAFE_COLUMN_PATTERN.test(name)) throw new Error(`Invalid or unsafe SAP column name: ${column}`);
    return name;
  });
}

export function normalizeLimit(limit, { defaultTableRows = 100, maxTableRows = 500 } = {}) {
  const requested = limit === undefined || limit === null || limit === "" ? defaultTableRows : Number(limit);
  if (!Number.isFinite(requested) || requested <= 0) throw new Error("limit must be a positive number");
  return Math.min(Math.floor(requested), maxTableRows);
}

export function normalizeSkip(skip = 0) {
  const value = Number(skip || 0);
  if (!Number.isFinite(value) || value < 0) throw new Error("skip must be zero or a positive number");
  return Math.floor(value);
}

export function validateFilters(filters = []) {
  if (filters === undefined || filters === null) return [];
  if (!Array.isArray(filters)) throw new Error("filters must be an array");
  return filters.map((filter) => {
    const field = String(filter.field || filter.column || "").trim().toUpperCase();
    const operator = String(filter.operator || "eq").trim().toLowerCase();
    if (!SAFE_COLUMN_PATTERN.test(field)) throw new Error(`Invalid or unsafe SAP filter field: ${filter.field || filter.column}`);
    if (!OPERATORS.has(operator)) throw new Error(`Unsupported filter operator: ${operator}`);
    if (filter.value === undefined || filter.value === null) throw new Error(`Filter value is required for ${field}`);
    return { field, operator, value: filter.value };
  });
}

export function assertNoRawSql(args = {}) {
  for (const key of ["sql", "query", "where", "join", "from"]) {
    if (Object.hasOwn(args, key)) throw new Error(`Raw SQL input is not accepted: ${key}`);
  }
}

export function buildWhereClause(filters) {
  if (!filters.length) return "";
  const conditions = filters.map((filter) => {
    const value = sqlLiteral(filter.value);
    switch (filter.operator) {
      case "eq": return `${filter.field} = ${value}`;
      case "ne": return `${filter.field} <> ${value}`;
      case "lt": return `${filter.field} < ${value}`;
      case "le": return `${filter.field} <= ${value}`;
      case "gt": return `${filter.field} > ${value}`;
      case "ge": return `${filter.field} >= ${value}`;
      case "contains": return `UPPER(${filter.field}) LIKE ${sqlLiteral(`%${String(filter.value).toUpperCase()}%`)}`;
      default: throw new Error(`Unsupported filter operator: ${filter.operator}`);
    }
  });
  return ` WHERE ${conditions.join(" AND ")}`;
}

function sqlLiteral(value) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "'X'" : "''";
  return `'${String(value).replace(/'/g, "''")}'`;
}
