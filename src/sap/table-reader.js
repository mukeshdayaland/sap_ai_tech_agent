import { buildConnectivityProxy } from "../btp/connectivity-service.js";
import { requestText } from "../util/http.js";
import { hostOnly } from "../util/redact.js";
import { sapHeaders } from "./adt.js";
import {
  assertNoRawSql,
  buildWhereClause,
  normalizeLimit,
  normalizeSkip,
  validateColumns,
  validateFilters,
  validateTableName,
} from "../business/validators.js";

export function normalizeTableReadArgs(args, config) {
  assertNoRawSql(args);
  const tableName = validateTableName(args.tableName, config.allowedTables);
  const columns = validateColumns(args.columns);
  const filters = validateFilters(args.filters);
  const limit = normalizeLimit(args.limit, config);
  const skip = normalizeSkip(args.skip);
  return { tableName, columns, filters, limit, skip };
}

export function buildSafeSelect({ tableName, columns = [], filters = [] }) {
  const selectList = columns.length ? columns.join(", ") : "*";
  const where = buildWhereClause(filters);
  return `SELECT ${selectList} FROM ${tableName}${where}`;
}

export async function readTableRows({ destination, bindings, args, config }) {
  if (!config.tableReadsEnabled) throw new Error("Table reads are disabled by ENABLE_TABLE_READS");
  const normalized = normalizeTableReadArgs(args, config);
  const rowNumber = Math.min(normalized.limit + normalized.skip, config.maxTableRows);
  const sql = buildSafeSelect(normalized);
  const result = await executeGeneratedSelect({
    destination,
    bindings,
    sql,
    rowNumber,
    timeoutMs: config.outboundTimeoutMs,
  });
  const parsedRows = result.rows;
  const rows = parsedRows.slice(normalized.skip, normalized.skip + normalized.limit);
  return {
    destination: destination.name,
    sapHost: hostOnly(destination.url),
    tableName: normalized.tableName,
    columns: normalized.columns,
    filters: normalized.filters,
    limit: normalized.limit,
    skip: normalized.skip,
    rows,
    rowCount: rows.length,
    hasMore: parsedRows.length > normalized.skip + normalized.limit || result.rawBody.length > 0 && rows.length === normalized.limit,
    bodyPreview: rows.length ? undefined : result.rawBody.slice(0, 2000),
  };
}

export async function executeGeneratedSelect({ destination, bindings, sql, rowNumber, timeoutMs = 30000 }) {
  const proxy = await buildConnectivityProxy({ destination, bindings, timeoutMs });
  const headers = sapHeaders(destination, proxy);
  headers.accept = "application/xml, application/vnd.sap.adt.datapreview.table.v1+xml, text/plain, */*";
  headers["content-type"] = "text/plain; charset=utf-8";
  Object.assign(headers, await csrfHeaders({ destination, proxy, timeoutMs }));
  const response = await requestText(
    `${destination.url.replace(/\/$/, "")}/sap/bc/adt/datapreview/freestyle?rowNumber=${encodeURIComponent(rowNumber || 100)}`,
    {
      method: "POST",
      headers,
      proxy,
      body: sql,
      timeoutMs,
    },
  );
  if (response.status >= 400) throw classifyTableReadError(response.status, response.body);
  return {
    destination: destination.name,
    sapHost: hostOnly(destination.url),
    rows: parseRows(response.body),
    rawBody: String(response.body || ""),
    httpStatus: response.status,
    contentType: response.headers["content-type"] || "",
  };
}

export function parseRows(xml) {
  const text = String(xml || "");
  const columns = extractColumnNames(text);
  const rowBlocks = collectRowBlocks(text);
  const rows = rowBlocks.map((block) => parseRowBlock(block, columns)).filter((row) => Object.keys(row).length > 0);
  if (rows.length) return rows;
  const values = [...text.matchAll(/<data(?:\s[^>]*)?>([\s\S]*?)<\/data>/gi)]
    .map((match) => decodeXml(match[1]).trim())
    .filter(Boolean);
  return values.map((value) => ({ value }));
}

