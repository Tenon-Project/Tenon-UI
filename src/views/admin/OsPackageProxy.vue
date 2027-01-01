<template>
  <section class="sm-page os-repo">
    <header class="sm-page__header"><div><h1 class="sm-page__heading">{{t('osRepo.title')}}</h1><p>{{t('osRepo.subtitle')}}</p></div>
      <v-btn v-if="can('configure') && usage" variant="text" @click="openPolicy">{{t('osRepo.policy')}}</v-btn>
      <v-btn prepend-icon="mdi-refresh" variant="tonal" :loading="busy" @click="load">{{t('osRepo.refresh')}}</v-btn></header>
    <v-alert v-if="error" type="error" variant="tonal" role="alert">{{t('osRepo.failed')}}</v-alert>
    <v-alert v-if="notice" type="success" variant="tonal" role="status">{{notice}}</v-alert>
    <div class="metrics"><v-card v-for="m in metrics" :key="m.label" variant="outlined"><v-card-text>{{t('osRepo.'+m.label)}}<strong>{{m.value}}</strong></v-card-text></v-card></div>
    <v-card variant="outlined">
      <v-tabs v-model="tab" show-arrows><v-tab v-for="v in tabs" :key="v" :value="v">{{t('osRepo.'+v)}}</v-tab></v-tabs>
      <v-card-text>
        <section v-if="tab==='groups'">
          <div v-if="can('configure')" class="bar"><v-btn variant="tonal" @click="dialog='preset'">{{t('osRepo.presets')}}</v-btn>
            <v-btn variant="tonal" @click="dialog='group'">{{t('osRepo.newGroup')}}</v-btn></div>
          <v-table><thead><tr><th>{{t('osRepo.name')}}</th><th>{{t('osRepo.family')}}</th><th>{{t('osRepo.state')}}</th><th>{{t('osRepo.config')}}</th></tr></thead>
            <tbody><tr v-for="g in groups" :key="g.id"><td>{{g.name}}<small>{{g.group_id}}</small></td><td>{{g.os_family}}</td>
              <td><v-chip size="small" :color="g.enabled?'success':undefined">{{t('osRepo.'+(g.enabled?'enabled':'disabled'))}}</v-chip> <v-chip v-if="g.is_frozen" size="small">{{t('osRepo.frozen')}}</v-chip></td>
              <td><v-btn v-if="can('configure')" size="small" variant="text" :disabled="busy" @click="enable(g)">{{t('osRepo.'+(g.enabled?'disabled':'enabled'))}}</v-btn>
                <v-btn v-if="can('freeze')" size="small" variant="text" :disabled="busy" @click="freeze(g)">{{t('osRepo.'+(g.is_frozen?'thaw':'freeze'))}}</v-btn>
                <v-btn size="small" variant="text" :disabled="busy" @click="showRules(g)">{{t('osRepo.rule')}}</v-btn></td></tr></tbody></v-table>
          <p v-if="!groups.length">{{t('osRepo.empty')}}</p>
        </section>
        <section v-else-if="tab==='repositories'">
          <v-btn v-if="can('configure')" variant="tonal" @click="dialog='repo'">{{t('osRepo.newRepo')}}</v-btn>
          <v-table><thead><tr><th>{{t('osRepo.index')}}</th><th>{{t('osRepo.format')}}</th><th>{{t('osRepo.architecture')}}</th><th>{{t('osRepo.config')}}</th></tr></thead>
            <tbody><tr v-for="r in repos" :key="r.id"><td>{{r.name}}<small>{{r.repo_slug}}</small></td><td>{{r.format.toUpperCase()}}</td><td>{{r.architectures.join(', ')}}</td>
              <td><v-btn v-if="can('upload_hosted')&&r.repo_mode==='hosted'" size="small" variant="text" @click="openRepo('upload',r)">{{t('osRepo.upload')}}</v-btn>
              <v-btn v-if="can('configure')&&r.repo_mode==='proxy'" size="small" variant="text" @click="openRepo('key',r)">{{t('osRepo.setKey')}}</v-btn>
              <v-btn v-if="r.repo_mode==='proxy'" size="small" variant="text" @click="showMirrors(r)">{{t('osRepo.mirror')}}</v-btn></td></tr></tbody></v-table>
          <p v-if="!repos.length">{{t('osRepo.empty')}}</p>
        </section>
        <section v-else-if="tab==='artifact'"><div class="bar"><v-text-field v-model="query" density="compact" hide-details :label="t('osRepo.sha')" @keydown.enter="loadArtifacts(1)"/>
          <v-btn variant="tonal" @click="loadArtifacts(1)">{{t('osRepo.refresh')}}</v-btn><v-btn v-if="can('cleanup')" variant="tonal" @click="dialog='cleanup'">{{t('osRepo.cleanup')}}</v-btn></div>
          <v-table><thead><tr><th>{{t('osRepo.index')}}</th><th>{{t('osRepo.sha')}}</th><th>{{t('osRepo.size')}}</th><th>{{t('osRepo.config')}}</th></tr></thead>
            <tbody><tr v-for="a in artifacts" :key="a.id"><td>{{a.repository__repo_slug}}</td><td><code :title="a.expected_sha256">{{a.expected_sha256.slice(0,16)}}…</code></td><td>{{bytes(a.size_bytes)}}</td><td>
              <template v-if="can('lock')"><v-btn size="small" variant="text" @click="lock(a,true)">{{t('osRepo.lock')}}</v-btn><v-btn size="small" variant="text" @click="lock(a,false)">{{t('osRepo.unlock')}}</v-btn></template></td></tr></tbody></v-table>
          <p v-if="!artifacts.length">{{t('osRepo.empty')}}</p><div class="bar"><v-btn variant="text" :disabled="artPage<=1" @click="loadArtifacts(artPage-1)">{{t('osRepo.back')}}</v-btn>
            <span>{{artPage}} / {{Math.max(1,Math.ceil(artTotal/30))}}</span><v-btn variant="text" :disabled="artPage*30>=artTotal" @click="loadArtifacts(artPage+1)">{{t('osRepo.more')}}</v-btn></div>
        </section>
        <section v-else-if="tab==='preheat'"><v-btn v-if="can('preheat')" variant="tonal" @click="dialog='preheat'">{{t('osRepo.preheat')}}</v-btn>
          <v-table><thead><tr><th>{{t('osRepo.chooseGroup')}}</th><th>{{t('osRepo.architecture')}}</th><th>{{t('osRepo.state')}}</th><th>{{t('osRepo.progress')}}</th></tr></thead>
          <tbody><tr v-for="j in jobs" :key="j.id"><td>{{j.group__group_id}}</td><td>{{j.architecture}}</td><td>{{status(j.status)}}</td><td>{{bytes(j.diagnostics.received_bytes||0)}} / {{bytes(j.diagnostics.total_bytes||0)}}<small v-if="j.diagnostics.total">{{j.diagnostics.ready}} / {{j.diagnostics.total}} · {{t('osRepo.activeDownloads')}} {{j.diagnostics.active||0}}</small><v-btn v-if="can('preheat') && j.can_cancel" size="small" variant="text" @click="cancelJob(j)">{{t('osRepo.cancel')}}</v-btn></td></tr></tbody></v-table>
          <p v-if="!jobs.length">{{t('osRepo.empty')}}</p>
        </section>
        <section v-else><v-table><thead><tr><th>{{t('osRepo.node')}}</th><th>{{t('osRepo.binding')}}</th><th>{{t('osRepo.config')}}</th></tr></thead><tbody>
          <tr v-for="n in nodes" :key="n.uuid"><td>{{n.name}}</td><td>{{status(n.noderepobinding__config_state||'unmanaged')}}</td><td>
            <v-btn v-if="can('node_bind')" size="small" variant="text" @click="nodeAction(n,'apply')">{{t('osRepo.apply')}}</v-btn>
            <v-btn v-if="can('node_bind') && n.noderepobinding__config_state==='active'" size="small" variant="text" @click="nodeAction(n,'rotate')">{{t('osRepo.rotate')}}</v-btn>
            <v-btn v-if="can('node_bind') && ['active','failed'].includes(n.noderepobinding__config_state||'')" size="small" variant="text" @click="nodeAction(n,'restore')">{{t('osRepo.restore')}}</v-btn>
            <v-btn size="small" variant="text" @click="showPatches(n)">{{t('osRepo.advisory')}}</v-btn>
          </td></tr></tbody></v-table><p v-if="!nodes.length">{{t('osRepo.empty')}}</p></section>
      </v-card-text>
    </v-card>
    <v-dialog :model-value="!!dialog" @update:model-value="v=>{if(!v&&!busy)close()}" max-width="600" :persistent="busy">
      <v-card><v-card-title>{{t('osRepo.'+dialogTitle)}}</v-card-title><v-card-text class="stack">
        <v-select v-if="dialog==='preset'" v-model="selectedPreset" :items="presets" item-title="name" item-value="slug" :label="t('osRepo.selectPreset')"/>
        <template v-if="dialog==='rule'"><v-list><v-list-item v-for="r in rules" :key="r.id" :title="[r.linux_id,r.version_pattern,r.architecture].filter(Boolean).join(' · ') || '*'" :subtitle="String(r.priority)" @click="setRule(r)"/></v-list>
          <template v-if="can('configure')"><v-text-field v-model="ruleForm.linux_id" label="Linux ID"/><v-text-field v-model="ruleForm.version_pattern" :label="t('osRepo.ruleVersion')"/>
            <v-text-field v-model="ruleForm.architecture" :label="t('osRepo.architecture')"/><v-number-input v-model="ruleForm.priority" :min="1" :max="65535" :label="t('osRepo.priority')"/><v-switch v-model="ruleForm.enabled" :label="t('osRepo.enabled')"/></template>
        </template>
        <template v-if="dialog==='group'||dialog==='repo'"><v-text-field v-model="slug" :label="t('osRepo.key')"/><v-text-field v-model="name" :label="t('osRepo.name')"/></template>
        <v-select v-if="dialog==='group'" v-model="family" :items="['debian','rhel','alpine','openwrt']" :label="t('osRepo.family')"/>
        <v-select v-if="['repo','preheat'].includes(dialog)" v-model="group" :items="groups" item-title="name" item-value="id" :label="t('osRepo.chooseGroup')"/>
        <v-combobox v-if="dialog==='repo'||dialog==='preheat'" v-model="machine" :items="groupFormat==='apk'?['x86_64','aarch64','aarch64_generic','aarch64_cortex-a53']:['x86_64','aarch64','loongarch64']" :label="t('osRepo.architecture')"/>
        <template v-if="dialog==='repo'"><v-select v-model="repoMode" :label="t('osRepo.repoMode')" :items="[{title:t('osRepo.hostedMode'),value:'hosted'},{title:t('osRepo.proxyMode'),value:'proxy'}]"/><template v-if="repoMode==='proxy'"><v-text-field v-model="baseUrl" :label="t('osRepo.baseUrl')"/><v-text-field v-model="extraOrigins" :label="t('osRepo.extraOrigins')"/><v-textarea v-if="groupFormat!=='apk'" v-model="publicKey" :label="t('osRepo.publicKey')"/></template></template>
        <v-text-field v-if="dialog==='repo'&&groupFormat==='apt'" v-model="suite" :label="t('osRepo.suite')"/>
        <v-textarea v-if="dialog==='preheat'" v-model="packages" :label="t('osRepo.packages')"/>
        <v-textarea v-if="dialog==='key'&&chosen?.format==='apk'" v-model="pemList" :label="t('osRepo.apkKeys')"/>
        <v-textarea v-else-if="dialog==='key'" v-model="publicKey" :label="t('osRepo.publicKey')"/>
        <template v-if="dialog==='repo'&&groupFormat==='apk'">
          <v-select :label="t('osRepo.apkSchema')" v-model="apkSchema" :items="repoMode==='proxy'?['auto','v2','v3']:['v2','v3']"/><v-select :label="t('osRepo.apkLayout')" v-model="apkLayout" :items="['alpine','openwrt_feed','openwrt_target']"/>
          <v-text-field v-model="branches"  :label="t('osRepo.apkBranches')"/><v-text-field v-model="feeds"  :label="t('osRepo.apkFeeds')"/><v-text-field v-model="targets"  :label="t('osRepo.apkTargets')"/><v-text-field v-model="kernels"  :label="t('osRepo.apkKernels')"/>
          <v-textarea v-model="pemList"  :label="t('osRepo.apkKeys')"/>
        </template>
        <template v-if="dialog==='upload'"><v-file-input v-model="file" :accept="chosen?.format==='apt'?'.deb':chosen?.format==='apk'?'.apk':'.rpm'" :label="t('osRepo.file')"/>
          <v-progress-linear v-if="busy" :model-value="progress" :aria-label="t('osRepo.progress')"/></template>
        <template v-if="dialog==='policy'">
          <v-number-input v-model="policy.max_cache_bytes" :min="1" :max="2**50" :label="t('osRepo.maxBytes')"/>
          <v-number-input v-model="policy.metadata_retention_generations" :min="2" :max="32" :label="t('osRepo.retention')"/>
          <v-number-input v-model="policy.stale_if_error_max_seconds" :min="0" :max="604800" :label="t('osRepo.maxStale')"/>
          <v-number-input v-model="policy.unused_days_threshold" :min="1" :max="3650" :label="t('osRepo.unusedDays')"/>
          <v-switch v-model="policy.online_fallback_on_full" :disabled="!usage?.transit_configured && !policy.online_fallback_on_full" :label="t('osRepo.fallback')" :hint="t('osRepo.fallbackHint')" persistent-hint/>
        </template>
        <v-text-field v-if="dialog==='cleanup'" v-model.number="goal" type="number" min="0" :label="t('osRepo.goal')"/>
        <template v-if="dialog==='mirror'"><v-list><v-list-item v-for="m in mirrors" :key="m.id" :title="m.base_url" :subtitle="status(m.health_status)+' · '+(m.latency_ms??'—')+' ms'" @click="mirror=m.id;proxy=m.proxy_url||''"/></v-list>
          <template v-if="can('configure') && mirror"><v-text-field v-model="proxy" :label="t('osRepo.proxy')" :hint="t('osRepo.proxyHint')" persistent-hint/>
          <v-text-field v-model="proxyUser" :label="t('osRepo.proxyUser')" autocomplete="off"/><v-text-field v-model="proxySecret" type="password" :label="t('osRepo.proxySecret')" autocomplete="new-password"/></template></template>
        <template v-if="dialog==='patch'"><v-list><v-list-item v-for="p in patches" :key="p.name" :title="p.name" :subtitle="p.installed+' → '+p.available+' '+p.cves.join(', ')"/></v-list><p v-if="!patches.length">{{t('osRepo.empty')}}</p></template>
        <p v-if="dialog==='nodeAction'">{{selectedNode?.name}} · {{t('osRepo.'+nodeOp)}}</p>
        <v-alert v-if="error" type="error" variant="tonal">{{t('osRepo.failed')}}</v-alert>
      </v-card-text><v-card-actions><v-spacer/><v-btn :disabled="busy" @click="close">{{t('osRepo.cancel')}}</v-btn>
        <v-btn v-if="dialog!=='patch' && (dialog!=='rule'||can('configure')) && (dialog!=='mirror'||can('configure')&&mirror)" color="primary" variant="flat" :loading="busy" @click="submit">{{t('osRepo.save')}}</v-btn>
        <v-btn v-if="dialog==='patch'&&can('preheat')&&patches.length" @click="patchPreheat">{{t('osRepo.preheat')}}</v-btn>
      </v-card-actions></v-card>
    </v-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { hasPermission } from '@/shared/session/user'
