import { BUSINESS_OBJECT_MAPPINGS } from "./table-catalog.js";
import { validateFilters } from "./validators.js";

export function mapBusinessQuery({ businessObject, criteria = {}, includeItems = false }) {
  const key = String(businessObject || "").trim().toLowerCase();
  const mapping = BUSINESS_OBJECT_MAPPINGS[key];
  if (!mapping) {
    throw new Error(`Unsupported businessObject: ${businessObject}`);
  }
  const filters = [];
  for (const [criterion, value] of Object.entries(criteria || {})) {
    if (value === undefined || value === null || value === "") continue;
    const fieldMapping = mapping.criteriaMap[criterion];
    if (!fieldMapping) {
      throw new Error(`Unsupported criterion for ${key}: ${criterion}`);
    }
    if (typeof fieldMapping === "string") {
      filters.push({ field: fieldMapping, operator: "eq", value });
    } else {
      filters.push({ field: fieldMapping.field, operator: fieldMapping.operator || "eq", value });
    }
  }
  return {
    businessObject: key,
    tableName: includeItems && mapping.itemTable ? mapping.itemTable : mapping.primaryTable,
    includeItems: Boolean(includeItems && mapping.itemTable),
    filters: validateFilters(filters),
  };
}