function collectRowBlocks(xml) {
  const blocks = [];
  const rowsSection = firstSection(xml, ["ROWS", "rows", "DATA_ROWS", "dataRows", "asx:values"]);
  const source = rowsSection || xml;
  for (const pattern of [
    /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/gi,
    /<Row(?:\s[^>]*)?>([\s\S]*?)<\/Row>/g,
    /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi,
    /<DATA(?:\s[^>]*)?>([\s\S]*?)<\/DATA>/g,
  ]) {
    for (const match of source.matchAll(pattern)) blocks.push(match[1]);
  }
  return blocks;
}

function parseRowBlock(block, columns = []) {
  const row = {};
  const source = String(block || "");
  const leafMatches = [...source.matchAll(/<([A-Za-z_][\w:.-]*)(?:\s[^>]*)?>([^<>]*)<\/\1>/g)];
  for (const match of leafMatches) {
    const key = match[1].replace(/^[\w.-]+:/, "").toUpperCase();
    if (["NAME", "TEXT", "TYPE", "LENGTH", "DECIMALS"].includes(key) && leafMatches.length > 1 && source.includes("<COLUMNS")) continue;
    row[key] = decodeXml(match[2]).trim();
  }
  const values = [...source.matchAll(/<(?:cell|CELL|value|VALUE|c|C)(?:\s[^>]*)?>([\s\S]*?)<\/(?:cell|CELL|value|VALUE|c|C)>/g)]
    .map((match) => decodeXml(match[1]).trim());
  if (columns.length && values.length) {
    values.forEach((value, index) => {
      row[columns[index] || `COL${index + 1}`] = value;
    });
  }
  for (const match of source.matchAll(/\b(?:name|column|field)="([^"]+)"[^>]*\b(?:value|text)="([^"]*)"/gi)) {
    row[String(match[1]).toUpperCase()] = decodeXml(match[2]).trim();
  }
  return row;
}

function extractColumnNames(xml) {
  const columnsSection = firstSection(xml, ["COLUMNS", "columns", "METADATA", "metadata"]);
  const source = columnsSection || xml;
  const names = [];
  for (const match of source.matchAll(/\b(?:name|column|field)="([A-Za-z_][\w.-]*)"/gi)) {
    names.push(match[1].toUpperCase());
  }
  for (const block of source.matchAll(/<(?:item|COLUMN|column)(?:\s[^>]*)?>([\s\S]*?)<\/(?:item|COLUMN|column)>/gi)) {
    const value = textValue(block[1], ["NAME", "FIELDNAME", "COLUMN_NAME", "COLNAME"]);
    if (value) names.push(value.toUpperCase());
  }
  return [...new Set(names)].filter((name) => /^[A-Z][A-Z0-9_]*$/.test(name));
}

function firstSection(xml, names) {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = String(xml || "").match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i"));
    if (match) return match[1];
  }
  return "";
}

function textValue(xml, names) {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = String(xml || "").match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i"));
    if (match) return decodeXml(match[1]).trim();
  }
  return "";
}

function decodeXml(value) {
  return String(value || "")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

async function csrfHeaders({ destination, proxy, timeoutMs }) {
  const headers = sapHeaders(destination, proxy);
  headers["x-csrf-token"] = "Fetch";
  const response = await requestText(`${destination.url.replace(/\/$/, "")}/sap/bc/adt/discovery`, {
    headers,
    proxy,
    timeoutMs,
  });
  if (response.status >= 400) throw classifyTableReadError(response.status, response.body);
  const token = response.headers["x-csrf-token"];
  const cookies = response.headers["set-cookie"];
  const cookie = Array.isArray(cookies)
    ? cookies.map((item) => item.split(";")[0]).join("; ")
    : "";
  if (!token) throw new Error("SAP ADT did not return a CSRF token for table read");
  return {
    "x-csrf-token": token,
    ...(cookie ? { cookie } : {}),
  };
}

function classifyTableReadError(status, body) {
  const error = new Error(status === 401 || status === 403
    ? "SAP table read authentication or authorization failed"
    : `SAP table read failed with HTTP ${status}`);
  error.status = status;
  error.bodyPreview = String(body || "").slice(0, 500);
  return error;
}
