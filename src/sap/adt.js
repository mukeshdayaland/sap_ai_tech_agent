import { buildConnectivityProxy } from "../btp/connectivity-service.js";
import { requestText } from "../util/http.js";
import { hostOnly } from "../util/redact.js";

export async function getSession({ destination, bindings, timeoutMs = 30000 }) {
  const proxy = await buildConnectivityProxy({ destination, bindings, timeoutMs });
  const headers = adtHeaders(destination, proxy);
  const url = `${destination.url.replace(/\/$/, "")}/sap/bc/adt/discovery`;
  const response = await requestText(url, { headers, proxy, timeoutMs });
  if (response.status >= 400) {
    throw classifyAdtError(response.status, response.body);
  }
  return {
    reachable: true,
    destination: destination.name,
    sapHost: hostOnly(destination.url),
    authentication: destination.authentication,
    proxyType: destination.proxyType,
    sapClient: destination.sapClient || "",
    httpStatus: response.status,
  };
}

export async function searchObjects({ destination, bindings, query, objectType = "", packageName = "", maxResults = 50, timeoutMs = 30000 }) {
  const params = new URLSearchParams({
    operation: "quickSearch",
    query: query || "*",
    maxResults: String(maxResults || 50),
  });
  if (objectType) params.set("objectType", objectType);
  if (packageName) params.set("packageName", packageName);
  return adtSafeTextRequest({
    destination,
    bindings,
    path: `/sap/bc/adt/repository/informationsystem/search?${params.toString()}`,
    parseKind: "searchResults",
    timeoutMs,
  });
}

export async function readObjectSource({ destination, bindings, objectType, objectName, sourcePart = "main", version = "", timeoutMs = 30000 }) {
  return adtSafeTextRequest({
    destination,
    bindings,
    path: sourcePathFor(objectType, objectName, sourcePart, version),
    accept: "text/plain, */*",
    timeoutMs,
  });
}

export async function readFunctionGroup({ destination, bindings, functionGroupName, timeoutMs = 30000 }) {
  const name = sapName(functionGroupName);
  return readCompositeObject({
    destination,
    bindings,
    objectName: functionGroupName,
    metadataPath: `/sap/bc/adt/functions/groups/${name}`,
    timeoutMs,
  });
}

export async function readFunctionModule({ destination, bindings, functionModuleName, functionGroupName, version = "active", timeoutMs = 30000 }) {
  const group = sapName(functionGroupName);
  const module = sapName(functionModuleName);
  const base = `/sap/bc/adt/functions/groups/${group}/fmodules/${module}`;
  return readCompositeObject({
    destination,
    bindings,
    objectName: functionModuleName,
    metadataPath: base,
    sourcePath: `${base}/source/main${versionQuery(version)}`,
    version,
    timeoutMs,
  });
}

export async function readBehaviorDefinition({ destination, bindings, behaviorDefinitionName, version = "active", timeoutMs = 30000 }) {
  const name = sapName(behaviorDefinitionName);
  const base = `/sap/bc/adt/bo/behaviordefinitions/${name}`;
  return readCompositeObject({
    destination,
    bindings,
    objectName: behaviorDefinitionName,
    metadataPath: `${base}?version=${encodeURIComponent(version)}`,
    sourcePath: `${base}/source/main?version=${encodeURIComponent(version)}`,
    version,
    timeoutMs,
  });
}

export async function readBehaviorImplementation({ destination, bindings, behaviorImplementationName, version = "active", timeoutMs = 30000 }) {
  return readCompositeObject({
    destination,
    bindings,
    objectName: behaviorImplementationName,
    metadataPath: metadataPathFor("CLAS", behaviorImplementationName),
    sourcePath: sourcePathFor("CLAS", behaviorImplementationName, "main", version),
    version,
    timeoutMs,
  });
}

export async function readMetadataExtension({ destination, bindings, metadataExtensionName, version = "active", timeoutMs = 30000 }) {
  const name = sapName(metadataExtensionName);
  const base = `/sap/bc/adt/ddic/ddlx/sources/${name}`;
  return readCompositeObject({
    destination,
    bindings,
    objectName: metadataExtensionName,
    metadataPath: base,
    sourcePath: `${base}/source/main${versionQuery(version)}`,
    version,
    timeoutMs,
  });
}

export async function getObjectStructure({ destination, bindings, objectType, objectName, timeoutMs = 30000 }) {
  const params = new URLSearchParams({
    objecttype: objectType,
    objectname: objectName,
  });
  return adtSafeTextRequest({
    destination,
    bindings,
    path: `/sap/bc/adt/repository/objectstructure?${params.toString()}`,
    accept: "application/vnd.sap.adt.projectexplorer.objectstructure+xml, application/xml, */*",
    parseKind: "objectStructure",
    timeoutMs,
  });
}

