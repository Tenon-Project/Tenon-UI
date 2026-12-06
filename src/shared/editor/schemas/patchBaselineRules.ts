/**
 * 补丁基线规则列表的 JSON Schema 定义。
 *
 * 与 `apps/node_manager/serializers.py` 的 `PatchBaselineRuleSerializer`
 * 对齐：name 必填（1-256 字符），version 与 source 可选（最长 256）。
 * 服务端列表长度上限为 2000 项。
 */

/** 单条补丁基线规则的 JSON Schema 定义。 */
const patchBaselineRuleItemSchema = {
  type: 'object',
  required: ['name'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', description: '软件包名', minLength: 1, maxLength: 256 },
    version: { type: 'string', description: '版本要求', maxLength: 256 },
    source: { type: 'string', description: '来源标识', maxLength: 256 },
  },
} as const

/** 补丁基线规则列表的 JSON Schema 定义。 */
export const patchBaselineRulesSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: '补丁基线软件包规则',
  type: 'array',
  maxItems: 2000,
  items: patchBaselineRuleItemSchema,
} as const
