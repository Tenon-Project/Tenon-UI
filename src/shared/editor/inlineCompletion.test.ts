import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpMock = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }))
vi.mock('@/shared/api/http', () => ({ default: httpMock }))

import {
  DEFAULT_INLINE_COMPLETION_OPTIONS,
  DisabledError,
  extractContext,
  requestCompletion,
  sanitizeCompletionText,
  supportsInlineCompletion,
} from '@/shared/editor/inlineCompletion'

const options = { ...DEFAULT_INLINE_COMPLETION_OPTIONS, enabled: true, contextKey: 'k' }

/** 构造一个最小可用的 Monaco 与文本模型桩，供 extractContext 使用。 */
function createModelStub(lines: string[]) {
  return {
    getLineCount: () => lines.length,
    getLineContent: (lineNumber: number) => lines[lineNumber - 1] ?? '',
  } as unknown as Parameters<typeof extractContext>[1]
}

describe('supportsInlineCompletion', () => {
  it('纯文本不请求补全', () => {
    expect(supportsInlineCompletion('plaintext')).toBe(false)
  })

  it('代码与结构化语言请求补全', () => {
    expect(supportsInlineCompletion('shell')).toBe(true)
    expect(supportsInlineCompletion('json')).toBe(true)
    expect(supportsInlineCompletion('yaml')).toBe(true)
    expect(supportsInlineCompletion('python')).toBe(true)
  })
})

describe('extractContext', () => {
  const monaco = {} as Parameters<typeof extractContext>[0]

  it('拆分光标前与光标后文本', () => {
    // 第 2 行内容是 "echo hello world"，光标放在 "echo hel|lo world" 处（第 9 列）
    const model = createModelStub(['first', 'echo hello world'])
    const { prefix, suffix } = extractContext(monaco, model, { lineNumber: 2, column: 9 }, 10, 10)
    expect(prefix).toBe('first\necho hel')
    expect(suffix).toBe('lo world')
  })

  it('限制光标前的行数，只保留最近若干行', () => {
    const lines = Array.from({ length: 200 }, (_, index) => `line-${index + 1}`)
    const model = createModelStub(lines)
    const { prefix } = extractContext(monaco, model, { lineNumber: 200, column: 1 }, 5, 5)
    // 保留光标前 5 行 + 当前行光标前半段（此处为空）
    const prefixLines = prefix.split('\n')
    expect(prefixLines.length).toBeLessThanOrEqual(6)
    expect(prefix).toContain('line-196')
    expect(prefix).not.toContain('line-190')
  })

  it('限制光标后的行数', () => {
    const lines = Array.from({ length: 100 }, (_, index) => `line-${index + 1}`)
    const model = createModelStub(lines)
    const { suffix } = extractContext(monaco, model, { lineNumber: 1, column: 1 }, 5, 3)
    expect(suffix.split('\n').length).toBeLessThanOrEqual(4)
  })

  it('光标在行首时前缀保留前面整行', () => {
    const model = createModelStub(['a', 'b'])
    const { prefix } = extractContext(monaco, model, { lineNumber: 2, column: 1 }, 10, 10)
    expect(prefix).toBe('a\n')
  })
})

describe('sanitizeCompletionText', () => {
  it('去掉零宽字符', () => {
    expect(sanitizeCompletionText('a\u200bb\ufeffc')).toBe('abc')
  })

  it('拒绝含控制字符的内容', () => {
    expect(sanitizeCompletionText('ok\u0001bad')).toBe('')
  })

  it('限制最大长度', () => {
    const long = 'x'.repeat(5000)
    expect(sanitizeCompletionText(long).length).toBe(2000)
  })

  it('非字符串输入返回空串', () => {
    expect(sanitizeCompletionText(null)).toBe('')
    expect(sanitizeCompletionText(42)).toBe('')
  })

  it('保留换行与制表符', () => {
    expect(sanitizeCompletionText('a\n\tb')).toBe('a\n\tb')
  })
})

describe('requestCompletion', () => {
  beforeEach(() => {
    httpMock.post.mockReset()
  })

  it('空上下文不发请求', async () => {
    const text = await requestCompletion('shell', '   ', '', options)
    expect(text).toBe('')
    expect(httpMock.post).not.toHaveBeenCalled()
  })

  it('成功时返回补全文本', async () => {
    httpMock.post.mockResolvedValue({ data: { ok: true, text: 'ls -al' } })
    const text = await requestCompletion('shell', 'l', '', options)
    expect(text).toBe('ls -al')
    expect(httpMock.post).toHaveBeenCalledWith(
      '/api/llm/complete',
      expect.objectContaining({ language: 'shell', prefix: 'l', context_key: 'k' }),
      expect.objectContaining({ timeout: options.timeoutMs }),
    )
  })

  it('服务端返回 DISABLED 时抛出可识别错误', async () => {
    httpMock.post.mockResolvedValue({ data: { ok: false, code: 'DISABLED' } })
    await expect(requestCompletion('shell', 'l', '', options)).rejects.toBeInstanceOf(DisabledError)
  })

  it('上游失败静默返回空串', async () => {
    httpMock.post.mockResolvedValue({ data: { ok: false, code: 'COMPLETION_FAILED' } })
    expect(await requestCompletion('shell', 'l', '', options)).toBe('')
  })

  it('网络异常静默返回空串', async () => {
    httpMock.post.mockRejectedValue(new Error('Network Error'))
    expect(await requestCompletion('shell', 'l', '', options)).toBe('')
  })

  it('超时静默返回空串', async () => {
    httpMock.post.mockRejectedValue(Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }))
    expect(await requestCompletion('shell', 'l', '', options)).toBe('')
  })

  it('取消请求静默返回空串', async () => {
    httpMock.post.mockRejectedValue(Object.assign(new Error('canceled'), { name: 'CanceledError' }))
    expect(await requestCompletion('shell', 'l', '', options)).toBe('')
  })

  it('补全文本会经过清洗', async () => {
    httpMock.post.mockResolvedValue({ data: { ok: true, text: 'a\u200bb' } })
    expect(await requestCompletion('shell', 'l', '', options)).toBe('ab')
  })

  it('空补全返回空串', async () => {
    httpMock.post.mockResolvedValue({ data: { ok: true, text: '' } })
    expect(await requestCompletion('shell', 'l', '', options)).toBe('')
  })
})