export async function getInactiveObjects({ destination, bindings, timeoutMs = 30000 }) {
  return adtSafeTextRequest({
    destination,
    bindings,
    path: "/sap/bc/adt/activation/inactiveobjects",
    accept: "application/vnd.sap.adt.inactivectsobjects.v1+xml, application/xml;q=0.8, */*",
    parseKind: "inactiveObjects",
    timeoutMs,
  });
}

export async function getPackageContents({ destination, bindings, packageName, nodeId = "", includeDescriptions = true, timeoutMs = 30000 }) {
  if (!packageName) throw new Error("packageName is required");
  const params = new URLSearchParams({
    parent_type: "DEVC/K",
    parent_name: packageName.toUpperCase(),
    parent_tech_name: packageName.toUpperCase(),
    withShortDescriptions: String(includeDescriptions !== false),
  });
  if (nodeId) params.set("node_id", nodeId);
  const nodeKey = nodeId || "000000";
  const body = `<?xml version="1.0" encoding="UTF-8"?><asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0"><asx:values><DATA><TV_NODEKEY>${escapeXml(nodeKey)}</TV_NODEKEY></DATA></asx:values></asx:abap>`;
  return adtReadPostRequest({
    destination,
    bindings,
    path: `/sap/bc/adt/repository/nodestructure?${params.toString()}`,
    body,
    accept: "application/vnd.sap.as+xml;dataname=com.sap.adt.RepositoryObjectTreeContent, application/vnd.sap.adt.repository.nodestructure.v1+xml, application/xml, */*",
    contentType: "application/vnd.sap.as+xml; charset=UTF-8; dataname=null",
    parseKind: "packageContents",
    timeoutMs,
  });
}

export async function getWhereUsed({ destination, bindings, objectName, objectType, enableAllTypes = false, scopeXml = "", timeoutMs = 30000 }) {
  if (!objectName) throw new Error("objectName is required");
  if (!objectType) throw new Error("objectType is required");
  const objectUri = objectUriForWhereUsed(objectType, objectName);
  const encodedUri = encodeURIComponent(objectUri);
  let effectiveScopeXml = scopeXml;
  if (!effectiveScopeXml) {
    const scopeBody = '<?xml version="1.0" encoding="UTF-8"?><usagereferences:usageScopeRequest xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:affectedObjects/></usagereferences:usageScopeRequest>';
    const scopeResponse = await adtReadPostRequest({
      destination,
      bindings,
      path: `/sap/bc/adt/repository/informationsystem/usageReferences/scope?uri=${encodedUri}`,
      body: scopeBody,
      accept: "application/vnd.sap.adt.repository.usagereferences.scope.response.v1+xml",
      contentType: "application/vnd.sap.adt.repository.usagereferences.scope.request.v1+xml",
      timeoutMs,
    });
    effectiveScopeXml = enableAllTypes ? scopeResponse.body.replace(/isSelected="false"/g, 'isSelected="true"') : scopeResponse.body;
  }
  const scopeContent = effectiveScopeXml
    .replace(/<\?xml[^>]*\?>/, "")
    .replace(/<usagereferences:usageScopeResult[^>]*>/, "<usagereferences:scope>")
    .replace(/<\/usagereferences:usageScopeResult>/, "</usagereferences:scope>");
  const searchBody = `<?xml version="1.0" encoding="UTF-8"?><usagereferences:usageReferenceRequest xmlns:usagereferences="http://www.sap.com/adt/ris/usageReferences"><usagereferences:affectedObjects/>${scopeContent}</usagereferences:usageReferenceRequest>`;
  return adtReadPostRequest({
    destination,
    bindings,
    path: `/sap/bc/adt/repository/informationsystem/usageReferences?uri=${encodedUri}`,
    body: searchBody,
    accept: "application/vnd.sap.adt.repository.usagereferences.result.v1+xml",
    contentType: "application/vnd.sap.adt.repository.usagereferences.request.v1+xml",
    parseKind: "whereUsed",
    timeoutMs,
  });
}

export async function readObjectInfo({ destination, bindings, objectType, objectName, objectPath = "", timeoutMs = 30000 }) {
  const path = objectPath || metadataPathFor(objectType, objectName);
  return adtSafeTextRequest({
    destination,
    bindings,
    path,
    accept: "application/xml, text/xml, application/json, */*",
    parseKind: "metadata",
    timeoutMs,
  });
}

export async function readObjectMetadata({ destination, bindings, objectPath, timeoutMs = 30000 }) {
  if (!objectPath || !objectPath.startsWith("/sap/bc/adt/")) {
    throw new Error("objectPath must be a safe ADT path beginning with /sap/bc/adt/");
  }
  return adtSafeTextRequest({ destination, bindings, path: objectPath, timeoutMs, previewLimit: 1000, parseKind: "metadata" });
}