import { osRepoApi as api, type Group,type Repository,type Artifact,type Preset,type Usage,type Job } from '@/shared/api/os_package_proxy'
const {t,te}=useI18n(); const can=(p:string)=>hasPermission('os_package_proxy.'+p)
const tabs=['groups','repositories','artifact','preheat','node'],tab=ref('groups'),dialog=ref(''),busy=ref(false),error=ref(false),notice=ref('')
const groups=ref<Group[]>([]),repos=ref<Repository[]>([]),artifacts=ref<Artifact[]>([]),jobs=ref<Job[]>([]),presets=ref<Preset[]>([]),usage=ref<Usage>(),nodes=ref<N[]>([])
type N={uuid:string;name:string;noderepobinding__config_state:string|null}
type M={id:string;base_url:string;proxy_url:string;health_status:string;latency_ms:number|null}
const mirrors=ref<M[]>([]),patches=ref<{name:string;available:string;installed:string;cves:string[]}[]>([])
const selectedNode=ref<N>(),nodeOp=ref('apply'),mirror=ref(''),proxy=ref(''),proxyUser=ref(''),proxySecret=ref('')
type Rule={id?:string;linux_id:string;version_pattern:string;architecture:string;priority:number;enabled:boolean;package_manager?:string}
const defaultRule=():Rule=>({linux_id:'',version_pattern:'',architecture:'',priority:100,enabled:true})
const rules=ref<Rule[]>([]),ruleForm=ref<Rule>(defaultRule()),ruleGroup=ref<Group>()
const setRule=(r:Rule)=>{ruleForm.value={...r}}
const showRules=(g:Group)=>action(async()=>{close();ruleGroup.value=g;rules.value=(await list<Rule>('groups/'+g.id+'/rules')).items;ruleForm.value=defaultRule();dialog.value='rule'})
const repoMode=ref<'hosted'|'proxy'>('hosted'),baseUrl=ref(''),extraOrigins=ref('')
const aptArch:Record<string,string>={x86_64:'amd64',aarch64:'arm64',loongarch64:'loong64'}
const repoArch=computed(()=>groupFormat.value==='apt'?(aptArch[machine.value]||machine.value):machine.value)
const apkSchema=ref('v2'),apkLayout=ref('alpine'),branches=ref('v3.23'),feeds=ref('main'),targets=ref(''),kernels=ref(''),pemList=ref('[]')
const csv=(s:string)=>s.split(',').map(v=>v.trim()).filter(Boolean)
const selectedPreset=ref(''),chosen=ref<Repository>(),slug=ref(''),name=ref(''),family=ref('debian'),group=ref(''),packages=ref(''),publicKey=ref(''),suite=ref('stable'),machine=ref('x86_64'),file=ref<File|File[]|null>(null),goal=ref(0),progress=ref(0)
const query=ref(''),artPage=ref(1),artTotal=ref(0);const groupFormat=computed(()=>{const f=groups.value.find(g=>g.id===group.value)?.os_family;return f==='rhel'?'yum':f==='alpine'||f==='openwrt'?'apk':'apt'})
const titles:Record<string,string>={group:'newGroup',repo:'newRepo',key:'setKey',preset:'presets',patch:'advisory',nodeAction:'binding'}
const dialogTitle=computed(()=>titles[dialog.value]||dialog.value||'title')
const bytes=(value:number)=>new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(value/1048576)+' MiB'
const status=(s:string)=>te('osRepo.states.'+s)?t('osRepo.states.'+s):s
const metrics=computed(()=>[{label:'usage',value:bytes(usage.value?.used_bytes||0)},{label:'budget',value:bytes(usage.value?.max_cache_bytes||0)},{label:'ready',value:usage.value?.ready_artifacts||0},{label:'repositories',value:usage.value?.repositories||0}])
const signal=new AbortController()
const list=async<T>(path:string,params:Record<string,unknown>={})=>api.list<{items:T[],total:number}>(path,params,signal.signal)
async function loadArtifacts(n=1){try{const r=await list<Artifact>('artifacts',{q:query.value,page:n,pageSize:30});artifacts.value=r.items;artTotal.value=r.total;artPage.value=n}catch{if(!signal.signal.aborted)error.value=true}}
async function reload(){const [gs,rs,ps,u,js,ns]=await Promise.all([list<Group>('groups'),list<Repository>('repositories'),api.list<Preset[]>('presets',{},signal.signal),api.list<Usage>('usage',{},signal.signal),list<Job>('preheats'),list<N>('nodes')])
 groups.value=gs.items;repos.value=rs.items;presets.value=ps;usage.value=u;jobs.value=js.items;nodes.value=ns.items;if(tab.value==='artifact')await loadArtifacts(artPage.value)}
