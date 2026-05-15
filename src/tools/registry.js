import { buildConnectivityProxy, connectivitySummary } from "../btp/connectivity-service.js";
import { resolveDestination } from "../btp/destination-service.js";
import { getSession } from "../sap/adt.js";
import { readTableRows, normalizeTableReadArgs } from "../sap/table-reader.js";
import { describeKnownTable, listCatalogTables } from "../business/table-catalog.js";
import { mapBusinessQuery } from "../business/query-mapper.js";
import { ANALYTICS_CAPABILITIES, analyzeBusinessData } from "../business/analytics.js";
import { hostOnly } from "../util/redact.js";

const BUSINESS_TOOL_NAMES = [
  "Ping",
  "GetServerInfo",
  "ResolveDestination",
  "ConnectivityCheck",
  "GetSession",
  "ListBusinessTables",
  "DescribeTable",
  "ReadTableRows",
  "QueryBusinessData",
  "GetAnalyticsCapabilities",
  "AnalyzeBusinessData",
];

export const TOOL_DEFINITIONS = [
  {
    name: "Ping",
    description: "Health-style ping for the SAP Business Query Agent.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "GetServerInfo",
    description: "Return safe runtime, table-read, and tool exposure metadata.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ResolveDestination",
    description: "Resolve a SAP BTP Destination by name without returning secrets.",
    inputSchema: {
      type: "object",
      properties: { destinationName: { type: "string" } },
    },
  },
  {
    name: "ConnectivityCheck",
    description: "Validate whether an OnPremise destination has Connectivity Service proxy metadata.",
    inputSchema: {
      type: "object",
      properties: { destinationName: { type: "string" } },
    },
  },
  {
    name: "GetSession",
    description: "Run a safe SAP backend discovery smoke test through the resolved destination.",
    inputSchema: {
      type: "object",
      properties: { destinationName: { type: "string" } },
    },
  },
  {
    name: "ListBusinessTables",
    description: "List configured allowlisted SAP business tables with friendly catalog descriptions.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "DescribeTable",
    description: "Describe an allowlisted SAP table using the local business table catalog.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        tableName: { type: "string" },
      },
      required: ["tableName"],
    },
  },
  {
    name: "ReadTableRows",
    description: "Read bounded rows from an allowlisted SAP table using generated read-only query input.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        tableName: { type: "string" },
        columns: { type: "array", items: { type: "string" } },
        filters: {
          type: "array",
          items: {
            type: "object",
            properties: {
              field: { type: "string" },
              operator: { type: "string", enum: ["eq", "ne", "lt", "le", "gt", "ge", "contains"] },
              value: {},
            },
          },
        },
        limit: { type: "number" },
        skip: { type: "number" },
      },
      required: ["tableName"],
    },
  },
  {
    name: "QueryBusinessData",
    description: "Translate a supported business object query into a safe bounded table read.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        businessObject: {
          type: "string",
          enum: ["sales_order", "purchase_order", "material", "customer", "vendor", "accounting_document", "material_document"],
        },
        criteria: { type: "object" },
        limit: { type: "number" },
        includeItems: { type: "boolean" },
      },
      required: ["businessObject"],
    },
  },
  {
    name: "GetAnalyticsCapabilities",
    description: "Describe safe analytics behaviors: parsing, grouping, aggregation, joins, and safeguards.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "AnalyzeBusinessData",
    description: "Run a safe generated read-only analytics query with validated joins, filters, groupBy, and aggregates.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        baseTable: { type: "string" },
        joins: {
          type: "array",
          items: {
            type: "object",
            properties: {
              type: { type: "string", enum: ["inner", "left"] },
              table: { type: "string" },
              left: { type: "object" },
              right: { type: "object" },
              leftField: { type: "string" },
              rightField: { type: "string" },
            },
          },
        },
        filters: { type: "array" },
        groupBy: { type: "array" },
        measures: { type: "array" },
        orderBy: { type: "array" },
        limit: { type: "number" },
      },
      required: ["baseTable"],
    },
  },
];