export async function getIncludesList({ destination, bindings, programName, timeoutMs = 30000 }) {
  if (!programName) throw new Error("programName is required");
  const sql = `SELECT include FROM d010inc WHERE master = '${String(programName).trim().toUpperCase().replace(/'/g, "''")}'`;
  return adtReadPostRequest({
    destination,
    bindings,
    path: "/sap/bc/adt/datapreview/freestyle?rowNumber=500",
    body: sql,
    accept: "application/xml, application/vnd.sap.adt.datapreview.table.v1+xml, */*",
    contentType: "text/plain; charset=utf-8",
    parseKind: "dataPreview",
    timeoutMs,
  });
}

export async function getTypeInfo({ destination, bindings, objectName, objectType = "", timeoutMs = 30000 }) {
  if (!objectName) throw new Error("objectName is required");
  const candidates = objectType
    ? [objectType]
    : ["DATA_ELEMENT", "DOMAIN", "STRUCTURE", "TABLE", "TABLE_TYPE", "DDLS", "CLASS", "INTERFACE"];
  const attempts = [];
  for (const candidate of candidates) {
    try {
      const result = await readObjectInfo({
        destination,
        bindings,
        objectType: candidate,
        objectName,
        timeoutMs,
      });
      return { matchedType: candidate, ...result };
    } catch (error) {
      attempts.push({ objectType: candidate, error: error.message });
    }
  }
  const error = new Error(`Type info not found for ${objectName}`);
  error.attempts = attempts;
  throw error;
}

export async function getTransaction({ destination, bindings, transactionCode, timeoutMs = 30000 }) {
  if (!transactionCode) throw new Error("transactionCode is required");
  return adtSafeTextRequest({
    destination,
    bindings,
    path: `/sap/bc/adt/vit/wb/object_type/transactions/object_name/${sapName(transactionCode)}`,
    accept: "application/xml, text/xml, */*",
    parseKind: "metadata",
    timeoutMs,
  });
}

export async function readStructure({ destination, bindings, structureName, timeoutMs = 30000 }) {
  return readObjectInfo({ destination, bindings, objectType: "STRUCTURE", objectName: structureName, timeoutMs });
}

export async function readTableType({ destination, bindings, tableTypeName, timeoutMs = 30000 }) {
  return readObjectInfo({ destination, bindings, objectType: "TABLE_TYPE", objectName: tableTypeName, timeoutMs });
}

export async function readEnhancement({ destination, bindings, enhancementName, timeoutMs = 30000 }) {
  return readObjectInfo({ destination, bindings, objectType: "ENHANCEMENT", objectName: enhancementName, timeoutMs });
}

export async function readEnhancementSpot({ destination, bindings, enhancementSpotName, timeoutMs = 30000 }) {
  return readObjectInfo({ destination, bindings, objectType: "ENHANCEMENT_SPOT", objectName: enhancementSpotName, timeoutMs });
}

export async function readEnhancementImplementation({ destination, bindings, enhancementImplementationName, timeoutMs = 30000 }) {
  return readObjectInfo({ destination, bindings, objectType: "ENHANCEMENT_IMPLEMENTATION", objectName: enhancementImplementationName, timeoutMs });
}

export async function listTransports({ destination, bindings, user = "", modifiableOnly = true, timeoutMs = 30000 }) {
  const params = new URLSearchParams();
  if (user) params.set("user", user.toUpperCase());
  if (modifiableOnly) params.set("status", "D");
  const suffix = params.toString() ? `?${params.toString()}` : "";
  return adtSafeTextRequest({
    destination,
    bindings,
    path: `/sap/bc/adt/cts/transportrequests${suffix}`,
    accept: "application/vnd.sap.as+xml, application/xml, */*",
    parseKind: "transports",
    timeoutMs,
  });
}

export async function lockObject({ destination, bindings, objectType, objectName, objectPath = "", accessMode = "MODIFY", confirmMutation = false, timeoutMs = 30000 }) {
  requireConfirmedMutation(confirmMutation);
  const basePath = objectPath || metadataPathFor(objectType, objectName);
  const path = `${basePath}?_action=LOCK&accessMode=${encodeURIComponent(accessMode || "MODIFY")}`;
  return rawAdtRequest({
    destination,
    bindings,
    path,
    method: "POST",
    accept: "application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result2, application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.lock.result, application/xml, */*",
    fetchCsrf: true,
    confirmMutation: true,
    parseKind: "lock",
    timeoutMs,
  });
}

export async function unlockObject({ destination, bindings, objectType, objectName, objectPath = "", lockHandle, confirmMutation = false, timeoutMs = 30000 }) {
  requireConfirmedMutation(confirmMutation);
  if (!lockHandle) throw new Error("lockHandle is required");
  const basePath = objectPath || metadataPathFor(objectType, objectName);
  const path = `${basePath}?_action=UNLOCK&lockHandle=${encodeURIComponent(lockHandle)}`;
  return rawAdtRequest({
    destination,
    bindings,
    path,
    method: "POST",
    accept: "application/xml, text/plain, */*",
    fetchCsrf: true,
    confirmMutation: true,
    parseKind: "metadata",
    timeoutMs,
  });
}

