import {describe,expect,it} from 'vitest'
import { segmentLogLine } from './segments'
import { type Line } from './types'
describe('bounded display segments',()=>{
  it('splits a long multibyte line on code points and preserves visible text and style ranges',()=>{
    const text='中文😀'.repeat(12000)
    const line:Line={key:'x',executionId:'x',stream:'stdout',lineStart:'100',segmentStart:'100',seqStart:'1',seqEnd:'1',refreshIndex:0,text,kind:'text',styles:[{start:0,end:text.length,fg:'#ff0000'}]}
    const parts=segmentLogLine(line, 32768)
    expect(parts.length).toBeGreaterThan(2)
    const encoder=new TextEncoder()
    expect(parts.map(part=>part.text).join('')).toBe(text)
    let offset=100n
    for(const part of parts){
      expect(BigInt(part.segmentStart)).toBe(offset)
      expect(part.styles?.[0]).toEqual({start:0,end:part.text.length,fg:'#ff0000'})
      const n=encoder.encode(part.text).length
      expect(n).toBeLessThanOrEqual(32768)
      offset+=BigInt(n)
    }
  })
})
