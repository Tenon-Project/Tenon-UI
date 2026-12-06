/**
 * 业务 JSON Schema 注册表。
 *
 * 编辑器组件按 `schemaId` 取对应 Schema 并声明给 Monaco 语言服务。
 * 这里用显式冻结的映射表，不做任何运行时反射查找。
 */
import { playbookParamsSchema, playbookParamsOverrideSchema } from './playbookParams'
import { federationStrategySchema } from './federationStrategy'
import { groupRuleSchema } from './groupRule'
import { driftProbeConfigSchema } from './driftProbeConfig'
import { maintenanceSelectorSchema } from './maintenanceSelector'
import { patchBaselineRulesSchema } from './patchBaselineRules'
import { vulnerabilityConfigSchema } from './vulnerabilityConfig'
import { dockerDaemonSchema } from './dockerDaemon'
import { dockerComposeSchema } from './dockerCompose'
import type { EditorSchemaId } from '../types'

/** Schema 注册项，包含 URI 与 Schema 本体。 */
export interface EditorSchemaDefinition {
  /** 用于 Monaco fileMatch 的稳定 URI。 */
  uri: string
  /** JSON Schema 本体。 */
  schema: Record<string, unknown>
  /** 该 Schema 适用的语言。 */
  language: 'json' | 'yaml'
}

/** Schema URI 前缀，全部使用固定虚拟路径避免与真实请求混淆。 */
const SCHEMA_URI_PREFIX = 'inmemory://tenon/schema/'

/**
 * 全部业务 Schema 的冻结注册表。
 *
 * 插件 Devtools 的载荷探测复用通用对象 Schema，不引入具体插件知识。
 */
export const EDITOR_SCHEMAS: Readonly<Record<EditorSchemaId, EditorSchemaDefinition>> = Object.freeze({
  'playbook-params': {
    uri: `${SCHEMA_URI_PREFIX}playbook-params.json`,
    schema: playbookParamsSchema as unknown as Record<string, unknown>,
    language: 'json',
  },
  'playbook-params-override': {
    uri: `${SCHEMA_URI_PREFIX}playbook-params-override.json`,
    schema: playbookParamsOverrideSchema as unknown as Record<string, unknown>,
    language: 'json',
  },
  'federation-strategy': {
    uri: `${SCHEMA_URI_PREFIX}federation-strategy.json`,
    schema: federationStrategySchema as unknown as Record<string, unknown>,
    language: 'json',
  },
  'group-rule': {
    uri: `${SCHEMA_URI_PREFIX}group-rule.json`,
    schema: groupRuleSchema as unknown as Record<string, unknown>,
    language: 'json',
  },
  'drift-probe-config': {
    uri: `${SCHEMA_URI_PREFIX}drift-probe-config.json`,
    schema: driftProbeConfigSchema as unknown as Record<string, unknown>,
    language: 'json',
  },
  'maintenance-selector': {
    uri: `${SCHEMA_URI_PREFIX}maintenance-selector.json`,
    schema: maintenanceSelectorSchema as unknown as Record<string, unknown>,
    language: 'json',
  },
  'patch-baseline-rules': {
    uri: `${SCHEMA_URI_PREFIX}patch-baseline-rules.json`,
    schema: patchBaselineRulesSchema as unknown as Record<string, unknown>,
    language: 'json',
  },
  'vulnerability-config': {
    uri: `${SCHEMA_URI_PREFIX}vulnerability-config.json`,
    schema: vulnerabilityConfigSchema as unknown as Record<string, unknown>,
    language: 'json',
  },
  'plugin-devtools-payload': {
    uri: `${SCHEMA_URI_PREFIX}plugin-devtools-payload.json`,
    schema: { type: 'object', title: '调用载荷' } as Record<string, unknown>,
    language: 'json',
  },
  'docker-daemon': {
    uri: `${SCHEMA_URI_PREFIX}docker-daemon.json`,
    schema: dockerDaemonSchema as unknown as Record<string, unknown>,
    language: 'json',
  },
  'docker-compose': {
    uri: `${SCHEMA_URI_PREFIX}docker-compose.json`,
    schema: dockerComposeSchema as unknown as Record<string, unknown>,
    language: 'yaml',
  },
})

/**
 * 按标识取 Schema 定义。
 *
 * @param schemaId Schema 注册键，为空时返回 null。
 * @returns Schema 定义或 null。
 */
export function getEditorSchema(schemaId?: string | null): EditorSchemaDefinition | null {
  if (!schemaId) return null
  const entry = EDITOR_SCHEMAS[schemaId as EditorSchemaId]
  return entry ?? null
}