export async function checkObject({ destination, bindings, objectType, objectName, objectPath = "", version = "inactive", source = "", sourcePath = "", confirmMutation = false, timeoutMs = 30000 }) {
  requireConfirmedMutation(confirmMutation);
  const basePath = objectPath || metadataPathFor(objectType, objectName);
  const body = source
    ? buildInlineCheckXml(basePath, sourcePath || `${basePath}/source/main`, source)
    : buildCheckXml([{ uri: basePath, version }]);
  return rawAdtRequest({
    destination,
    bindings,
    path: "/sap/bc/adt/checkruns?reporters=abapCheckRun",
    method: "POST",
    accept: "application/vnd.sap.adt.checkmessages+xml, application/xml, */*",
    contentType: "application/vnd.sap.adt.checkobjects+xml; charset=utf-8",
    body,
    fetchCsrf: true,
    confirmMutation: true,
    parseKind: "checkRun",
    timeoutMs,
  });
}

export async function activateObjects({ destination, bindings, objects, preauditRequested = true, confirmMutation = false, timeoutMs = 30000 }) {
  requireConfirmedMutation(confirmMutation);
  if (!Array.isArray(objects) || objects.length === 0) throw new Error("objects must be a non-empty array");
  const resolved = objects.map((item) => ({
    name: String(item.name || item.objectName || "").trim().toUpperCase(),
    type: String(item.type || item.objectType || "").trim(),
    uri: item.uri || metadataPathFor(item.type || item.objectType, item.name || item.objectName),
  }));
  const body = buildObjectReferencesXml(resolved);
  const query = `method=activate&preauditRequested=${preauditRequested !== false}`;
  return rawAdtRequest({
    destination,
    bindings,
    path: `/sap/bc/adt/activation?${query}`,
    method: "POST",
    accept: "application/xml, application/vnd.sap.adt.activation.result+xml, */*",
    contentType: "application/vnd.sap.adt.activation.request+xml; charset=utf-8",
    body,
    fetchCsrf: true,
    confirmMutation: true,
    parseKind: "activation",
    timeoutMs,
  });
}

export async function updateObjectSource({ destination, bindings, objectType, objectName, objectPath = "", sourcePart = "main", source, lockHandle = "", transportRequest = "", confirmMutation = false, timeoutMs = 30000 }) {
  requireConfirmedMutation(confirmMutation);
  if (source === undefined || source === null) throw new Error("source is required");
  const pathBase = objectPath ? `${objectPath.replace(/\/source\/[^/?#]+.*$/, "")}/source/${encodeURIComponent(sourcePart || "main")}` : sourcePathFor(objectType, objectName, sourcePart, "inactive");
  const params = new URLSearchParams();
  if (lockHandle) params.set("lockHandle", lockHandle);
  if (transportRequest) params.set("corrNr", transportRequest);
  const suffix = params.toString() ? `${pathBase.includes("?") ? "&" : "?"}${params.toString()}` : "";
  return rawAdtRequest({
    destination,
    bindings,
    path: `${pathBase}${suffix}`,
    method: "PUT",
    accept: "application/xml, text/plain, */*",
    contentType: "text/plain; charset=utf-8",
    body: String(source),
    fetchCsrf: true,
    confirmMutation: true,
    timeoutMs,
  });
}

export async function rawAdtRequest({
  destination,
  bindings,
  path,
  method = "GET",
  accept = "application/xml, text/xml, application/json, text/plain, */*",
  contentType = "",
  body = "",
  fetchCsrf = false,
  confirmMutation = false,
  parseKind = "",
  timeoutMs = 30000,
}) {
  if (!path || !path.startsWith("/sap/bc/adt/")) {
    throw new Error("path must begin with /sap/bc/adt/");
  }
  const upperMethod = String(method || "GET").toUpperCase();
  const mutating = !["GET", "HEAD", "OPTIONS"].includes(upperMethod);
  if (mutating && confirmMutation !== true) {
    throw new Error("Mutating ADT requests require confirmMutation=true");
  }

  const proxy = await buildConnectivityProxy({ destination, bindings, timeoutMs });
  const headers = adtHeaders(destination, proxy);
  headers.accept = accept;
  if (contentType) headers["content-type"] = contentType;
  if (mutating || fetchCsrf) {
    Object.assign(headers, await csrfHeaders({ destination, bindings, proxy, timeoutMs }));
  }
  const response = await requestText(`${destination.url.replace(/\/$/, "")}${path}`, {
    method: upperMethod,
    headers,
    proxy,
    body,
    timeoutMs,
  });
  if (response.status >= 400) throw classifyAdtError(response.status, response.body);
  return responsePayload({ destination, response, previewLimit: 20000, parseKind });
}

