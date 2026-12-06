/**
 * Playbook 命令模板的参数 Schema 定义。
 *
 * 与 `apps/group/playbook/serializers.py` 的 `ParamSchemaItemSerializer`
 * 保持字段与取值一致：参数类型枚举、choice 类型必须提供 choices。
 */

/** 参数类型枚举，对应后端 ChoiceField 的 choices。 */
export const PLAYBOOK_PARAM_TYPES = ['string', 'int', 'path', 'bool', 'choice'] as const

/** Playbook 参数 Schema（JSON 数组）的 JSON Schema 定义。 */
export const playbookParamsSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: '命令模板参数定义',
  type: 'array',
  items: {
    type: 'object',
    required: ['name'],
    additionalProperties: false,
    properties: {
      name: {
        type: 'string',
        description: '参数名称，模板正文中以 ${name} 引用',
        minLength: 1,
      },
      type: {
        type: 'string',
        description: '参数类型',
        enum: PLAYBOOK_PARAM_TYPES,
        default: 'string',
      },
      required: {
        type: 'boolean',
        description: '是否必填',
        default: false,
      },
      description: {
        type: 'string',
        description: '参数描述',
        default: '',
      },
      default: {
        description: '默认值，类型应与 type 一致',
      },
      choices: {
        type: 'array',
        description: 'type 为 choice 时的允许值',
        items: { type: 'string' },
        minItems: 1,
      },
    },
    allOf: [
      {
        if: { properties: { type: { const: 'choice' } }, required: ['type'] },
        then: { required: ['choices'] },
      },
    ],
  },
} as const

/** Playbook 步骤参数覆盖（JSON 对象）的 JSON Schema 定义。 */
export const playbookParamsOverrideSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: '步骤参数覆盖',
  type: 'object',
  description: '参数名到覆盖值的映射，键须与模板参数定义一致',
  additionalProperties: {
    type: ['string', 'number', 'boolean'],
  },
} as const
