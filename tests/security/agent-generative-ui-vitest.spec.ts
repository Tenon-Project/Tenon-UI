import { describe,expect,it } from 'vitest'
import { parseUiSpec } from '@/views/agent/assistant/generative'

const valid={root:'form',elements:{form:{type:'Form',props:{},children:['name','send'],on:{submit:{action:'respond',params:{values:{$event:''}}}}},name:{type:'Input',props:{name:'name',label:'任务名称',maxLength:100}},send:{type:'Button',props:{label:'提交',submit:true}}}}
describe('controlled generative UI boundary',()=>{
  it('接受限定词汇的结构化表单',()=>{expect(parseUiSpec(valid)).not.toBeNull()})
  it.each([
    {root:'x',elements:{x:{type:'Image',props:{src:'https://example.com/a.png'}}}},
    {root:'x',elements:{x:{type:'Text',props:{text:'标题',html:'<script>alert(1)</script>'}}}},
    {root:'x',elements:{x:{type:'Input',props:{name:'secret',inputType:'password'}}}},
    {root:'x',elements:{x:{type:'Card',props:{background:'url(https://example.com)'}}}},
    {root:'x',elements:{x:{type:'Button',props:{label:'执行'},on:{press:{action:'execute',params:{command:'rm'}}}}}},
    {root:'x',elements:{x:{type:'Col',props:{},children:['x']}}},
    {root:'x',elements:{x:{type:'Text',props:{text:'visible'}},hidden:{type:'Text',props:{text:'unreachable'}}}},
  ])('拒绝外部资源、未知字段、敏感输入、任意动作和不合法组件树 %#',(value)=>{expect(parseUiSpec(value)).toBeNull()})
  it('拒绝重复挂载、深度和体积越界',()=>{
    expect(parseUiSpec({root:'x',elements:{x:{type:'Col',props:{},children:['y','y']},y:{type:'Text',props:{text:'y'}}}})).toBeNull()
    const elements=Object.fromEntries(Array.from({length:9},(_,index)=>['n'+index,{type:'Col',props:{},...(index<8?{children:['n'+(index+1)]}:{})}]))
    expect(parseUiSpec({root:'n0',elements})).toBeNull()
    expect(parseUiSpec({root:'x',elements:{x:{type:'Text',props:{text:'x'.repeat(65537)}}}})).toBeNull()
  })
})
