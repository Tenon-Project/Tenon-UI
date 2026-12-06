import {isRecord,parseQuestionReceipt,parseUiReceipt,parseFormState,type QuestionReceipt,type UiResponseInput,type UiResponseReceipt,type FormStateReceipt,type UiCallRef} from '@/views/agent/types/forms'

/** 将单次表单提交与服务端确认对应，断线或超时后允许安全重试。 */
export function createFormRequests(send:(data:Record<string,unknown>)=>boolean,errorText:()=>string,timeout=20000) {
  const pending=new Map<string,{accept:(value:unknown)=>void;reject:(reason:Error)=>void;timer:ReturnType<typeof setTimeout>}>()
  function request<T>(type:string,data:Record<string,unknown>,parse:(value:unknown)=>T | null):Promise<T> {
    const id=crypto.randomUUID()
    return new Promise<T>((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(id);reject(new Error(errorText()))},timeout)
      pending.set(id,{timer,reject,accept:(value)=>{const receipt=parse(value);if(receipt) resolve(receipt);else reject(new Error(errorText()))}})
      if(!send({type,...data,client_request_id:id})) {clearTimeout(timer);pending.delete(id);reject(new Error(errorText()))}
    })
  }
  function accept(payload:unknown):void {
    if(!isRecord(payload) || typeof payload.client_request_id !== 'string') return
    const entry=pending.get(payload.client_request_id)
    if(!entry) return
    pending.delete(payload.client_request_id)
    clearTimeout(entry.timer)
    if(payload.ok === true) entry.accept(payload.receipt)
    else entry.reject(new Error(typeof payload.error === 'string' ? payload.error.slice(0,4096) : errorText()))
  }
  function close():void {for(const item of pending.values()) {clearTimeout(item.timer);item.reject(new Error(errorText()))};pending.clear()}
  return {accept,close,submitUi:(data:UiResponseInput)=>request<UiResponseReceipt>('chat.ui_response',{...data,time_zone:Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'},parseUiReceipt),answerQuestion:(requestId:string,answers:Record<string,string>)=>request<QuestionReceipt>('chat.answer',{request_id:requestId,answers},parseQuestionReceipt),syncState:(requestIds:string[],uiCalls:UiCallRef[])=>request<FormStateReceipt>('chat.form_state',{request_ids:requestIds,ui_calls:uiCalls},parseFormState)}
}
