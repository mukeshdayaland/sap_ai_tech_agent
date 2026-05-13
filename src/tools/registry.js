import { buildConnectivityProxy, connectivitySummary } from "../btp/connectivity-service.js";
import { resolveDestination } from "../btp/destination-service.js";
import {
  activateObjects,
  checkObject,
  getInactiveObjects,
  getIncludesList,
  getObjectStructure,
  getPackageContents,
  getSession,
  getTransaction,
  getTypeInfo,
  getWhereUsed,
  listTransports,
  lockObject,
  rawAdtRequest,
  readBehaviorDefinition,
  readBehaviorImplementation,
  readEnhancement,
  readEnhancementImplementation,
  readEnhancementSpot,
  readFunctionGroup,
  readFunctionModule,
  readMetadataExtension,
  readObjectInfo,
  readObjectMetadata,
  readObjectSource,
  readStructure,
  readTableType,
  searchObjects,
  unlockObject,
  updateObjectSource,
} from "../sap/adt.js";
import { hostOnly } from "../util/redact.js";

const SOURCE_ALIAS = {
  ReadClass: { kind: "source", objectType: "CLAS", nameArg: "class_name", sourcePart: "main" },
  GetClass: { kind: "source", objectType: "CLAS", nameArg: "class_name", sourcePart: "main" },
  GetLocalDefinitions: { kind: "source", objectType: "CLAS", nameArg: "class_name", sourcePart: "locals_definitions" },
  GetLocalTypes: { kind: "source", objectType: "CLAS", nameArg: "class_name", sourcePart: "locals_definitions" },
  GetLocalTestClass: { kind: "source", objectType: "CLAS", nameArg: "class_name", sourcePart: "testclasses" },
  GetLocalMacros: { kind: "source", objectType: "CLAS", nameArg: "class_name", sourcePart: "macros" },
  ReadInterface: { kind: "source", objectType: "INTF", nameArg: "interface_name", sourcePart: "main" },
  GetInterface: { kind: "source", objectType: "INTF", nameArg: "interface_name", sourcePart: "main" },
  ReadProgram: { kind: "source", objectType: "PROG", nameArg: "program_name", sourcePart: "main" },
  GetProgram: { kind: "source", objectType: "PROG", nameArg: "program_name", sourcePart: "main" },
  GetProgFullCode: { kind: "source", objectType: "PROG", nameArg: "program_name", sourcePart: "main" },
  GetInclude: { kind: "source", objectType: "INCLUDE", nameArg: "include_name", sourcePart: "main" },
  ReadView: { kind: "source", objectType: "DDLS", nameArg: "view_name", sourcePart: "main" },
  GetView: { kind: "source", objectType: "DDLS", nameArg: "view_name", sourcePart: "main" },
  ReadTable: { kind: "metadata", objectType: "TABL", nameArg: "table_name" },
  GetTable: { kind: "metadata", objectType: "TABL", nameArg: "table_name" },
  ReadStructure: { kind: "metadata", objectType: "STRUCTURE", nameArg: "structure_name" },
  GetStructure: { kind: "metadata", objectType: "STRUCTURE", nameArg: "structure_name" },
  ReadTableType: { kind: "metadata", objectType: "TABLE_TYPE", nameArg: "table_type_name" },
  GetTableType: { kind: "metadata", objectType: "TABLE_TYPE", nameArg: "table_type_name" },
  ReadDomain: { kind: "metadata", objectType: "DOMAIN", nameArg: "domain_name" },
  GetDomain: { kind: "metadata", objectType: "DOMAIN", nameArg: "domain_name" },
  ReadDataElement: { kind: "metadata", objectType: "DATA_ELEMENT", nameArg: "data_element_name" },
  GetDataElement: { kind: "metadata", objectType: "DATA_ELEMENT", nameArg: "data_element_name" },
  ReadPackage: { kind: "metadata", objectType: "PACKAGE", nameArg: "package_name" },
  GetPackage: { kind: "metadata", objectType: "PACKAGE", nameArg: "package_name" },
  ReadServiceDefinition: { kind: "source", objectType: "SERVICE_DEFINITION", nameArg: "service_definition_name", sourcePart: "main" },
  GetServiceDefinition: { kind: "source", objectType: "SERVICE_DEFINITION", nameArg: "service_definition_name", sourcePart: "main" },
  ReadServiceBinding: { kind: "metadata", objectType: "SERVICE_BINDING", nameArg: "service_binding_name" },
  GetServiceBinding: { kind: "metadata", objectType: "SERVICE_BINDING", nameArg: "service_binding_name" },
};

