/**
 * Docker Compose 文件的 JSON Schema 定义。
 *
 * 覆盖 compose spec 常用顶层与服务级键，用于 monaco-yaml 的字段补全与
 * 明显结构错误提示。语义合法性仍由 Compose 本身在节点侧判定。
 */
export const dockerComposeSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'Docker Compose',
  type: 'object',
  properties: {
    version: {
      type: 'string',
      description: 'Compose 文件版本（Compose V2 已可省略）',
    },
    name: { type: 'string', description: '项目名' },
    services: {
      type: 'object',
      description: '服务定义',
      minProperties: 1,
      additionalProperties: {
        type: 'object',
        properties: {
          image: { type: 'string', description: '镜像名' },
          build: {
            description: '构建配置，可以是上下文路径或详细配置对象',
            oneOf: [
              { type: 'string' },
              {
                type: 'object',
                properties: {
                  context: { type: 'string', description: '构建上下文' },
                  dockerfile: { type: 'string', description: 'Dockerfile 文件名' },
                  args: { description: '构建参数' },
                  target: { type: 'string', description: '多阶段构建目标' },
                },
              },
            ],
          },
          command: { description: '覆盖容器启动命令' },
          entrypoint: { description: '覆盖容器入口点' },
          ports: {
            type: 'array',
            description: '端口映射',
            items: { type: ['string', 'number'] },
          },
          expose: { type: 'array', items: { type: ['string', 'number'] }, description: '仅暴露端口' },
          environment: {
            description: '环境变量，映射或 KEY=VALUE 列表',
            oneOf: [
              { type: 'object', additionalProperties: { type: ['string', 'number', 'boolean', 'null'] } },
              { type: 'array', items: { type: 'string' } },
            ],
          },
          env_file: { description: '环境变量文件', oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
          volumes: {
            type: 'array',
            description: '卷挂载',
            items: {
              oneOf: [
                { type: 'string' },
                {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['bind', 'volume', 'tmpfs', 'npipe'] },
                    source: { type: 'string' },
                    target: { type: 'string' },
                    read_only: { type: 'boolean' },
                  },
                },
              ],
            },
          },
          depends_on: {
            description: '依赖服务',
            oneOf: [
              { type: 'array', items: { type: 'string' } },
              { type: 'object', additionalProperties: { type: 'object' } },
            ],
          },
          networks: { description: '接入的网络' },
          restart: {
            type: 'string',
            description: '重启策略',
            enum: ['no', 'always', 'on-failure', 'unless-stopped'],
          },
          healthcheck: {
            type: 'object',
            description: '健康检查',
            properties: {
              test: { description: '检查命令' },
              interval: { type: 'string' },
              timeout: { type: 'string' },
              retries: { type: 'integer', minimum: 1 },
              start_period: { type: 'string' },
            },
          },
          deploy: { type: 'object', description: '部署与副本配置' },
          labels: { description: '标签' },
          logging: {
            type: 'object',
            properties: {
              driver: { type: 'string' },
              options: { type: 'object', additionalProperties: { type: 'string' } },
            },
          },
          'working_dir': { type: 'string', description: '工作目录' },
          user: { type: 'string', description: '运行用户' },
          privileged: { type: 'boolean', description: '特权模式' },
          stdin_open: { type: 'boolean' },
          tty: { type: 'boolean' },
        },
      },
    },
    networks: { type: 'object', description: '网络定义', additionalProperties: { type: 'object' } },
    volumes: { type: 'object', description: '卷定义', additionalProperties: { type: 'object' } },
    configs: { type: 'object', description: '配置定义', additionalProperties: { type: 'object' } },
    secrets: { type: 'object', description: '密钥定义', additionalProperties: { type: 'object' } },
  },
} as const