async function readCompositeObject({ destination, bindings, objectName, metadataPath, sourcePath = "", version = "active", timeoutMs }) {
  const result = {
    destination: destination.name,
    sapHost: hostOnly(destination.url),
    objectName,
    version,
  };
  const errors = {};
  if (sourcePath) {
    try {
      result.source = await adtSafeTextRequest({
        destination,
        bindings,
        path: sourcePath,
        accept: "text/plain, */*",
        timeoutMs,
      });
    } catch (error) {
      errors.source = error.message;
    }
  }
  if (metadataPath) {
    try {
      result.metadata = await adtSafeTextRequest({
        destination,
        bindings,
        path: metadataPath,
        accept: "application/xml, text/xml, application/json, */*",
        parseKind: "metadata",
        timeoutMs,
      });
    } catch (error) {
      errors.metadata = error.message;
    }
  }
  if (Object.keys(errors).length > 0) result.errors = errors;
  if (!result.source && !result.metadata) throw new Error(`No ADT data could be read for ${objectName}`);
  return result;
}

async function adtSafeTextRequest({
  destination,
  bindings,
  path,
  accept = "application/xml, text/xml, application/json, text/plain, */*",
  timeoutMs,
  previewLimit = 20000,
  parseKind = "",
}) {
  const proxy = await buildConnectivityProxy({ destination, bindings, timeoutMs });
  const headers = adtHeaders(destination, proxy);
  headers.accept = accept;
  const url = `${destination.url.replace(/\/$/, "")}${path}`;
  const response = await requestText(url, { headers, proxy, timeoutMs });
  if (response.status >= 400) throw classifyAdtError(response.status, response.body);
  return responsePayload({ destination, response, previewLimit, parseKind });
}

async function adtReadPostRequest({
  destination,
  bindings,
  path,
  body,
  accept,
  contentType,
  timeoutMs,
  previewLimit = 20000,
  parseKind = "",
}) {
  const proxy = await buildConnectivityProxy({ destination, bindings, timeoutMs });
  const headers = adtHeaders(destination, proxy);
  headers.accept = accept;
  headers["content-type"] = contentType;
  const response = await requestText(`${destination.url.replace(/\/$/, "")}${path}`, {
    method: "POST",
    headers,
    proxy,
    body,
    timeoutMs,
  });
  if (response.status >= 400) throw classifyAdtError(response.status, response.body);
  return responsePayload({ destination, response, previewLimit, parseKind });
}

function responsePayload({ destination, response, previewLimit, parseKind = "" }) {
  const body = response.body.slice(0, previewLimit);
  const payload = {
    destination: destination.name,
    sapHost: hostOnly(destination.url),
    httpStatus: response.status,
    contentType: response.headers["content-type"] || "",
    body,
    truncated: response.body.length > previewLimit,
  };
  if (parseKind && looksLikeXml(response.body)) {
    payload.parsed = parseAdtXml(parseKind, response.body);
  }
  return payload;
}

async function csrfHeaders({ destination, bindings, proxy, timeoutMs }) {
  const headers = adtHeaders(destination, proxy);
  headers["x-csrf-token"] = "Fetch";
  const response = await requestText(`${destination.url.replace(/\/$/, "")}/sap/bc/adt/discovery`, {
    headers,
    proxy,
    timeoutMs,
  });
  const token = response.headers["x-csrf-token"];
  const cookies = response.headers["set-cookie"];
  const cookie = Array.isArray(cookies)
    ? cookies.map((item) => item.split(";")[0]).join("; ")
    : "";
  if (!token) throw new Error("SAP ADT did not return a CSRF token");
  return {
    "x-csrf-token": token,
    ...(cookie ? { cookie } : {}),
  };
}

function adtHeaders(destination, proxy) {
  const headers = {
    accept: "application/xml, text/xml, application/json, */*",
    "x-sap-adt-profiling": "server-time",
  };
  if (destination.sapClient) headers["sap-client"] = destination.sapClient;
  if (proxy?.locationId) headers["SAP-Connectivity-SCC-Location_ID"] = proxy.locationId;
  if (isBasicAuthentication(destination.authentication) && destination.user && destination.password) {
    headers.authorization = `Basic ${Buffer.from(`${destination.user}:${destination.password}`).toString("base64")}`;
  }
  return headers;
}