async function action(fn:()=>Promise<void>){if(busy.value)return;busy.value=true;error.value=false;notice.value='';try{await fn()}catch{if(!signal.signal.aborted)error.value=true}finally{busy.value=false}}
const load=()=>action(reload)
const enable=(g:Group)=>action(async()=>{await api.patch('groups/configure',{id:g.id,enabled:!g.enabled,revision:g.policy_revision});await reload()})
const freeze=(g:Group)=>action(async()=>{await api.post('groups/'+g.id+'/freeze',{revision:g.policy_revision,frozen:!g.is_frozen});await reload()})
const lock=(a:Artifact,v:boolean)=>action(async()=>{await api.post('artifacts/'+a.id+'/lock',{locked:v});notice.value=t('osRepo.created')})
function close(){dialog.value='';pemList.value='[]';baseUrl.value=extraOrigins.value='';repoMode.value='hosted';proxyUser.value=proxySecret.value=proxy.value=mirror.value=publicKey.value='';file.value=null;progress.value=0;error.value=false}
const policy=ref({max_cache_bytes:1,metadata_retention_generations:2,stale_if_error_max_seconds:0,unused_days_threshold:30,online_fallback_on_full:false})
function openPolicy(){const u=usage.value;if(!u)return;policy.value={max_cache_bytes:u.max_cache_bytes,metadata_retention_generations:u.metadata_retention_generations,stale_if_error_max_seconds:u.stale_if_error_max_seconds,unused_days_threshold:u.unused_days_threshold,online_fallback_on_full:u.online_fallback_on_full};dialog.value='policy'}
function openRepo(d:string,r:Repository){close();chosen.value=r;dialog.value=d}
function nodeAction(n:N,op:string){close();selectedNode.value=n;nodeOp.value=op;dialog.value='nodeAction'}
const showMirrors=(r:Repository)=>action(async()=>{openRepo('mirror',r);mirrors.value=(await list<M>('repositories/'+r.id+'/mirrors')).items})
const showPatches=(n:N)=>action(async()=>{close();selectedNode.value=n;const x=await api.list<{items:typeof patches.value}>('nodes/'+n.uuid+'/advisories',{},signal.signal);patches.value=x.items;dialog.value='patch'})
const cancelJob=(j:Job)=>action(async()=>{await api.post('preheats/'+j.id+'/cancel',{});await reload()})
const patchPreheat=()=>action(async()=>{await api.post('nodes/'+selectedNode.value!.uuid+'/advisories',{security_only:true,idempotency_key:crypto.randomUUID()});close();await reload()})
async function upload(){const f=Array.isArray(file.value)?file.value[0]:file.value
 if(!f||!chosen.value||f.size>2**31||f.size<1)throw Error()
 const {sha256}=await import('@noble/hashes/sha2.js');const h=sha256.create()
 for(let i=0;i<f.size;i+=2**20){signal.signal.throwIfAborted();h.update(new Uint8Array(await f.slice(i,i+2**20).arrayBuffer()))}
 const digest=Array.from(h.digest(),x=>x.toString(16).padStart(2,'0')).join('')
 const row=await api.post<{id:string;part_size:number}>('repositories/'+chosen.value.id+'/uploads',{filename:f.name,size_bytes:f.size,sha256:digest})
 for(let i=0,n=0;i<f.size;i+=row.part_size,n++){await api.part(row.id,n,f.slice(i,i+row.part_size),signal.signal);progress.value=100*Math.min(f.size,i+row.part_size)/f.size}
 await api.post('uploads/'+row.id,{})}