export function listAllowedTools(configOrList) {
  const config = Array.isArray(configOrList)
    ? { allowedTools: configOrList, toolExposure: "business" }
    : configOrList;
  const allowedTools = config?.allowedTools || BUSINESS_TOOL_NAMES;
  const allowed = new Set(allowedTools);
  return TOOL_DEFINITIONS.filter((tool) => BUSINESS_TOOL_NAMES.includes(tool.name) && allowed.has(tool.name));
}

export async function callTool({ name, args = {}, config }) {
  if (!BUSINESS_TOOL_NAMES.includes(name)) {
    throw Object.assign(new Error(`Tool is not exposed by the business agent: ${name}`), { status: 403 });
  }
  if (!config.allowedTools.includes(name)) {
    throw Object.assign(new Error(`Tool is not allowed in this runtime: ${name}`), { status: 403 });
  }
  switch (name) {
    case "Ping":
      return { ok: true, timestamp: new Date().toISOString() };
    case "GetServerInfo":
      return {
        name: "sap-business-query-agent",
        mode: config.mode,
        agentMode: config.agentMode,
        toolExposure: config.toolExposure,
        auth: config.authDisabled ? "disabled" : "xsuaa",
        defaultDestination: config.defaultDestination || "",
        tableReadsEnabled: config.tableReadsEnabled,
        defaultTableRows: config.defaultTableRows,
        maxTableRows: config.maxTableRows,
        allowedTableCount: config.allowedTables.length,
        tools: listAllowedTools(config).map((tool) => tool.name),
        policy: "read-only business table queries; no ABAP source tools, no mutations, no raw SQL, allowlisted tables only",
      };
    case "ResolveDestination":
      return summarizeDestination(await resolveDestinationByArgs(args, config));
    case "ConnectivityCheck": {
      const destination = await resolveDestinationByArgs(args, config);
      const proxy = await buildConnectivityProxy({ destination, bindings: config.bindings, timeoutMs: config.outboundTimeoutMs });
      return {
        destination: destination.name,
        proxyType: destination.proxyType,
        sapHost: hostOnly(destination.url),
        connectivity: connectivitySummary(proxy),
      };
    }
    case "GetSession": {
      const destination = await resolveDestinationByArgs(args, config);
      return getSession({ destination, bindings: config.bindings, timeoutMs: config.outboundTimeoutMs });
    }
    case "ListBusinessTables":
      return {
        allowedTableCount: config.allowedTables.length,
        tables: listCatalogTables(config.allowedTables),
      };
    case "DescribeTable": {
      const normalized = normalizeTableReadArgs({ tableName: args.tableName, limit: 1 }, config);
      return {
        ...describeKnownTable(normalized.tableName),
        metadataSource: "local catalog seeded from attached SAP standard table list",
        liveMetadata: "not fetched by this tool version",
      };
    }
    case "ReadTableRows": {
      const destination = await resolveDestinationByArgs(args, config);
      return readTableRows({ destination, bindings: config.bindings, args, config });
    }
    case "QueryBusinessData": {
      const mapped = mapBusinessQuery(args);
      const destination = await resolveDestinationByArgs(args, config);
      return {
        mapping: mapped,
        result: await readTableRows({
          destination,
          bindings: config.bindings,
          args: {
            tableName: mapped.tableName,
            filters: mapped.filters,
            limit: args.limit,
          },
          config,
        }),
      };
    }
    case "GetAnalyticsCapabilities":
      return ANALYTICS_CAPABILITIES;
    case "AnalyzeBusinessData": {
      const destination = await resolveDestinationByArgs(args, config);
      return analyzeBusinessData({ destination, bindings: config.bindings, args, config });
    }
    default:
      throw Object.assign(new Error(`Unknown tool: ${name}`), { status: 404 });
  }
}

async function resolveDestinationByArgs(args, config) {
  const destinationName = args.destinationName || config.defaultDestination;
  if (!destinationName) throw new Error("destinationName is required because no DEFAULT_SAP_DESTINATION is configured");
  return resolveDestination({ name: destinationName, bindings: config.bindings, timeoutMs: config.outboundTimeoutMs });
}

function summarizeDestination(destination) {
  return {
    name: destination.name,
    sapHost: hostOnly(destination.url),
    authentication: destination.authentication,
    proxyType: destination.proxyType,
    sapClient: destination.sapClient || "",
    cloudConnectorLocationId: destination.cloudConnectorLocationId || "",
  };
}