function sourcePathFor(objectType, objectName, sourcePart = "main", version = "") {
  const name = sapName(objectName);
  if (!name) throw new Error("objectName is required");
  const part = encodeURIComponent(sourcePart || "main");
  const query = versionQuery(version);
  switch (String(objectType || "").toUpperCase()) {
    case "CLAS":
    case "CLASS":
      return `/sap/bc/adt/oo/classes/${name}/source/${part}${query}`;
    case "INTF":
    case "INTERFACE":
      return `/sap/bc/adt/oo/interfaces/${name}/source/${part}${query}`;
    case "PROG":
    case "PROGRAM":
      return `/sap/bc/adt/programs/programs/${name}/source/${part}${query}`;
    case "INCL":
    case "INCLUDE":
      return `/sap/bc/adt/programs/includes/${name}/source/${part}${query}`;
    case "DDLS":
    case "VIEW":
    case "CDS":
      return `/sap/bc/adt/ddic/ddl/sources/${name}/source/${part}${query}`;
    case "DDLX":
    case "METADATA_EXTENSION":
      return `/sap/bc/adt/ddic/ddlx/sources/${name}/source/${part}${query}`;
    case "BDEF":
    case "BEHAVIOR_DEFINITION":
      return `/sap/bc/adt/bo/behaviordefinitions/${name}/source/${part}${query}`;
    case "SRVD":
    case "SERVICE_DEFINITION":
      return `/sap/bc/adt/ddic/srvd/sources/${name}/source/${part}${query}`;
    case "FUGR":
    case "FUNCTION_GROUP":
      return `/sap/bc/adt/functions/groups/${name}/source/${part}${query}`;
    default:
      throw new Error(`Unsupported source objectType: ${objectType}`);
  }
}

function metadataPathFor(objectType, objectName) {
  const name = sapName(objectName);
  if (!name) throw new Error("objectName is required");
  switch (String(objectType || "").toUpperCase()) {
    case "CLAS":
    case "CLASS":
      return `/sap/bc/adt/oo/classes/${name}`;
    case "INTF":
    case "INTERFACE":
      return `/sap/bc/adt/oo/interfaces/${name}`;
    case "PROG":
    case "PROGRAM":
      return `/sap/bc/adt/programs/programs/${name}`;
    case "INCL":
    case "INCLUDE":
      return `/sap/bc/adt/programs/includes/${name}`;
    case "DDLS":
    case "VIEW":
    case "CDS":
      return `/sap/bc/adt/ddic/ddl/sources/${name}`;
    case "TABL":
    case "TABLE":
      return `/sap/bc/adt/ddic/tables/${name}`;
    case "DTEL":
    case "DATA_ELEMENT":
      return `/sap/bc/adt/ddic/dataelements/${name}`;
    case "DOMA":
    case "DOMAIN":
      return `/sap/bc/adt/ddic/domains/${name}`;
    case "DEVC":
    case "PACKAGE":
      return `/sap/bc/adt/packages/${name}`;
    case "SRVD":
    case "SERVICE_DEFINITION":
      return `/sap/bc/adt/ddic/srvd/sources/${name}`;
    case "SRVB":
    case "SERVICE_BINDING":
      return `/sap/bc/adt/businessservices/bindings/${name}`;
    case "STRU":
    case "STRUCTURE":
      return `/sap/bc/adt/ddic/structures/${name}`;
    case "TTYP":
    case "TABLE_TYPE":
      return `/sap/bc/adt/ddic/tabletypes/${name}`;
    case "TRAN":
    case "TRANSACTION":
      return `/sap/bc/adt/vit/wb/object_type/transactions/object_name/${name}`;
    case "ENHO":
    case "ENHANCEMENT":
      return `/sap/bc/adt/enhancements/${name}`;
    case "ENHS":
    case "ENHANCEMENT_SPOT":
      return `/sap/bc/adt/enhancementspots/${name}`;
    case "ENHC":
    case "ENHANCEMENT_IMPLEMENTATION":
      return `/sap/bc/adt/enhancementimplementations/${name}`;
    case "DDLX":
    case "METADATA_EXTENSION":
      return `/sap/bc/adt/ddic/ddlx/sources/${name}`;
    case "BDEF":
    case "BEHAVIOR_DEFINITION":
      return `/sap/bc/adt/bo/behaviordefinitions/${name}`;
    default:
      throw new Error(`Unsupported metadata objectType: ${objectType}`);
  }
}