const submit=()=>action(async()=>{switch(dialog.value){
 case 'policy':await api.patch('usage',policy.value);break
 case 'preset':await api.post('presets',{preset:selectedPreset.value});break
 case 'rule':await api.post('groups/'+ruleGroup.value!.id+'/rules',{...ruleForm.value,revision:ruleGroup.value!.policy_revision});break
 case 'group':await api.post('groups/configure',{group_id:slug.value.trim(),name:name.value.trim(),os_family:family.value});break
 case 'repo':await api.post('repositories',{group:group.value,name:name.value.trim(),repo_slug:slug.value.trim(),repo_mode:repoMode.value,...(repoMode.value==='proxy'?{base_url:baseUrl.value.trim(),metadata_hosts:[new URL(baseUrl.value.trim()).origin,...csv(extraOrigins.value)],package_hosts:[new URL(baseUrl.value.trim()).origin,...csv(extraOrigins.value)],...(groupFormat.value!=='apk'?{gpg_public_key:publicKey.value}:{})}:{}),format:groupFormat.value,...(groupFormat.value==='apk'?{apk_schema:apkSchema.value,apk_layout:apkLayout.value,allowed_branches:csv(branches.value),allowed_arches:[machine.value],allowed_feeds:csv(feeds.value),allowed_targets:csv(targets.value),allowed_kernels:csv(kernels.value),signing_public_keys_json:JSON.parse(pemList.value)}:{}),architectures:[repoArch.value],suites:groupFormat.value==='apt'?[suite.value]:[],components:groupFormat.value==='apt'?['main']:[]});break
 case 'key':await api.patch('repositories/'+chosen.value!.id,chosen.value?.format==='apk'?{signing_public_keys_json:JSON.parse(pemList.value)}:{gpg_public_key:publicKey.value});break
 case 'preheat':await api.post('preheats',{group:group.value,architecture:machine.value,packages_text:packages.value,idempotency_key:crypto.randomUUID()});break
 case 'cleanup':await api.post('cleanup',{target_free_bytes:goal.value,idempotency_key:crypto.randomUUID()});break
 case 'upload':await upload();break
 case 'nodeAction':await api.post('nodes/'+selectedNode.value!.uuid+'/binding',{action:nodeOp.value});break
 case 'mirror':await api.post('repositories/'+chosen.value!.id+'/mirrors',{id:mirror.value,proxy_url:proxy.value.trim(),...(proxyUser.value||proxySecret.value?{proxy_username:proxyUser.value,proxy_secret:proxySecret.value}:{})});break
 default:throw Error()
 }close();notice.value=t('osRepo.created');await reload()})
