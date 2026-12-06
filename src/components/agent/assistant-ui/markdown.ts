import MarkdownIt from 'markdown-it'
import taskLists from 'markdown-it-task-lists'

const markdown=new MarkdownIt({html:false,linkify:true,breaks:true}).use(taskLists,{enabled:false,label:true})
markdown.disable('image')
const linkOpen=markdown.renderer.rules.link_open
markdown.renderer.rules.link_open=(tokens,index,options,env,self)=>{
  tokens[index]!.attrSet('target','_blank')
  tokens[index]!.attrSet('rel','noopener noreferrer')
  return linkOpen ? linkOpen(tokens,index,options,env,self) : self.renderToken(tokens,index,options)
}
markdown.renderer.rules.table_open=()=>'<div class="aui-md-table"><table>\n'
markdown.renderer.rules.table_close=()=>'</table></div>\n'

/** 渲染安全 Markdown，任务状态只读且不接受模型 HTML 或远程图片。 */
export function renderAssistantMarkdown(text:string):string {return markdown.render(text)}
