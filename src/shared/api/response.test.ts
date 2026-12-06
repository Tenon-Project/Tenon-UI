import { describe, expect, it } from 'vitest'

import { unwrapApiResponse } from './response'

describe('unwrapApiResponse', () => {
  it('unwraps the project response envelope', () => {
    expect(
      unwrapApiResponse({
        status: 1,
        message: '',
        data: { maxPage: 3, list: [{ id: 1 }] },
      }),
    ).toEqual({ maxPage: 3, list: [{ id: 1 }] })
  })

  it('does not unwrap legacy double data envelopes', () => {
    expect(
      unwrapApiResponse({
        data: {
          status: 1,
          message: '',
          data: ['line-1', 'line-2'],
        },
      }),
    ).toEqual({
      status: 1,
      message: '',
      data: ['line-1', 'line-2'],
    })
  })

  it('passes through an already normalized payload', () => {
    expect(unwrapApiResponse(['alpha', 'beta'])).toEqual(['alpha', 'beta'])
  })
})
