// 页面加载耗时采集：自动包装 page.goto / page.reload，记录每次导航到
// waitUntil 状态就绪的耗时；用例结束（无论成败）按行追加到
// ACCEPTANCE_PAGE_TIMING_FILE（JSONL），由 Python 侧 runner 合并进报告
// 的逐项「页面加载」列。env 未设置时（独立直跑 spec）为 no-op，
// 不改变现有行为。
import { test as base, type Page } from '@playwright/test'
import { appendFileSync } from 'node:fs'

export type PageLoadEntry = {
  /** 用例标题（与 Playwright JSON 报告的 spec.title 一致，供 runner 对位） */
  title: string
  /** spec 文件相对路径（诊断用） */
  file: string
  /** 导航目标（reload 时为当时页面 URL） */
  url: string
  /** 等待的加载状态（goto/reload 的 waitUntil，缺省 load） */
  wait_until: string
  /** 导航耗时（毫秒，自调用起到解析） */
  ms: number
  /** ISO 时间戳（定位慢导航发生时刻） */
  at: string
}

const timingFile: string | undefined = process.env.ACCEPTANCE_PAGE_TIMING_FILE

/** goto/reload 的 waitUntil 取值（Playwright 1.61 为字面量联合，非泛 string）。 */
type WaitUntil = 'load' | 'domcontentloaded' | 'networkidle' | 'commit'

export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    if (!timingFile) {
      await use(page)
      return
    }
    const entries: PageLoadEntry[] = []
    const record = (url: string, waitUntil: string, started: number): void => {
      entries.push({
        title: testInfo.title,
        file: testInfo.file,
        url,
        wait_until: waitUntil,
        ms: Date.now() - started,
        at: new Date().toISOString(),
      })
    }
    const originalGoto = page.goto.bind(page)
    page.goto = ((url: string, options?: { waitUntil?: WaitUntil }) => {
      const started = Date.now()
      return originalGoto(url, options).then((response) => {
        record(url, options?.waitUntil ?? 'load', started)
        return response
      })
    }) as Page['goto']
    const originalReload = page.reload.bind(page)
    page.reload = ((options?: { waitUntil?: WaitUntil }) => {
      const started = Date.now()
      return originalReload(options).then((response) => {
        record(page.url(), options?.waitUntil ?? 'load', started)
        return response
      })
    }) as Page['reload']
    try {
      await use(page)
    } finally {
      // 用例失败时 use 抛错也必须落盘，慢导航记录是失败归因的依据
      for (const entry of entries) {
        appendFileSync(timingFile, `${JSON.stringify(entry)}\n`)
      }
    }
  },
})
