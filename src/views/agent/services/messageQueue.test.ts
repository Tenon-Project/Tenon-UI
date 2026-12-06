import { describe, expect, it } from 'vitest'

import {
  enqueueQueuedMessage,
  moveQueuedMessage,
  prependQueuedMessage,
  removeQueuedMessage,
  shiftQueuedMessage,
} from './messageQueue'

describe('agent message queue service', () => {
  it('enqueues messages and consumes them in draggable order', () => {
    let queue = enqueueQueuedMessage([], {
      content: '第一条',
      attachments: [],
      thinkingMode: 'auto',
    }, 'queue-1')
    queue = enqueueQueuedMessage(queue, {
      content: '第二条',
      attachments: [],
      thinkingMode: 'high',
    }, 'queue-2')
    queue = enqueueQueuedMessage(queue, {
      content: '第三条',
      attachments: [],
      thinkingMode: 'xhigh',
    }, 'queue-3')

    expect(queue.map((item) => item.id)).toEqual(['queue-1', 'queue-2', 'queue-3'])

    queue = moveQueuedMessage(queue, 'queue-3', 0)
    expect(queue.map((item) => item.id)).toEqual(['queue-3', 'queue-1', 'queue-2'])

    queue = removeQueuedMessage(queue, 'queue-1')
    expect(queue.map((item) => item.id)).toEqual(['queue-3', 'queue-2'])

    const next = shiftQueuedMessage(queue)
    expect(next.item).toMatchObject({ id: 'queue-3', content: '第三条', thinkingMode: 'xhigh' })
    expect(next.queue.map((item) => item.id)).toEqual(['queue-2'])

    const restored = prependQueuedMessage(next.queue, next.item!)
    expect(restored.map((item) => item.id)).toEqual(['queue-3', 'queue-2'])
  })
})
