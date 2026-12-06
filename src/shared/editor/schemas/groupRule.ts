/**
 * 节点组动态规则表达式的 JSON Schema 定义。
 *
 * 与 `apps/group/manager/services/rule_evaluator.py` 的
 * `validate_expression` / `ALLOWED_OPS` 保持一致：
 *   - 顶层只允许 `all` / `any` / `not` 或叶子条件（key+op+value）
 *   - 操作符白名单固定
 *   - `in` / `not_in` 的 value 必须是列表
 */

/** 规则允许的操作符，与后端 ALLOWED_OPS 一致。 */
export const GROUP_RULE_OPERATORS = ['=', '!=', 'in', 'not_in', 'contains', 'starts_with', 'ends_with'] as const

/** 节点属性访问器白名单，与后端 ALLOWED_NODE_ACCESSORS 一致。 */
export const GROUP_RULE_ATTRIBUTE_KEYS = ['system', 'system_release', 'architecture', 'hostname'] as const

/** 最大递归深度，与后端 MAX_DEPTH 一致。 */
export const GROUP_RULE_MAX_DEPTH = 10

/** 叶子条件的 JSON Schema 定义。 */
const leafConditionSchema = {
  type: 'object',
  required: ['key', 'op', 'value'],
  additionalProperties: false,
  properties: {
    key: {
      type: 'string',
      description: '节点属性名或标签名；属性键限定 system / system_release / architecture / hostname，其余按标签名匹配',
      minLength: 1,
    },
    op: {
      type: 'string',
      description: '比较操作符',
      enum: GROUP_RULE_OPERATORS,
    },
    value: {
      description: '比较值；操作符为 in / not_in 时必须为数组',
    },
  },
  allOf: [
    {
      if: { properties: { op: { enum: ['in', 'not_in'] } }, required: ['op'] },
      then: { properties: { value: { type: 'array' } } },
    },
  ],
} as const

/** 节点组动态规则的 JSON Schema 定义（递归结构）。 */
export const groupRuleSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: '节点组动态规则',
  type: 'object',
  additionalProperties: false,
  properties: {
    all: {
      type: 'array',
      description: '全部条件均满足',
      minItems: 1,
      items: {
        anyOf: [
          { $ref: '#/definitions/logicExpression' },
          leafConditionSchema,
        ],
      },
    },
    any: {
      type: 'array',
      description: '任一条件满足',
      minItems: 1,
      items: {
        anyOf: [
          { $ref: '#/definitions/logicExpression' },
          leafConditionSchema,
        ],
      },
    },
    not: {
      description: '对内部表达式取反',
      $ref: '#/definitions/logicExpression',
    },
    key: { type: 'string', description: '叶子条件：节点属性名或标签名' },
    op: { type: 'string', description: '叶子条件：比较操作符', enum: GROUP_RULE_OPERATORS },
    value: { description: '叶子条件：比较值' },
  },
  definitions: {
    logicExpression: {
      type: 'object',
      additionalProperties: false,
      properties: {
        all: { type: 'array', minItems: 1, items: { $ref: '#/definitions/anyExpression' } },
        any: { type: 'array', minItems: 1, items: { $ref: '#/definitions/anyExpression' } },
        not: { $ref: '#/definitions/anyExpression' },
      },
    },
    anyExpression: {
      anyOf: [
        { $ref: '#/definitions/logicExpression' },
        leafConditionSchema,
      ],
    },
  },
} as const
