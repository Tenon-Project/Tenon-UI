export type SessionMenuAction='copy-id'|'rename'|'pin'|'unpin'|'archive'|'unarchive'|'fork'|'share'|'delete'
export type SessionServerAction=Exclude<SessionMenuAction,'copy-id'|'share'|'delete'>
export interface SessionActionRequest {action:SessionServerAction;expected_version:number;title?:string;through_seq?:number;client_request_id?:string}
export interface SessionMenuRequest {id:string;action:SessionMenuAction}
export interface SessionShare {id:string;token:string;title:string;expires_at:string;revoked:boolean;created_at:string}
export interface SharedSessionPage {title:string;expires_at:string;messages:Array<{seq:number;role:'user'|'assistant';content:string}>;has_more:boolean;next_seq:number}
