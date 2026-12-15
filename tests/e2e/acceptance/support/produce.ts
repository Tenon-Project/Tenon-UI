// 测试点产出登记：用例内调用 produce() 把运行期创建的资源共享回
// Python 侧（如 dataset_version_id），供依赖点的 requires 判定与
// 参数流依赖消费。pointResult fixture 在用例**通过**时统一落盘
// （失败用例的产出不生效——依赖点将被传递跳过）。
// 声明契约：key 必须是套件 YAML 中该点声明的 produces 之一，
// 未声明的 key 会在 Python 侧按漂移报错（fail-fast）。

type ProducedValue = string | number

export function produce(key: string, value: ProducedValue): void {
  if (typeof key !== 'string' || key.length === 0) {
    throw new Error('produce key 不能为空')
  }
  if (type(value) !== 'string' && type(value) !== 'number') {
    throw new Error(`produce ${key} 值须为 string/number，得到 ${type(value)}`)
  }
  if (type(value) === 'number' && !Number.isFinite(value as number)) {
    throw new Error(`produce ${key} 数值非法：${value}`)
  }
  globalThis.__acceptanceProduced = globalThis.__acceptanceProduced ?? {}
  globalThis.__acceptanceProduced[key] = value
}

function type(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}
