/**
 * 漂移探针配置的 JSON Schema 定义。
 *
 * 探针类型与配置键来自 `apps/group/drift/models.py`：
 *   - `ProbeType` 枚举决定 config 的必备键
 *   - `CustomCommandSchema` 对 custom_command 配置做键白名单校验
 */

/** 探针类型枚举，与后端 ProbeType 一致。 */
export const DRIFT_PROBE_TYPES = [
  'service_status',
  'file_hash',
  'package_version',
  'kernel_param',
  'custom_command',
] as const

/** 严重程度枚举。 */
export const DRIFT_SEVERITIES = ['info', 'warning', 'critical'] as const

/** 比较器枚举。 */
export const DRIFT_COMPARATORS = ['strict', 'normalize', 'version'] as const

/** custom_command 允许的参数键，与后端 CustomCommandSchema.ALLOWED_ARG_KEYS 一致。 */
export const DRIFT_COMMAND_ARG_KEYS = [
  'port',
  'host',
  'path',
  'param',
  'value',
  'timeout',
  'count',
  'interval',
] as const

/** 漂移探针配置的 JSON Schema 定义。 */
export const driftProbeConfigSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: '配置核查探针',
  type: 'object',
  description: '必备键取决于探针类型；自定义命令只允许白名单参数键',
  properties: {
    path: { type: 'string', description: 'file_hash / kernel_param 探针的文件或参数路径' },
    service: { type: 'string', description: 'service_status 探针的服务名' },
    package: { type: 'string', description: 'package_version 探针的包名' },
    expected: { description: '期望值' },
    command_id: {
      type: 'string',
      description: 'custom_command 探针的命令标识，须匹配 ^[A-Za-z_][A-Za-z0-9_]*$',
      pattern: '^[A-Za-z_][A-Za-z0-9_]*$',
    },
    args: {
      type: 'object',
      description: 'custom_command 探针参数，键必须在白名单内',
      propertyNames: { enum: DRIFT_COMMAND_ARG_KEYS },
    },
  },
} as const
