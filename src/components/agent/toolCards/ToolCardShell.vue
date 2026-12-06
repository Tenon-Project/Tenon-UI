<template>
  <article class="agent-call-card" :class="['agent-call-card--'+tone,'is-'+status,accentTone ? 'agent-call-card--accent-'+accentTone : '']">
    <header class="agent-call-card__header">
      <span class="agent-call-card__icon" :class="iconTone ? 'is-'+iconTone : ''"><v-icon :icon="icon" size="17" /></span>
      <h3 :title="name">{{ title }}</h3>
      <div class="agent-call-card__badges">
        <span v-if="riskLevel === 'danger' || riskLevel === 'system'" class="agent-call-card__risk">{{ riskLabel }}</span>
        <span v-if="status === 'running'" class="agent-call-card__spinner" :aria-label="t('agent.assistantUi.toolRunning')" />
        <span class="agent-call-card__status" :class="statusTone ? 'is-'+statusTone : ''">{{ statusLabel }}</span>
        <time v-if="duration">{{ duration }}</time>
      </div>
    </header>
    <div class="agent-call-card__body"><slot /></div>
    <footer v-if="$slots.footer" class="agent-call-card__footer"><slot name="footer" /></footer>
  </article>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
type ToolStatus='idle'|'running'|'completed'|'failed'|'waiting_approval'
type ToolTone='read'|'write'|'danger'|'system'|'failed'
type SemanticTone='success'|'warning'|'error'|'danger'|''
const props=withDefaults(defineProps<{title:string;name:string;icon:string;status:ToolStatus;statusLabel:string;tone:ToolTone;riskLevel?:string;duration?:string;statusTone?:SemanticTone;accentTone?:SemanticTone;iconTone?:SemanticTone}>(),{riskLevel:'',duration:'',statusTone:'',accentTone:'',iconTone:''})
const {t}=useI18n()
const riskLabel=computed(()=>props.riskLevel ? t('agent.assistantUi.risk_'+props.riskLevel) : '')
</script>
<style scoped>
.agent-call-card { --agent-accent:var(--aui-primary,rgb(var(--v-theme-primary))); --agent-accent-soft:var(--aui-muted,rgba(var(--v-theme-on-surface),.04)); --agent-accent-border:var(--aui-border,rgba(var(--v-theme-on-surface),.1)); container-type:inline-size; width:100%; min-width:0; overflow:hidden; border:1px solid var(--agent-accent-border); border-radius:var(--sm-radius-lg,12px); background:var(--aui-background,rgb(var(--v-theme-surface))); color:var(--aui-foreground,rgb(var(--v-theme-on-surface))); font-size:13px; line-height:1.5; }
.agent-call-card--failed,.agent-call-card--accent-error,.agent-call-card--accent-danger { --agent-accent:var(--aui-destructive,#dc2626); }
.agent-call-card--accent-warning { --agent-accent:var(--aui-warning,#d97706); }
.agent-call-card--accent-success { --agent-accent:var(--aui-success,#16a34a); }
.agent-call-card__header { display:flex; align-items:center; gap:10px; min-height:52px; padding:12px 14px; }
.agent-call-card__icon { display:flex; flex-shrink:0; align-items:center; justify-content:center; width:30px; height:30px; border-radius:8px; background:var(--aui-muted,rgba(var(--v-theme-on-surface),.05)); color:var(--aui-muted-foreground,rgba(var(--v-theme-on-surface),.6)); }
.agent-call-card__header h3 { flex:1; min-width:0; overflow:hidden; margin:0; font-size:13px; font-weight:500; line-height:1.5; text-overflow:ellipsis; white-space:nowrap; }
.agent-call-card__badges { display:flex; flex-shrink:0; align-items:center; gap:8px; color:var(--aui-muted-foreground,rgba(var(--v-theme-on-surface),.55)); font-size:10px; }
.agent-call-card__risk { color:var(--aui-destructive,#dc2626); }
.agent-call-card__status { font-family:ui-monospace,monospace; }
.agent-call-card__status.is-success,.agent-call-card__icon.is-success { color:var(--aui-success,#16a34a); }
.agent-call-card__status.is-warning,.agent-call-card__icon.is-warning { color:var(--aui-warning,#d97706); }
.agent-call-card__status.is-error,.agent-call-card__status.is-danger,.agent-call-card__icon.is-error,.agent-call-card__icon.is-danger { color:var(--aui-destructive,#dc2626); }
.agent-call-card__footer { display:flex; flex-wrap:wrap; align-items:center; justify-content:flex-end; gap:8px; padding:10px 14px; border-top:1px solid var(--agent-accent-border); background:transparent; }
.agent-call-card__spinner { width:12px; height:12px; border:1.5px solid var(--agent-accent-border); border-top-color:currentColor; border-radius:50%; animation:aui-tool-card-spin 1s linear infinite; }
@keyframes aui-tool-card-spin { to { transform:rotate(360deg); } }
@media(prefers-reduced-motion:reduce) { .agent-call-card__spinner { animation:none; } }
@container(max-width:440px) { .agent-call-card__header { gap:8px; padding:10px 12px; }.agent-call-card__badges { gap:5px; }.agent-call-card__footer { padding:8px 12px; } }
</style>
