/**
 * 联邦执行策略的 JSON Schema 定义。
 *
 * 与 `apps/group/commandExecution/services/execute_service.py` 的
 * `_STRATEGY_SCHEMA` / `_CIRCUIT_BREAKER_SCHEMA` 数值区间保持一致：
 * 后端会静默丢弃类型不符的键并把越界值 clamp 到边界。
 */
import type { EditorSchemaId } from '../types'

/** 联邦执行策略的 JSON Schema 定义。 */
export const federationStrategySchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: '多集群协同执行策略',
  type: 'object',
  additionalProperties: false,
  properties: {
    batch_size: {
      type: 'integer',
      description: '每批下发的节点数，后端范围 1-500',
      minimum: 1,
      maximum: 500,
    },
    canary_count: {
      type: 'integer',
      description: '金丝雀阶段节点数，后端范围 0-50',
      minimum: 0,
      maximum: 50,
    },
    timeout_per_node: {
      type: 'number',
      description: '单节点超时秒数，后端范围 1.0-300.0',
      minimum: 1,
      maximum: 300,
    },
    max_retries: {
      type: 'integer',
      description: '失败重试次数，后端范围 0-5',
      minimum: 0,
      maximum: 5,
    },
    stop_on_failure: {
      type: 'boolean',
      description: '失败时是否停止后续批次',
    },
    circuit_breaker: {
      type: 'object',
      description: '熔断器配置，只识别以下三个字段',
      additionalProperties: false,
      properties: {
        max_failures: {
          type: 'integer',
          description: '触发熔断的失败节点数，后端范围 1-1000',
          minimum: 1,
          maximum: 1000,
        },
        failure_rate: {
          type: 'number',
          description: '触发熔断的失败率，后端范围 0.01-1.0',
          minimum: 0.01,
          maximum: 1,
        },
        min_sample: {
          type: 'integer',
          description: '计算失败率所需的最小样本数，后端范围 1-100',
          minimum: 1,
          maximum: 100,
        },
      },
    },
  },
} as const

/** 该 Schema 的注册键。 */
export const federationStrategySchemaId: EditorSchemaId = 'federation-strategy'
