import { describe, expect, it } from 'vitest'
import { createReadableMentionFormatter } from '@/views/agent/assistant/mentionFormatter'

describe('可读提及的发送边界',()=>{
  it('输入显示名称，发送保留真实工具标识',()=>{
    const item={id:'command_execute',type:'tool',label:'执行命令'}
    const {formatter,toModelText}=createReadableMentionFormatter([item])
    expect(formatter.serialize(item)).toBe('@执行命令')
    expect(toModelText('请用 @执行命令 检查状态')).toBe('请用 :tool[执行命令]{name=command_execute} 检查状态')
  })
  it('不修改邮件地址、不完整提及和普通文本',()=>{
    const {toModelText}=createReadableMentionFormatter([{id:'command_execute',type:'tool',label:'执行命令'}])
    const text='x@执行命令.com @执行命令abc 普通文本'
    expect(toModelText(text)).toBe(text)
  })
  it('同名工具或技能的提及保持独立身份',()=>{
    const tools=[{id:'one',type:'tool',label:'检查'},{id:'two',type:'skill',label:'检查'}]
    const {formatter,toModelText}=createReadableMentionFormatter(tools)
    expect(formatter.serialize(tools[0]!)).not.toBe(formatter.serialize(tools[1]!))
    expect(toModelText(formatter.serialize(tools[1]!)+' ')).toBe(':skill[检查]{name=two} ')
  })
})