function objectUriForWhereUsed(objectType, objectName) {
  const type = String(objectType || "").toLowerCase();
  const name = sapName(objectName);
  switch (type) {
    case "class":
    case "clas":
    case "clas/oc":
      return `/sap/bc/adt/oo/classes/${name}`;
    case "program":
    case "prog":
    case "prog/p":
      return `/sap/bc/adt/programs/programs/${name}`;
    case "include":
    case "prog/i":
      return `/sap/bc/adt/programs/includes/${name}`;
    case "function":
    case "functiongroup":
    case "fugr":
    case "fugr/f":
      return `/sap/bc/adt/functions/groups/${name}`;
    case "interface":
    case "intf":
    case "intf/if":
    case "intf/oi":
      return `/sap/bc/adt/oo/interfaces/${name}`;
    case "package":
    case "devc":
    case "devc/k":
      return `/sap/bc/adt/packages/${name}`;
    case "table":
    case "tabl":
    case "tabl/dt":
      return `/sap/bc/adt/ddic/tables/${name}`;
    case "structure":
    case "stru":
    case "stru/dt":
    case "tabl/ds":
      return `/sap/bc/adt/ddic/structures/${name}`;
    case "domain":
    case "doma":
    case "doma/dd":
      return `/sap/bc/adt/ddic/domains/${name}`;
    case "dataelement":
    case "data_element":
    case "dtel":
    case "dtel/de":
      return `/sap/bc/adt/ddic/dataelements/${name}`;
    case "view":
    case "ddls":
    case "ddls/df":
      return `/sap/bc/adt/ddic/ddl/sources/${name}`;
    case "service_definition":
    case "srvd":
    case "srvd/srv":
      return `/sap/bc/adt/ddic/srvd/sources/${name}`;
    case "table_type":
    case "ttyp":
    case "ttyp/tt":
      return `/sap/bc/adt/ddic/tabletypes/${name}`;
    default:
      throw new Error(`Unsupported object type for where-used: ${objectType}`);
  }
}

function requireConfirmedMutation(confirmMutation) {
  if (confirmMutation !== true) {
    throw new Error("Write lifecycle tools require confirmMutation=true");
  }
}