let timer:ReturnType<typeof setInterval>|undefined
watch(groupFormat,(f)=>{if(f==='apk'&&groups.value.find(g=>g.id===group.value)?.os_family==='openwrt'){apkLayout.value='openwrt_feed';apkSchema.value='v3';branches.value='25.12.5';feeds.value='base'}else{apkLayout.value='alpine';apkSchema.value='v2';branches.value='v3.23';feeds.value='main'}})
watch(tab,async v=>{if(v==='artifact')await loadArtifacts()})
onMounted(()=>{const node=new URLSearchParams(location.search).get('node');if(node)tab.value='node'
 void load().then(async()=>{if(!node)return;const n=nodes.value.find(v=>v.uuid===node);if(n)await showPatches(n)})
 timer=setInterval(()=>{if(tab.value==='preheat'&&!busy.value&&!document.hidden)list<Job>('preheats').then(r=>jobs.value=r.items).catch(()=>{})},5000)})
onUnmounted(()=>{signal.abort();clearInterval(timer)})
</script>
<style scoped>
.os-repo{display:grid;gap:1rem}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(9rem,1fr));gap:.75rem}.metrics strong,small{display:block}.metrics strong{font-size:1.4rem;margin-top:.3rem;font-variant-numeric:tabular-nums}small{opacity:.75}.bar,.stack{display:flex;gap:.75rem}.bar{align-items:center;flex-wrap:wrap;margin-block:.5rem}.stack{flex-direction:column}td{overflow-wrap:anywhere}p{margin-block:.6rem}
</style>
