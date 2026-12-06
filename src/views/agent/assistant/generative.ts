import { defaultGenerativeUILibrary, toSpecCatalog } from '@assistant-ui/generative-ui/vue'
import { z } from 'zod'
import type { Spec } from 'generative-frame/spec'

export const UI_COMPONENTS = ['Header','Text','Caption','Divider','Fact','Button','Select','Input','DatePicker','Checkbox','Slider','RadioGroup','CheckboxGroup','Form','Card','Col','Row','Spacer','Badge','Tabs','ListView','ListViewItem','Steps','Timeline','Table','Chart','Alert','Carousel'] as const
const library = Object.fromEntries(UI_COMPONENTS.map((name) => [name, defaultGenerativeUILibrary[name]!]))
export const { catalog, components } = toSpecCatalog(library, {
  actions: { respond: { description: 'Submit an answer to this conversation.', params: z.object({ message: z.string().max(4096).optional(), values: z.unknown().optional() }).strict() } },
})

/** 判断受信 JSON 的对象结构。 */
export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** 检查组件声明中的每一层属性，不接受未声明或表达式字段。 */
function knownProps(value: unknown, schema: unknown): boolean {
  if (typeof value === 'string') return value.length <= 4096
  if (!isObject(schema)) return true
  if (Array.isArray(value)) return value.length <= 200 && value.every((item) => knownProps(item, schema.items))
  if (!isObject(value)) return true
  const fields = isObject(schema.properties) ? schema.properties : {}
  return Object.entries(value).every(([key, item]) => Object.hasOwn(fields, key) && knownProps(item, fields[key]))
}

/** 验证白名单组件树；任何不合法部分都会使整棵树失效。 */
export function parseUiSpec(value: unknown): Spec | null {
  let copy: unknown
  try {
    const json = JSON.stringify(value)
    if (!json || new TextEncoder().encode(json).length > 65536) return null
    copy = JSON.parse(json)
  } catch { return null }
  if (!isObject(copy) || Object.keys(copy).some((key) => !['root','elements'].includes(key)) || typeof copy.root !== 'string' || !isObject(copy.elements)) return null
  const elements = copy.elements
  const ids = Object.keys(elements)
  if (!ids.length || ids.length > 64 || ids.some((id) => !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(id))) return null
  for (const element of Object.values(elements)) {
    if (!isObject(element) || Object.keys(element).some((key) => !['type','props','children','on'].includes(key)) || typeof element.type !== 'string' || !Object.hasOwn(library, element.type) || !isObject(element.props)) return null
    if (element.type === 'Card' && Object.hasOwn(element.props, 'background')) return null
    if (element.type === 'Input' && element.props.inputType === 'password') return null
    if (!knownProps(element.props, catalog.propsSchema(element.type)) || catalog.validateProps(element.type, element.props).length) return null
    if (element.children !== undefined && (!Array.isArray(element.children) || element.children.length > 32 || element.children.some((id) => typeof id !== 'string'))) return null
    if (element.on !== undefined) {
      if (!isObject(element.on)) return null
      for (const [event, binding] of Object.entries(element.on)) {
        if (!['press','submit','confirm','cancel'].includes(event) || !isObject(binding) || binding.action !== 'respond' || Object.keys(binding).some((key) => !['action','params'].includes(key))) return null
        if (binding.params !== undefined) {
          if (!isObject(binding.params) || Object.keys(binding.params).some((key) => !['message','values'].includes(key))) return null
          if (binding.params.message !== undefined && (typeof binding.params.message !== 'string' || binding.params.message.length > 4096)) return null
          if (binding.params.values !== undefined && (!isObject(binding.params.values) || Object.keys(binding.params.values).length !== 1 || binding.params.values.$event !== '')) return null
        }
      }
    }
  }
  const visited = new Set<string>()
  /** 拒绝循环、重复挂载和不可达组件。 */
  function visit(id: string, depth: number): boolean {
    if (depth >= 8 || visited.has(id) || !isObject(elements[id])) return false
    visited.add(id)
    const children = elements[id].children
    return !Array.isArray(children) || children.every((child: string) => visit(child, depth + 1))
  }
  if (!visit(copy.root, 0) || visited.size !== ids.length) return null
  return copy as Spec
}

/** 将工具返回的简单数据投影为官方表格或事实列表。 */
export function resultSpec(result: unknown): Spec | null {
  const array = Array.isArray(result) ? result : isObject(result) ? [result.list, result.items, result.rows, result.data].find(Array.isArray) : undefined
  if (Array.isArray(array) && array.length && array.every(isObject)) {
    const keys = [...new Set(array.flatMap((row) => Object.keys(row)))].slice(0,8)
    const rows = array.slice(0,50).map((row) => keys.map((key) => typeof row[key] === 'number' || typeof row[key] === 'boolean' ? row[key] : typeof row[key] === 'string' ? row[key].slice(0,500) : '—'))
    return parseUiSpec({ root:'data', elements:{data:{type:'Table',props:{columns:keys.map((key)=>({label:key})),rows,sortable:true}}} })
  }
  if (!isObject(result)) return null
  const pairs = Object.entries(result).filter(([,value]) => typeof value === 'string' || typeof value === 'number').slice(0,12)
  if (!pairs.length) return null
  return parseUiSpec({ root:'facts', elements:{ facts:{type:'Col',props:{gap:2},children:pairs.map((_,i)=>'fact'+i)}, ...Object.fromEntries(pairs.map(([key,value],i)=>['fact'+i,{type:'Fact',props:{label:key,value:typeof value === 'string'?value.slice(0,500):value}}])) } })
}
