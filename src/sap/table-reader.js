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
  const proxy = await buildConnectivityProxy({ destination, bindings, timeoutMs: config.outboundTimeoutMs });
  const headers = sapHeaders(destination, proxy);
  headers.accept = "application/xml, application/vnd.sap.adt.datapreview.table.v1+xml, text/plain, */*";
  headers["content-type"] = "text/plain; charset=utf-8";
  Object.assign(headers, await csrfHeaders({ destination, proxy, timeoutMs: config.outboundTimeoutMs }));
  const response = await requestText(
    `${destination.url.replace(/\/$/, "")}/sap/bc/adt/datapreview/freestyle?rowNumber=${encodeURIComponent(rowNumber)}`,
    {
      method: "POST",
      headers,
      proxy,
      body: sql,
      timeoutMs: config.outboundTimeoutMs,
    },
  );
  if (response.status >= 400) throw classifyTableReadError(response.status, response.body);
  const parsedRows = parseRows(response.body);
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
    hasMore: parsedRows.length > normalized.skip + normalized.limit || response.body.length > 0 && rows.length === normalized.limit,
    bodyPreview: rows.length ? undefined : String(response.body || "").slice(0, 2000),
  };
}

export function parseRows(xml) {
  const text = String(xml || "");
  const rowBlocks = collectRowBlocks(text);
  const rows = rowBlocks.map(parseRowBlock).filter((row) => Object.keys(row).length > 0);
  if (rows.length) return rows;
  const values = [...text.matchAll(/<data(?:\s[^>]*)?>([\s\S]*?)<\/data>/gi)]
    .map((match) => decodeXml(match[1]).trim())
    .filter(Boolean);
  return values.map((value) => ({ value }));
}

function collectRowBlocks(xml) {
  const blocks = [];
  for (const pattern of [
    /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/gi,
    /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi,
    /<DATA(?:\s[^>]*)?>([\s\S]*?)<\/DATA>/g,
  ]) {
    for (const match of xml.matchAll(pattern)) blocks.push(match[1]);
  }
  return blocks;
}

function parseRowBlock(block) {
  const row = {};
  for (const match of String(block || "").matchAll(/<([A-Za-z_][\w.-]*)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)) {
    const key = match[1].replace(/^[\w.-]+:/, "").toUpperCase();
    row[key] = decodeXml(match[2]).trim();
  }
  return row;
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
