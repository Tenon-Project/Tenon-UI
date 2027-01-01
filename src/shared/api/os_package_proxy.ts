import http from '@/shared/api/http'
const root = '/api/os-package-proxy'
type Payload = Record<string, unknown>
export interface Group { id:string;group_id:string;name:string;os_family:'debian'|'rhel'|'alpine'|'openwrt';enabled:boolean;policy_revision:number;is_frozen:boolean }
export interface Repository {id:string;repo_slug:string;name:string;format:'apt'|'yum'|'apk';repo_mode:'hosted'|'proxy';architectures:string[]}
export interface Artifact {id:string;repository__repo_slug:string;expected_sha256:string;size_bytes:number;status:string}
export interface Job {id:string;can_cancel?:boolean;group__group_id:string;architecture:string;status:string;diagnostics:{received_bytes?:number;total_bytes?:number;active?:number;global_limit?:number;per_host_limit?:number;ready?:number;total?:number}}
export interface Preset {slug:string;name:string;format:string;architecture:string}
export interface Usage {used_bytes:number;max_cache_bytes:number;ready_artifacts:number;repositories:number;online_fallback_on_full:boolean;transit_configured:boolean;stale_if_error_max_seconds:number;metadata_retention_generations:number;unused_days_threshold:number}
export const osRepoApi = {
 list:async <T>(path:string,params:Payload={},signal?:AbortSignal) => (await http.get(root+'/'+path,{params,signal})).data as T,
 post:async <T>(path:string,payload:Payload={},signal?:AbortSignal) => (await http.post(root+'/'+path,payload,{signal})).data as T,
 patch:async <T>(path:string,payload:Payload) => (await http.patch(root+'/'+path,payload)).data as T,
 part:async (uid:string,n:number,body:Blob,signal?:AbortSignal) => http.put(root+'/uploads/'+uid+'/parts/'+n,body,{headers:{'Content-Type':'application/octet-stream'},signal}),
}
