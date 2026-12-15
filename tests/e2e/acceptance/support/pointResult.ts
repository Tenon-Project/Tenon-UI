// 测试点结果回传：用例结束（无论成败）按行追加到
// ACCEPTANCE_POINT_RESULT_FILE（JSONL），供 Python 侧 runner 读取
// 运行期产出（produced）。产出仅在**用例通过**时落值——失败用例的
// 资源不得被后续依赖点消费（传递跳过的语义基础）。
// 叠加在 pageTiming 的 test 之上（fixture 链：pointResult → pageTiming
// → base）；两个 env 均未设置时（独立直跑 spec）为 no-op。
import { test as base } from './pageTiming'
import { appendFileSync } from 'node:fs'

export type PointResultEntry = {
  point_id: string
  title: string
  status: string
  produced: Record<string, string | number>
  at: string
}

const resultFile: string | undefined = process.env.ACCEPTANCE_POINT_RESULT_FILE
const pointId: string | undefined = process.env.ACCEPTANCE_POINT_ID

/** 用例内登记产出（实现见 produce.ts 的 produce()）。 */
declare global {
  // eslint-disable-next-line no-var
  var __acceptanceProduced: Record<string, string | number> | undefined
}

export const test = base.extend<{ _pointResult: void }>({
  _pointResult: [async ({}, use, testInfo) => {
    // 每用例重置缓冲：逐点执行下 worker 只跑一条用例，重置仍保留
    // （同一 spec 文件被多配置复用时防止跨用例串值）
    globalThis.__acceptanceProduced = {}
    try {
      await use()
    } finally {
      if (!resultFile || !pointId) {
        return
      }
      const produced: Record<string, string | number> = {}
      if (testInfo.status === 'passed') {
        for (const [key, value] of Object.entries(globalThis.__acceptanceProduced ?? {})) {
          produced[key] = value
        }
      }
      const entry: PointResultEntry = {
        point_id: pointId,
        title: testInfo.title,
        // 1.61 类型上 status 可选（运行终态才赋值）；fixture 收尾时实际
        // 必有值，兜底值仅满足类型契约
        status: testInfo.status ?? 'unknown',
        produced,
        at: new Date().toISOString(),
      }
      appendFileSync(resultFile, `${JSON.stringify(entry)}\n`)
    }
  }, { auto: true }],
})
