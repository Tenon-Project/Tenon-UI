export interface UiResponseInput {
  run_id:string
  tool_call_id:string
  element_id:string
  event:'press'|'submit'|'confirm'|'cancel'
  values?:unknown
}
export interface UiResponsePointer {message_id:string;version:number;seq?:number}
export interface UiResponseReceipt extends UiResponsePointer {
  source_message_id:string
  source_run_id:string
  tool_call_id:string
  run_id:string
  seq:number
  content:string
  created_at:string
}
export interface QuestionReceipt {
  request_id:string
  answered:true
  status:'answered'
  answers:Record<string,string>
  version:number
  run_id:string
}
export interface UiCallRef {run_id:string;tool_call_id:string}
export interface UiRevision extends UiCallRef {version:number}
export interface FormStateReceipt {
  request_ids:string[]
  questions:Array<Omit<QuestionReceipt,'answered'|'status'> & {answered:boolean;status:string}>
  ui_calls:UiCallRef[]
  valid_ui_calls:UiCallRef[]
  ui_responses:UiResponseReceipt[]
  ui_revisions:UiRevision[]
}
/** 校验服务端提交结果，未知数据不进入会话状态。 */
export function parseUiReceipt(value:unknown):UiResponseReceipt | null {
  if(!isRecord(value)) return null
  for(const key of ['source_message_id','source_run_id','message_id','run_id']) if(typeof value[key] !== 'string' || !/^[1-9]\d{0,19}$/.test(value[key] as string)) return null
  if(typeof value.tool_call_id !== 'string' || value.tool_call_id.length>100 || typeof value.content !== 'string' || typeof value.created_at !== 'string' || !Number.isSafeInteger(value.seq) || Number(value.seq)<1 || !Number.isSafeInteger(value.version) || Number(value.version)<1) return null
  return value as unknown as UiResponseReceipt
}
/** 校验已保存的结构化问答。 */
export function parseQuestionReceipt(value:unknown):QuestionReceipt | null {
  if(!isRecord(value) || typeof value.request_id !== 'string' || value.request_id.length>64 || value.answered !== true || value.status !== 'answered' || !isRecord(value.answers) || Object.entries(value.answers).some(([key,item])=>key.length>64 || typeof item !== 'string' || item.length>4096) || value.version !== 1) return null
  return {...value,run_id:typeof value.run_id === 'string' ? value.run_id : ''} as unknown as QuestionReceipt
}
/** 收窄已解码的 JSON 对象。 */
export function isRecord(value:unknown):value is Record<string,unknown> {return value !== null && typeof value === 'object' && !Array.isArray(value)}
/** 校验重连后的表单状态快照。 */
export function parseFormState(value:unknown):FormStateReceipt | null {
  if(!isRecord(value) || !Array.isArray(value.request_ids) || value.request_ids.length>100 || value.request_ids.some((id)=>typeof id !== 'string' || id.length>64) || !Array.isArray(value.questions) || value.questions.length>100 || !Array.isArray(value.ui_calls) || value.ui_calls.length>100 || !Array.isArray(value.valid_ui_calls) || value.valid_ui_calls.length>100 || !Array.isArray(value.ui_responses) || value.ui_responses.length>100) return null
  const validRef=(item:unknown)=>isRecord(item) && typeof item.run_id === 'string' && /^[1-9]\d{0,19}$/.test(item.run_id) && typeof item.tool_call_id === 'string' && item.tool_call_id.length<=100
  if(value.ui_calls.some((item)=>!validRef(item)) || value.valid_ui_calls.some((item)=>!validRef(item)) || value.ui_responses.some((item)=>!parseUiReceipt(item)) || !Array.isArray(value.ui_revisions) || value.ui_revisions.length>100 || value.ui_revisions.some((item)=>!validRef(item) || !isRecord(item) || !Number.isSafeInteger(item.version) || Number(item.version)<0)) return null
  for(const question of value.questions) {
    if(!isRecord(question) || typeof question.request_id !== 'string' || !question.request_id || question.request_id.length>64 || typeof question.answered !== 'boolean' || question.answered !== (question.status === 'answered') || !['pending','deferred','answered','expired','cancelled'].includes(String(question.status)) || (question.version !== 0 && question.version !== 1) || typeof question.run_id !== 'string' || (question.run_id !== '' && !/^[1-9]\d{0,19}$/.test(question.run_id)) || !isRecord(question.answers) || Object.entries(question.answers).some(([key,answer])=>key.length>64 || typeof answer !== 'string' || answer.length>4096)) return null
  }
  return value as unknown as FormStateReceipt
}
