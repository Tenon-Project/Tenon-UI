/**
 * 节点维护保护规则选择器的 JSON Schema 定义。
 *
 * 与 `apps/node_manager/serializers.py` 的
 * `MaintenanceProtectionRuleSerializer.validate_selector` 保持一致：
 *   - 只允许 `labels` 与 `resource_ids` 两个键，且不能同时为空
 *   - labels 为字符串到字符串的映射，最多 32 项
 *   - resource_ids 为去重的非空字符串数组，最多 500 项
 */

/** 维护保护选择器的 JSON Schema 定义。 */
export const maintenanceSelectorSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: '维护保护选择器',
  type: 'object',
  description: '只允许 labels 或 resource_ids，至少提供其一',
  additionalProperties: false,
  minProperties: 1,
  properties: {
    labels: {
      type: 'object',
      description: 'Docker 资源标签选择器，字符串到字符串',
      maxProperties: 32,
      minProperties: 1,
      additionalProperties: { type: 'string', maxLength: 256 },
    },
    resource_ids: {
      type: 'array',
      description: '资源标识列表，最多 500 项且不可重复',
      minItems: 1,
      maxItems: 500,
      uniqueItems: true,
      items: { type: 'string', minLength: 1, maxLength: 256 },
    },
  },
} as const
