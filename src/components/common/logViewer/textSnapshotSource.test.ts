import { describe, expect, it } from 'vitest'
import { createTextSnapshotSource } from './textSnapshotSource'

const make = (text: string, epoch = 'r1') => createTextSnapshotSource({
  executionId: 'docker:node-1:container:abc',
  stream: 'stdout',
  epoch,
  text,
  history: 'excerpt',
})
const signal = new AbortController().signal

describe('immutable text snapshot source', () => {
  it('pages back through all 500 lines without collapsing repeated content', async () => {
    const source = make(Array.from({ length: 500 }, () => 'same').join('\n') + '\n')
    const tail = await source.page({ direction: 'tail', limit: 100 }, signal)
    expect(tail.items).toHaveLength(100)
    const all = [...tail.items]
    let cursor = tail.nextCursor
    while (cursor) {
      const page = await source.page({ direction: 'older', limit: 100, cursor }, signal)
      all.unshift(...page.items)
      cursor = page.nextCursor
    }
    expect(all).toHaveLength(500)
    expect(new Set(all.map(line => line.key)).size).toBe(500)
    expect(all.map(line => line.seqStart)).toEqual(Array.from({ length: 500 }, (_, i) => String(i)))
    expect(tail.history).toBe('excerpt')
    expect(source.search).toBeUndefined()
    expect(source.subscribe).toBeUndefined()
    expect(source.export).toBeUndefined()
  })

  it('accounts for UTF-8 and CRLF, isolates revisions and rejects aborted pages', async () => {
    const source = make('中\r\n😀\n\n尾')
    const result = await source.page({ direction: 'tail', limit: 2 }, signal)
    const first = await source.page({ direction: 'older', limit: 2, cursor: result.nextCursor! }, signal)
    expect([...first.items, ...result.items].map(line => [line.lineStart, line.text])).toEqual([
      ['0', '中'], ['5', '😀'], ['10', ''], ['11', '尾'],
    ])
    const next = make('new', 'r2')
    await expect(next.page({ direction: 'older', limit: 2, cursor: result.nextCursor! }, signal)).rejects.toThrow('Invalid snapshot cursor')
    const controller = new AbortController()
    controller.abort()
    await expect(next.page({ direction: 'tail', limit: 2 }, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })
})
