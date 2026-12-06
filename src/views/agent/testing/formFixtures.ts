import type {QuestionReceipt,UiResponseReceipt} from '@/views/agent/types/forms'
import type {AssistantWorkspaceProps} from '@/views/agent/assistant/types'

/** 组件测试使用的已保存问答。 */
export function questionReceipt(requestId='question',answers:Record<string,string>={}):QuestionReceipt {return {request_id:requestId,answers,answered:true,status:'answered',version:1,run_id:'1'}}
/** 组件测试使用的已保存界面回答。 */
export function uiReceipt():UiResponseReceipt {return {source_message_id:'1',source_run_id:'1',tool_call_id:'ui-call-1',message_id:'2',run_id:'2',seq:2,version:1,content:'已保存回答',created_at:'2026-11-13T00:00:00Z'}}
/** 表单组件测试的会话状态。 */
export function formWorkspace():AssistantWorkspaceProps {return {apiBase:'/api/agent',session:{id:'1',title:'表单会话'},sessions:[{id:'1',title:'表单会话'}],events:[],mode:'build',busy:false,disabled:false,dock:false,sidebarVisible:false,contextVisible:false,compact:false,providerKey:'',modelOptions:[],modelsDisabled:false,queuedMessages:[],contextStatus:null,canCompact:false,compacting:false,searchApi:async()=>[],answerQuestion:async(id,answers)=>questionReceipt(id,answers),submitUiResponse:async()=>uiReceipt(),ensureSession:async()=> '1',runStateBySession:{}}}