const MUTATION_TOOLS = new Set([
  "ExecuteAdtRequest",
  "LockObject",
  "UnlockObject",
  "CheckObject",
  "ActivateObjects",
  "UpdateObjectSource",
]);

const CORE_TOOLS = new Set(["Ping", "GetServerInfo", "ResolveDestination", "ConnectivityCheck", "GetSession"]);

export const TOOL_DEFINITIONS = [
  {
    name: "Ping",
    description: "Health-style ping for the stripped Codex SAP BTP MCP server.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "GetServerInfo",
    description: "Return runtime mode and safe server capabilities.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ResolveDestination",
    description: "Resolve a SAP BTP Destination by name without returning secrets.",
    inputSchema: {
      type: "object",
      properties: { destinationName: { type: "string" } },
      required: ["destinationName"],
    },
  },
  {
    name: "ConnectivityCheck",
    description: "Validate whether an OnPremise destination has Connectivity Service proxy metadata.",
    inputSchema: {
      type: "object",
      properties: { destinationName: { type: "string" } },
      required: ["destinationName"],
    },
  },
  {
    name: "GetSession",
    description: "Run a safe SAP ADT discovery smoke test through the resolved destination.",
    inputSchema: {
      type: "object",
      properties: { destinationName: { type: "string" } },
    },
  },
  {
    name: "ReadObjectMetadata",
    description: "Optional safe read probe for a caller-supplied ADT metadata path.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        objectPath: { type: "string" },
      },
      required: ["objectPath"],
    },
  },
  {
    name: "SearchObject",
    description: "Original-compatible ADT repository search for ABAP objects by query, type, and package.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        query: { type: "string" },
        objectType: { type: "string" },
        packageName: { type: "string" },
        maxResults: { type: "number" },
      },
      required: ["query"],
    },
  },
  {
    name: "ReadAbapObjectSource",
    description: "Read full source for supported ABAP source objects through ADT.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        objectType: { type: "string", description: "CLAS, INTF, PROG, INCLUDE, DDLS" },
        objectName: { type: "string" },
        sourcePart: { type: "string", description: "main, locals_definitions, locals_implementation, testclasses, macros" },
        version: { type: "string" },
      },
      required: ["objectType", "objectName"],
    },
  },
  {
    name: "GetObjectInfo",
    description: "Original-compatible safe metadata read for ABAP repository objects.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        objectType: { type: "string" },
        objectName: { type: "string" },
        objectPath: { type: "string" },
      },
    },
  },
  {
    name: "ExecuteAdtRequest",
    description: "Controlled raw ADT request under /sap/bc/adt for original-tool coverage. Mutations require confirmMutation=true.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        path: { type: "string" },
        method: { type: "string" },
        accept: { type: "string" },
        contentType: { type: "string" },
        body: { type: "string" },
        fetchCsrf: { type: "boolean" },
        confirmMutation: { type: "boolean" },
      },
      required: ["path"],
    },
  },
  {
    name: "ReadFunctionGroup",
    description: "[read-only] Read ABAP function group metadata through ADT.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        function_group_name: { type: "string" },
      },
      required: ["function_group_name"],
    },
  },
  {
    name: "ReadFunctionModule",
    description: "[read-only] Read ABAP function module source and metadata through ADT.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        function_module_name: { type: "string" },
        function_group_name: { type: "string" },
        version: { type: "string" },
      },
      required: ["function_module_name", "function_group_name"],
    },
  },
  {
    name: "ReadBehaviorDefinition",
    description: "[read-only] Read RAP behavior definition source and metadata through ADT.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        behavior_definition_name: { type: "string" },
        version: { type: "string" },
      },
      required: ["behavior_definition_name"],
    },
  },
  {
    name: "ReadBehaviorImplementation",
    description: "[read-only] Read behavior implementation class source and metadata through ADT.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        behavior_implementation_name: { type: "string" },
        version: { type: "string" },
      },
      required: ["behavior_implementation_name"],
    },
  },
  {
    name: "ReadMetadataExtension",
    description: "[read-only] Read ABAP metadata extension DDLX source and metadata through ADT.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        metadata_extension_name: { type: "string" },
        version: { type: "string" },
      },
      required: ["metadata_extension_name"],
    },
  },
  {
    name: "GetPackageContents",
    description: "[read-only] Fetch package contents node structure for an ABAP package.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        package_name: { type: "string" },
        node_id: { type: "string" },
        include_descriptions: { type: "boolean" },
      },
      required: ["package_name"],
    },
  },
  {
    name: "GetWhereUsed",
    description: "[read-only] Run ADT where-used analysis for a repository object.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        object_name: { type: "string" },
        object_type: { type: "string" },
        enable_all_types: { type: "boolean" },
        scope_xml: { type: "string" },
      },
      required: ["object_name", "object_type"],
    },
  },
  {
    name: "GetObjectStructure",
    description: "[read-only] Retrieve ADT object structure tree XML for a repository object.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        objecttype: { type: "string" },
        objectname: { type: "string" },
        object_type: { type: "string" },
        object_name: { type: "string" },
      },
    },
  },
  {
    name: "GetInactiveObjects",
    description: "[read-only] List inactive ABAP objects pending activation.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
      },
    },
  },
  {
    name: "GetIncludesList",
    description: "[read-only] List includes belonging to an ABAP program using ADT data preview.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        program_name: { type: "string" },
      },
      required: ["program_name"],
    },
  },
  {
    name: "GetTypeInfo",
    description: "[read-only] Resolve friendly metadata for a DDIC or repository type.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        object_name: { type: "string" },
        object_type: { type: "string" },
      },
      required: ["object_name"],
    },
  },
  {
    name: "GetTransaction",
    description: "[read-only] Read ADT metadata for a SAP transaction code.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        transaction_code: { type: "string" },
      },
      required: ["transaction_code"],
    },
  },
  {
    name: "ReadEnhancement",
    description: "[read-only] Read enhancement metadata through ADT.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        enhancement_name: { type: "string" },
      },
      required: ["enhancement_name"],
    },
  },
  {
    name: "ReadEnhancementSpot",
    description: "[read-only] Read enhancement spot metadata through ADT.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        enhancement_spot_name: { type: "string" },
      },
      required: ["enhancement_spot_name"],
    },
  },
  {
    name: "ReadEnhancementImplementation",
    description: "[read-only] Read enhancement implementation metadata through ADT.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        enhancement_implementation_name: { type: "string" },
      },
      required: ["enhancement_implementation_name"],
    },
  },
  {
    name: "ListTransports",
    description: "[read-only] List ADT transport requests for a user.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        user: { type: "string" },
        modifiable_only: { type: "boolean" },
      },
    },
  },
  {
    name: "LockObject",
    description: "[write-lifecycle] Lock a supported ADT object for modification. Requires confirmMutation=true.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        object_type: { type: "string" },
        object_name: { type: "string" },
        object_path: { type: "string" },
        access_mode: { type: "string" },
        confirmMutation: { type: "boolean" },
      },
      required: ["confirmMutation"],
    },
  },
  {
    name: "UnlockObject",
    description: "[write-lifecycle] Unlock a previously locked ADT object. Requires lockHandle and confirmMutation=true.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        object_type: { type: "string" },
        object_name: { type: "string" },
        object_path: { type: "string" },
        lockHandle: { type: "string" },
        lock_handle: { type: "string" },
        confirmMutation: { type: "boolean" },
      },
      required: ["lockHandle", "confirmMutation"],
    },
  },
  {
    name: "CheckObject",
    description: "[write-lifecycle] Run ADT syntax/checkrun for an object or proposed inline source. Requires confirmMutation=true because ADT checkruns can create backend state.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        object_type: { type: "string" },
        object_name: { type: "string" },
        object_path: { type: "string" },
        version: { type: "string" },
        source: { type: "string" },
        source_path: { type: "string" },
        confirmMutation: { type: "boolean" },
      },
      required: ["confirmMutation"],
    },
  },
  {
    name: "ActivateObjects",
    description: "[write-lifecycle] Activate one or more ADT objects. Requires confirmMutation=true.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        objects: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              type: { type: "string" },
              uri: { type: "string" },
            },
          },
        },
        preauditRequested: { type: "boolean" },
        confirmMutation: { type: "boolean" },
      },
      required: ["objects", "confirmMutation"],
    },
  },
  {
    name: "UpdateObjectSource",
    description: "[write-lifecycle] PUT ABAP source to an ADT source endpoint. Requires lockHandle when backend enforces locks and confirmMutation=true.",
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        object_type: { type: "string" },
        object_name: { type: "string" },
        object_path: { type: "string" },
        sourcePart: { type: "string" },
        source: { type: "string" },
        lockHandle: { type: "string" },
        lock_handle: { type: "string" },
        transportRequest: { type: "string" },
        transport_request: { type: "string" },
        confirmMutation: { type: "boolean" },
      },
      required: ["source", "confirmMutation"],
    },
  },
  ...sourceAliasTools(),
];