function buildCheckXml(objects) {
  const refs = objects.map((item) => `  <chkrun:checkObject adtcore:uri="${escapeXml(item.uri)}" chkrun:version="${escapeXml(item.version || "inactive")}"/>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<chkrun:checkObjectList xmlns:chkrun="http://www.sap.com/adt/checkrun" xmlns:adtcore="http://www.sap.com/adt/core">\n${refs}\n</chkrun:checkObjectList>`;
}

function buildInlineCheckXml(objectUri, artifactUri, source) {
  const base64Source = Buffer.from(String(source), "utf-8").toString("base64");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<chkrun:checkObjectList xmlns:chkrun="http://www.sap.com/adt/checkrun" xmlns:adtcore="http://www.sap.com/adt/core">\n  <chkrun:checkObject adtcore:uri="${escapeXml(objectUri)}" chkrun:version="active">\n    <chkrun:artifacts>\n      <chkrun:artifact chkrun:contentType="text/plain; charset=utf-8" chkrun:uri="${escapeXml(artifactUri)}">\n        <chkrun:content>${base64Source}</chkrun:content>\n      </chkrun:artifact>\n    </chkrun:artifacts>\n  </chkrun:checkObject>\n</chkrun:checkObjectList>`;
}

function buildObjectReferencesXml(objects) {
  const refs = objects.map((item) => {
    if (!item.name || !item.uri) throw new Error("Each activation object requires name/type or explicit uri");
    const type = item.type ? ` adtcore:type="${escapeXml(item.type)}"` : "";
    return `  <adtcore:objectReference adtcore:uri="${escapeXml(item.uri)}"${type} adtcore:name="${escapeXml(item.name)}"/>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?><adtcore:objectReferences xmlns:adtcore="http://www.sap.com/adt/core">\n${refs}\n</adtcore:objectReferences>`;
}

function looksLikeXml(value) {
  return /^\s*<[\s\S]*>\s*$/.test(String(value || ""));
}

function parseAdtXml(kind, xml) {
  const text = String(xml || "");
  switch (kind) {
    case "searchResults":
      return { objects: collectTags(text, ["adtcore:objectReference", "objectReference"]).map((tag) => normalizeAttrs(parseAttrs(tag))) };
    case "metadata":
      return { root: normalizeAttrs(parseAttrs(firstTag(text))), links: collectTags(text, ["atom:link", "link"]).map((tag) => normalizeAttrs(parseAttrs(tag))) };
    case "objectStructure":
      return { nodes: collectTags(text, ["projectexplorer:node", "node"]).map((tag) => normalizeAttrs(parseAttrs(tag))) };
    case "inactiveObjects":
      return { objects: collectTags(text, ["adtcore:objectReference", "ioc:object", "ioc:inactiveObject", "objectReference"]).map((tag) => normalizeAttrs(parseAttrs(tag))) };
    case "packageContents":
      return parsePackageContents(text);
    case "whereUsed":
      return parseWhereUsed(text);
    case "dataPreview":
      return parseDataPreview(text);
    case "transports":
      return parseTransports(text);
    case "checkRun":
      return parseCheckRun(text);
    case "activation":
      return parseActivation(text);
    case "lock":
      return { lockHandle: textValue(text, "LOCK_HANDLE") || textValue(text, "LOCKHANDLE"), raw: normalizeAttrs(parseAttrs(firstTag(text))) };
    default:
      return { root: normalizeAttrs(parseAttrs(firstTag(text))) };
  }
}

function parsePackageContents(xml) {
  const objects = [];
  for (const block of collectBlocks(xml, "SEU_ADT_REPOSITORY_OBJ_NODE")) {
    objects.push({
      name: textValue(block, "OBJECT_NAME"),
      type: textValue(block, "OBJECT_TYPE"),
      description: textValue(block, "DESCRIPTION"),
      nodeId: textValue(block, "NODE_ID"),
      parentId: textValue(block, "PARENT_ID"),
    });
  }
  return { count: objects.filter((item) => item.name).length, objects: objects.filter((item) => item.name || item.type || item.description) };
}

function parseWhereUsed(xml) {
  const references = collectTags(xml, ["usagereferences:usageReference", "usageReference", "adtcore:objectReference", "objectReference"])
    .map((tag) => normalizeAttrs(parseAttrs(tag)))
    .filter((item) => Object.keys(item).length > 0);
  return {
    count: references.length,
    references,
  };
}

function parseDataPreview(xml) {
  const values = [...xml.matchAll(/<data(?:\s[^>]*)?>([\s\S]*?)<\/data>/gi)].map((match) => decodeXml(match[1]).trim()).filter(Boolean);
  return { rowCount: values.length, values };
}

function parseTransports(xml) {
  const requests = collectTags(xml, ["tm:request", "request"]).map((tag) => normalizeAttrs(parseAttrs(tag)));
  return {
    count: requests.length,
    transports: requests.map((item) => ({
      number: item.name || item.number || item.id || "",
      description: item.description || item.desc || "",
      owner: item.owner || "",
      status: item.status || "",
      target: item.target || "",
      type: item.type || "",
    })).filter((item) => item.number || item.description),
  };
}

function parseCheckRun(xml) {
  const messages = collectTags(xml, ["chkrun:message", "msg", "message"]).map((tag) => normalizeAttrs(parseAttrs(tag)));
  const normalized = messages.map((item) => ({
    type: (item.type || item.severity || "").toUpperCase(),
    text: item.shortText || item.message || item.text || "",
    line: item.line || "",
    column: item.column || "",
    uri: item.uri || item.href || "",
  }));
  return {
    success: !normalized.some((item) => ["E", "A", "X", "ERROR"].includes(item.type)),
    errors: normalized.filter((item) => ["E", "A", "X", "ERROR"].includes(item.type)),
    warnings: normalized.filter((item) => ["W", "WARNING"].includes(item.type)),
    info: normalized.filter((item) => !["E", "A", "X", "ERROR", "W", "WARNING"].includes(item.type)),
  };
}

function parseActivation(xml) {
  const props = normalizeAttrs(parseAttrs(collectTags(xml, ["chkl:properties", "properties"])[0] || ""));
  const messages = parseCheckRun(xml);
  return {
    activated: props.activationExecuted === "true" || props.activated === "true",
    checked: props.checkExecuted === "true" || props.checked === "true",
    generated: props.generationExecuted === "true" || props.generated === "true",
    ...messages,
  };
}

function collectTags(xml, names) {
  const tags = [];
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?\\/?>`, "gi");
    for (const match of xml.matchAll(regex)) tags.push(match[0]);
  }
  return tags;
}

function collectBlocks(xml, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...xml.matchAll(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "gi"))].map((match) => match[1]);
}

function firstTag(xml) {
  return String(xml || "").match(/<[^!?][^>]*>/)?.[0] || "";
}

function parseAttrs(tag) {
  const attrs = {};
  for (const match of String(tag || "").matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) {
    attrs[match[1]] = decodeXml(match[2]);
  }
  return attrs;
}

function normalizeAttrs(attrs) {
  const out = {};
  for (const [key, value] of Object.entries(attrs || {})) {
    const normalized = key.replace(/^@_/, "").replace(/^[\w.-]+:/, "");
    out[normalized] = value;
  }
  return out;
}

function textValue(xml, tag) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(xml || "").match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i"));
  return match ? decodeXml(match[1]).trim() : "";
}

function decodeXml(value) {
  return String(value || "")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function sapName(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  return encodeURIComponent(raw).toLowerCase();
}

function versionQuery(version) {
  return version ? `?version=${encodeURIComponent(version)}` : "";
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isBasicAuthentication(authentication) {
  return ["basic", "basicauthentication"].includes(String(authentication || "").toLowerCase());
}

function classifyAdtError(status, body) {
  const message = status === 401 || status === 403
    ? "SAP ADT authentication or authorization failed"
    : `SAP ADT request failed with HTTP ${status}`;
  const error = new Error(message);
  error.status = status;
  error.bodyPreview = String(body || "").slice(0, 500);
  return error;
}
