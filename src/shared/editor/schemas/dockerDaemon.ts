/**
 * Docker daemon.json 的 JSON Schema 定义。
 *
 * 只收录 Docker Engine 常用顶层键的说明与类型，用于补全与明显的类型错误提示；
 * 语义合法性最终由节点侧 `docker:config:validate` 判定。
 */
export const dockerDaemonSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Docker daemon 配置',
  type: 'object',
  properties: {
    debug: { type: 'boolean', description: '开启调试输出' },
    'log-driver': {
      type: 'string',
      description: '默认日志驱动',
      enum: ['json-file', 'local', 'syslog', 'journald', 'gelf', 'fluentd', 'awslogs', 'splunk', 'none'],
    },
    'log-opts': {
      type: 'object',
      description: '日志驱动参数，例如 max-size / max-file',
      additionalProperties: { type: 'string' },
    },
    'data-root': { type: 'string', description: 'Docker 数据目录' },
    'exec-root': { type: 'string', description: '运行时状态目录' },
    'storage-driver': {
      type: 'string',
      description: '存储驱动',
      enum: ['overlay2', 'fuse-overlayfs', 'btrfs', 'zfs', 'vfs', 'devicemapper'],
    },
    'insecure-registries': {
      type: 'array',
      description: '允许明文 HTTP 的仓库地址',
      items: { type: 'string' },
    },
    'registry-mirrors': {
      type: 'array',
      description: '镜像加速地址',
      items: { type: 'string', format: 'uri' },
    },
    'max-concurrent-downloads': { type: 'integer', minimum: 1, description: '最大并发拉取数' },
    'max-concurrent-uploads': { type: 'integer', minimum: 1, description: '最大并发推送数' },
    'live-restore': { type: 'boolean', description: '守护进程重启时保持容器运行' },
    iptables: { type: 'boolean', description: '是否由 Docker 管理 iptables' },
    ipv6: { type: 'boolean', description: '启用 IPv6' },
    'default-address-pools': {
      type: 'array',
      description: '容器网络地址池',
      items: {
        type: 'object',
        required: ['base', 'size'],
        properties: {
          base: { type: 'string' },
          size: { type: 'integer', minimum: 1 },
        },
      },
    },
    'default-runtime': { type: 'string', description: '默认 OCI 运行时' },
    runtimes: {
      type: 'object',
      description: '可用运行时定义',
      additionalProperties: { type: 'object' },
    },
    features: { type: 'object', description: '实验特性开关' },
    builder: { type: 'object', description: '构建器配置' },
  },
} as const