export function listAllowedTools(selector) {
  const config = Array.isArray(selector) ? { allowedTools: selector, toolExposure: "full" } : selector;
  const allowedTools = config?.allowedTools || ["*"];
  const tools = TOOL_DEFINITIONS.filter((tool) => isVisibleInExposure(tool.name, config?.toolExposure || "full"));
  if (allowedTools.includes("*")) return tools;
  const allowed = new Set(allowedTools);
  return tools.filter((tool) => allowed.has(tool.name));
}

export async function callTool({ name, args = {}, config }) {
  if (!isVisibleInExposure(name, config.toolExposure || "full")) {
    throw Object.assign(new Error(`Tool is not exposed in ${config.toolExposure || "full"} mode: ${name}`), { status: 403 });
  }
  if (!config.allowedTools.includes("*") && !config.allowedTools.includes(name)) {
    throw Object.assign(new Error(`Tool is not allowed in this runtime: ${name}`), { status: 403 });
  }
  switch (name) {
    case "Ping":
      return { ok: true, timestamp: new Date().toISOString() };
    case "GetServerInfo":
      return {
        name: "codex-sap-btp-mcp",
        mode: config.mode,
        toolExposure: config.toolExposure || "full",
        auth: config.authDisabled ? "disabled" : "xsuaa",
        tools: listAllowedTools(config).map((tool) => tool.name),
        policy: "expanded original-compatible ADT tools; write lifecycle tools and raw mutations require confirmMutation=true",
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
    case "ReadObjectMetadata": {
      const destination = await resolveDestinationByArgs(args, config);
      return readObjectMetadata({
        destination,
        bindings: config.bindings,
        objectPath: args.objectPath,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "SearchObject": {
      const destination = await resolveDestinationByArgs(args, config);
      return searchObjects({
        destination,
        bindings: config.bindings,
        query: args.query,
        objectType: args.objectType,
        packageName: args.packageName,
        maxResults: args.maxResults,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ReadAbapObjectSource": {
      const destination = await resolveDestinationByArgs(args, config);
      return readObjectSource({
        destination,
        bindings: config.bindings,
        objectType: args.objectType,
        objectName: args.objectName,
        sourcePart: args.sourcePart,
        version: args.version,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "GetObjectInfo": {
      const destination = await resolveDestinationByArgs(args, config);
      return readObjectInfo({
        destination,
        bindings: config.bindings,
        objectType: args.objectType,
        objectName: args.objectName,
        objectPath: args.objectPath,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ExecuteAdtRequest": {
      const destination = await resolveDestinationByArgs(args, config);
      return rawAdtRequest({
        destination,
        bindings: config.bindings,
        path: args.path,
        method: args.method,
        accept: args.accept,
        contentType: args.contentType,
        body: args.body,
        fetchCsrf: args.fetchCsrf,
        confirmMutation: args.confirmMutation,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ReadFunctionGroup": {
      const destination = await resolveDestinationByArgs(args, config);
      return readFunctionGroup({
        destination,
        bindings: config.bindings,
        functionGroupName: args.function_group_name,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ReadFunctionModule": {
      const destination = await resolveDestinationByArgs(args, config);
      return readFunctionModule({
        destination,
        bindings: config.bindings,
        functionModuleName: args.function_module_name,
        functionGroupName: args.function_group_name,
        version: args.version || "active",
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ReadBehaviorDefinition": {
      const destination = await resolveDestinationByArgs(args, config);
      return readBehaviorDefinition({
        destination,
        bindings: config.bindings,
        behaviorDefinitionName: args.behavior_definition_name,
        version: args.version || "active",
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ReadBehaviorImplementation": {
      const destination = await resolveDestinationByArgs(args, config);
      return readBehaviorImplementation({
        destination,
        bindings: config.bindings,
        behaviorImplementationName: args.behavior_implementation_name,
        version: args.version || "active",
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ReadMetadataExtension": {
      const destination = await resolveDestinationByArgs(args, config);
      return readMetadataExtension({
        destination,
        bindings: config.bindings,
        metadataExtensionName: args.metadata_extension_name,
        version: args.version || "active",
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "GetPackageContents": {
      const destination = await resolveDestinationByArgs(args, config);
      return getPackageContents({
        destination,
        bindings: config.bindings,
        packageName: args.package_name,
        nodeId: args.node_id,
        includeDescriptions: args.include_descriptions,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "GetWhereUsed": {
      const destination = await resolveDestinationByArgs(args, config);
      return getWhereUsed({
        destination,
        bindings: config.bindings,
        objectName: args.object_name,
        objectType: args.object_type,
        enableAllTypes: args.enable_all_types,
        scopeXml: args.scope_xml,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "GetObjectStructure": {
      const destination = await resolveDestinationByArgs(args, config);
      return getObjectStructure({
        destination,
        bindings: config.bindings,
        objectType: args.objecttype || args.object_type,
        objectName: args.objectname || args.object_name,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "GetInactiveObjects": {
      const destination = await resolveDestinationByArgs(args, config);
      return getInactiveObjects({
        destination,
        bindings: config.bindings,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "GetIncludesList": {
      const destination = await resolveDestinationByArgs(args, config);
      return getIncludesList({
        destination,
        bindings: config.bindings,
        programName: args.program_name,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "GetTypeInfo": {
      const destination = await resolveDestinationByArgs(args, config);
      return getTypeInfo({
        destination,
        bindings: config.bindings,
        objectName: args.object_name,
        objectType: args.object_type,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "GetTransaction": {
      const destination = await resolveDestinationByArgs(args, config);
      return getTransaction({
        destination,
        bindings: config.bindings,
        transactionCode: args.transaction_code,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ReadEnhancement": {
      const destination = await resolveDestinationByArgs(args, config);
      return readEnhancement({
        destination,
        bindings: config.bindings,
        enhancementName: args.enhancement_name,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ReadEnhancementSpot": {
      const destination = await resolveDestinationByArgs(args, config);
      return readEnhancementSpot({
        destination,
        bindings: config.bindings,
        enhancementSpotName: args.enhancement_spot_name,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ReadEnhancementImplementation": {
      const destination = await resolveDestinationByArgs(args, config);
      return readEnhancementImplementation({
        destination,
        bindings: config.bindings,
        enhancementImplementationName: args.enhancement_implementation_name,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ListTransports": {
      const destination = await resolveDestinationByArgs(args, config);
      return listTransports({
        destination,
        bindings: config.bindings,
        user: args.user,
        modifiableOnly: args.modifiable_only !== false,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "LockObject": {
      const destination = await resolveDestinationByArgs(args, config);
      return lockObject({
        destination,
        bindings: config.bindings,
        objectType: args.object_type,
        objectName: args.object_name,
        objectPath: args.object_path,
        accessMode: args.access_mode,
        confirmMutation: args.confirmMutation,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "UnlockObject": {
      const destination = await resolveDestinationByArgs(args, config);
      return unlockObject({
        destination,
        bindings: config.bindings,
        objectType: args.object_type,
        objectName: args.object_name,
        objectPath: args.object_path,
        lockHandle: args.lockHandle || args.lock_handle,
        confirmMutation: args.confirmMutation,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "CheckObject": {
      const destination = await resolveDestinationByArgs(args, config);
      return checkObject({
        destination,
        bindings: config.bindings,
        objectType: args.object_type,
        objectName: args.object_name,
        objectPath: args.object_path,
        version: args.version,
        source: args.source,
        sourcePath: args.source_path,
        confirmMutation: args.confirmMutation,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "ActivateObjects": {
      const destination = await resolveDestinationByArgs(args, config);
      return activateObjects({
        destination,
        bindings: config.bindings,
        objects: args.objects,
        preauditRequested: args.preauditRequested,
        confirmMutation: args.confirmMutation,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    case "UpdateObjectSource": {
      const destination = await resolveDestinationByArgs(args, config);
      return updateObjectSource({
        destination,
        bindings: config.bindings,
        objectType: args.object_type,
        objectName: args.object_name,
        objectPath: args.object_path,
        sourcePart: args.sourcePart,
        source: args.source,
        lockHandle: args.lockHandle || args.lock_handle,
        transportRequest: args.transportRequest || args.transport_request,
        confirmMutation: args.confirmMutation,
        timeoutMs: config.outboundTimeoutMs,
      });
    }
    default:
      if (SOURCE_ALIAS[name]) {
        const destination = await resolveDestinationByArgs(args, config);
        const alias = SOURCE_ALIAS[name];
        return alias.kind === "source"
          ? readObjectSource({
            destination,
            bindings: config.bindings,
            objectType: alias.objectType,
            objectName: args[alias.nameArg],
            sourcePart: args.sourcePart || alias.sourcePart,
            version: args.version,
            timeoutMs: config.outboundTimeoutMs,
          })
          : readObjectInfo({
            destination,
            bindings: config.bindings,
            objectType: alias.objectType,
            objectName: args[alias.nameArg],
            timeoutMs: config.outboundTimeoutMs,
          });
      }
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

function isVisibleInExposure(name, exposure) {
  const mode = String(exposure || "full").toLowerCase();
  if (["full", "all", "admin"].includes(mode)) return true;
  if (["minimal", "core"].includes(mode)) return CORE_TOOLS.has(name);
  if (["readonly", "read-only", "review"].includes(mode)) return !MUTATION_TOOLS.has(name);
  if (["developer", "dev"].includes(mode)) return true;
  return !MUTATION_TOOLS.has(name);
}

function sourceAliasTools() {
  return Object.entries(SOURCE_ALIAS).map(([name, alias]) => ({
    name,
    description: `Original-compatible ${alias.kind === "source" ? "source" : "metadata"} read tool for ${alias.objectType}.`,
    inputSchema: {
      type: "object",
      properties: {
        destinationName: { type: "string" },
        [alias.nameArg]: { type: "string" },
        sourcePart: { type: "string" },
        version: { type: "string" },
      },
      required: [alias.nameArg],
    },
  }));
}
