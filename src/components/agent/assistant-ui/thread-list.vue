<script setup lang="ts">
import { useI18n } from "vue-i18n";
const { t } = useI18n();
import { useTheme } from "vuetify";
const theme = useTheme();
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import {
  AuiIf,
  ThreadListItemByIndexProvider,
  ThreadListItemPrimitiveRoot,
  ThreadListItemPrimitiveTitle,
  ThreadListItemPrimitiveTrigger,
  ThreadListPrimitiveNew,
  ThreadListPrimitiveRoot,
  useAuiState,
} from "@assistant-ui/vue";
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from "reka-ui";
import {
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
} from "@/components/agent/assistant-ui/icons";
import { useThreadSearch } from '@/views/agent/assistant/useThreadSearch';
import {useUserStore} from '@/store/userInfo';
import type { AgentSearchHit } from '@/views/agent/types/api';
import type {SessionMenuRequest} from '@/views/agent/types/sessionActions';
import SessionContextMenu from '@/components/agent/assistant-ui/session-context-menu.vue';
import SessionMenuItems from '@/components/agent/assistant-ui/session-menu-items.vue';
const props=defineProps<{searchApi?:(query:string)=>Promise<AgentSearchHit[]>;actionsDisabled?:boolean;hasMore?:boolean;loadingMore?:boolean}>();
const emit=defineEmits<{select:[id:string];action:[request:SessionMenuRequest];'load-more':[]}>();

const dateGroupLabel = (
  date: Date | undefined,
  startOfToday: number,
  startOfYesterday: number,
) => {
  if (!date || date.getTime() >= startOfToday) return t('agent.assistantUi.today');
  if (date.getTime() >= startOfYesterday) return t('agent.assistantUi.yesterday');
  return t('agent.assistantUi.earlier');
};

const search = ref("");
const remote=useThreadSearch(search,(value)=>props.searchApi ? props.searchApi(value) : Promise.resolve([]),computed(()=>useUserStore().id));
const regularIds = useAuiState((s) => s.threads.threadIds);
const archivedIds = useAuiState((s) => s.threads.archivedThreadIds);
const archivedView=ref(false);
const hasThreads=computed(()=>regularIds.value.length+archivedIds.value.length>0);
const threadIds=computed(()=>archivedView.value ? archivedIds.value:regularIds.value);
const threadItems = useAuiState((s) => s.threads.threadItems)
/** 菜单只使用官方运行时提供的持久会话标识。 */
function threadMeta(index:number):{id:string;pinned:boolean;archived:boolean;running:boolean} {
  const id=threadIds.value[index] || '';
  const item=threadItems.value.find(item=>item.id===id);
  const custom=item?.custom as {pinned?:boolean;running?:boolean} | undefined;
  return {id:item?.remoteId || id,pinned:Boolean(custom?.pinned),archived:archivedView.value,running:Boolean(custom?.running)};
}

/**
 * 判断某个下标的会话是否正在运行。
 *
 * 运行状态由宿主通过 thread 的 `custom.running` 透传（服务端快照与实时
 * 事件共同维护），这里只做读取，不另建状态。
 *
 * @param index 分组内的会话下标。
 * @returns 是否正在运行。
 */
const threadRunning = (index: number): boolean => {
  const id = threadIds.value[index]
  if (!id) return false
  const item = threadItems.value.find((entry) => entry.id === id)
  return Boolean((item?.custom as { running?: boolean } | undefined)?.running)
}
const startOfToday = ref<number | undefined>(undefined);
let rollover: ReturnType<typeof setTimeout> | undefined;
const scheduleNextDay = () => {
  const now = new Date();
  startOfToday.value = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  rollover = setTimeout(
    scheduleNextDay,
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() -
      now.getTime(),
  );
};
onMounted(scheduleNextDay);
onBeforeUnmount(() => clearTimeout(rollover));
const query = computed(() =>
  (hasThreads.value ? search.value : "").trim().toLowerCase(),
);

const threadListGroups = computed(() => {
  const itemsById = new Map(threadItems.value.map((item) => [item.id, item]));
  const dates = threadIds.value.map((id) => itemsById.get(id)?.lastMessageAt);
  const filteredIndices = threadIds.value
    .map((id, index) => ({ id, index }))
    .filter(
      ({ id }) =>
        !query.value ||
        (itemsById.get(id)?.title || t('agent.assistantUi.newThread'))
          .toLowerCase()
          .includes(query.value),
    )
    .map(({ index }) => index);

  if (
    startOfToday.value === undefined ||
    !filteredIndices.some((index) => dates[index]) && !filteredIndices.some(index=>threadMeta(index).pinned)
  ) {
    return { filteredIndices, groups: null };
  }

  const today=startOfToday.value ?? Date.now();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const startOfYesterday = yesterday.getTime();
  const time = (index: number) =>
    dates[index]?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const sorted = [...filteredIndices].sort((a,b)=>Number(threadMeta(b).pinned)-Number(threadMeta(a).pinned) || time(b)-time(a));
  const groups: { label: string; indices: number[] }[] = [];

  for (const index of sorted) {
    const label = threadMeta(index).pinned ? t('agent.sessions.pinned'):dateGroupLabel(
      dates[index],
      today,
      startOfYesterday,
    );
    const lastGroup = groups[groups.length - 1];

    if (lastGroup?.label === label) {
      lastGroup.indices.push(index);
    } else {
      groups.push({ label, indices: [index] });
    }
  }

  return { filteredIndices, groups };
});

const visibleThreadGroups = computed(
  () =>
    threadListGroups.value.groups ?? [
      { label: undefined, indices: threadListGroups.value.filteredIndices },
    ],
);
</script>

<template>
  <ThreadListPrimitiveRoot
    data-slot="aui_thread-list-root"
    class="aui:flex aui:flex-col aui:gap-0.5"
  >
    <ThreadListPrimitiveNew
      data-slot="aui_thread-list-new"
      class="aui:hover:bg-muted aui:data-active:bg-muted aui:flex aui:h-8 aui:justify-start aui:gap-2 aui:rounded-md aui:px-2.5 aui:text-sm aui:font-normal"
    >
      <PlusIcon data-slot="aui_thread-list-new-icon" class="aui:size-4 aui:shrink-0" />
      <span data-slot="aui_thread-list-new-label" class="aui:whitespace-nowrap">
        {{ t('agent.assistantUi.newThread') }}
      </span>
    </ThreadListPrimitiveNew>
    <div v-if="hasThreads" class="aui-thread-list-tabs" role="tablist" :aria-label="t('agent.sessions.listScope')"><button role="tab" :aria-selected="!archivedView" @click="archivedView=false;search=''">{{ t('agent.sessions.conversations') }}</button><button role="tab" :aria-selected="archivedView" @click="archivedView=true;search=''">{{ t('agent.sessions.archived') }}</button></div>
    <div role="search"
      data-slot="aui_thread-list-search"
      class="aui:relative aui:px-0.5 aui:py-1"
    >
      <SearchIcon
        data-slot="aui_thread-list-search-icon"
        class="aui:text-muted-foreground aui:pointer-events-none aui:absolute aui:start-3 aui:top-1/2 aui:size-4 aui:-translate-y-1/2"
      />
      <input
        v-model="search"
        type="search"
        name="thread-search"
        autocapitalize="none"
        autocorrect="off"
        :spellcheck="false"
        :aria-label="t('agent.assistantUi.searchThreads')"
        :placeholder="t('agent.assistantUi.searchThreads')"
        class="aui:placeholder:text-muted-foreground aui:focus-visible:border-ring aui:focus-visible:ring-ring/50 aui:disabled:bg-input/50 aui:aria-invalid:border-destructive aui:aria-invalid:ring-destructive/20 aui:dark:disabled:bg-input/80 aui:dark:aria-invalid:border-destructive/50 aui:dark:aria-invalid:ring-destructive/40 aui:bg-muted/60 aui:focus-visible:bg-background aui:h-8 aui:w-full aui:min-w-0 aui:rounded-lg aui:border aui:border-transparent aui:px-3 aui:py-1 aui:ps-8 aui:text-sm aui:transition-colors aui:outline-none aui:focus-visible:ring-1 aui:disabled:pointer-events-none aui:disabled:cursor-not-allowed aui:disabled:opacity-50 aui:aria-invalid:ring-1"
      />
    </div>
    <div data-slot="aui_thread-list-items" class="aui:flex aui:flex-col aui:gap-0.5">
      <AuiIf :condition="(s) => s.threads.isLoading">
        <div
          role="status"
          :aria-label="t('agent.assistantUi.loading')"
          class="aui:flex aui:flex-col aui:gap-0.5"
        >
          <div
            v-for="index in 5"
            :key="index"
            aria-hidden="true"
            data-slot="aui_thread-list-skeleton-wrapper"
            class="aui:flex aui:h-8 aui:items-center aui:px-2.5"
          >
            <div
              data-slot="aui_thread-list-skeleton"
              class="aui:bg-accent aui:h-3.5 aui:w-full aui:animate-pulse aui:rounded-md"
            />
          </div>
        </div>
      </AuiIf>
      <AuiIf :condition="(s) => !s.threads.isLoading">
        <div v-if="search.trim() && searchApi" class="aui-thread-search" :aria-busy="remote.loading.value">
          <p v-if="remote.loading.value" role="status">{{ t('agent.assistantUi.searching') }}</p>
          <p v-else-if="remote.failed.value" role="alert">{{ t('agent.assistantUi.searchFailed') }} <button type="button" class="aui-text-button" @click="remote.retry">{{ t('agent.assistantUi.retryLoad') }}</button></p>
          <p v-else-if="!remote.results.value.length" role="status">{{ t('agent.assistantUi.noThreads') }}</p>
          <SessionContextMenu v-for="hit in remote.results.value" :key="hit.session_id+':'+hit.message_id+':'+hit.match_type" :id="hit.session_id" :pinned="hit.pinned" :archived="hit.state==='archived'" :disabled="actionsDisabled" @action="emit('action',$event)"><button type="button" class="aui-thread-search__hit" @click="emit('select',hit.session_id)"><strong>{{ hit.session_title || t('agent.assistantUi.newThread') }}</strong><span v-if="hit.state==='archived'">{{ t('agent.sessions.archived') }}</span><span v-if="hit.match_type === 'content'">{{ hit.snippet }}</span></button></SessionContextMenu>
        </div>
        <template v-else>
        <div
          v-if="query && threadListGroups.filteredIndices.length === 0"
          data-slot="aui_thread-list-empty"
          class="aui:text-muted-foreground aui:px-2.5 aui:py-4 aui:text-sm"
        >
          {{ t('agent.assistantUi.noThreads') }}
        </div>
        <template v-else>
          <template v-for="group in visibleThreadGroups" :key="group.label">
            <div
              v-if="group.label"
              data-slot="aui_thread-list-group-label"
              class="aui:text-muted-foreground aui:px-2.5 aui:pt-3 aui:pb-1 aui:text-xs aui:font-medium"
            >
              {{ group.label }}
            </div>
            <ThreadListItemByIndexProvider
              v-for="index in group.indices"
              :key="threadIds[index]"
              :index="index"
              :archived="archivedView"
            >
              <SessionContextMenu v-bind="threadMeta(index)" :disabled="actionsDisabled" @action="emit('action',$event)">
              <ThreadListItemPrimitiveRoot
                data-slot="aui_thread-list-item"
                class="aui:group aui:hover:bg-muted aui:focus-visible:bg-muted aui:data-active:bg-muted aui:has-focus-visible:bg-muted aui:has-data-[state=open]:bg-muted aui:relative aui:flex aui:h-8 aui:items-center aui:rounded-md aui:transition-colors aui:focus-visible:outline-none"
              >
                <ThreadListItemPrimitiveTrigger
                  data-slot="aui_thread-list-item-trigger"
                  class="aui:focus-visible:ring-ring/50 aui:flex aui:h-full aui:min-w-0 aui:flex-1 aui:items-center aui:rounded-md aui:px-2.5 aui:text-start aui:text-sm aui:outline-none aui:group-hover:pe-9 aui:group-has-focus-visible:pe-9 aui:group-has-data-[state=open]:pe-9 aui:group-data-active:pe-9 aui:focus-visible:ring-1"
                >
                  <span
                    data-slot="aui_thread-list-item-title"
                    class="aui:min-w-0 aui:flex-1 aui:truncate"
                  >
                    <ThreadListItemPrimitiveTitle :fallback="t('agent.assistantUi.newThread')" />
                  </span>
                  <!-- 运行中指示：数据来自宿主透传的 custom.running（服务端
                       权威快照 + 实时事件共同维护）。仅作为状态提示，不拦截
                       点击，因此用 aria-hidden 的纯装饰元素。 -->
                  <span
                    v-if="threadRunning(index)"
                    data-slot="aui_thread-list-item-running"
                    class="aui:bg-primary aui:ms-1.5 aui:size-1.5 aui:shrink-0 aui:animate-pulse aui:rounded-full"
                    :title="t('agent.workspace.sidebar.running')"
                    aria-hidden="true"
                  />
                </ThreadListItemPrimitiveTrigger>
                <DropdownMenuRoot>
                  <DropdownMenuTrigger
                    data-slot="aui_thread-list-item-more"
                    class="aui:data-[state=open]:bg-accent aui:focus-visible:ring-ring/50 aui:absolute aui:end-1.5 aui:top-1/2 aui:flex aui:size-6 aui:-translate-y-1/2 aui:items-center aui:justify-center aui:rounded-md aui:p-0 aui:opacity-0 aui:outline-none aui:group-hover:opacity-100 aui:group-has-focus-visible:opacity-100 aui:group-data-active:opacity-100 aui:focus-visible:ring-1 aui:data-[state=open]:opacity-100"
                    :aria-label="t('agent.assistantUi.more')"
                  >
                    <MoreHorizontalIcon class="aui:size-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuPortal>
                    <DropdownMenuContent
                      side="right"
                      align="start"
                      :side-offset="6"
                      data-slot="aui_thread-list-item-more-content"
                      :class="{ 'aui-dark':theme.current.value.dark }"
                      class="aui-portal aui-session-menu-content aui:bg-popover aui:text-popover-foreground aui:data-[state=open]:fade-in-0 aui:data-[state=open]:zoom-in-95 aui:data-[state=open]:animate-in aui:data-[state=closed]:fade-out-0 aui:data-[state=closed]:zoom-out-95 aui:data-[state=closed]:animate-out aui:data-[side=bottom]:slide-in-from-top-2 aui:data-[side=left]:slide-in-from-right-2 aui:data-[side=right]:slide-in-from-left-2 aui:data-[side=top]:slide-in-from-bottom-2 aui:min-w-32 aui:overflow-hidden aui:rounded-xl aui:border aui:p-1.5"
                    >
                      <SessionMenuItems v-bind="threadMeta(index)" :disabled="actionsDisabled" @action="emit('action',$event)" />
                    </DropdownMenuContent>
                  </DropdownMenuPortal>
                </DropdownMenuRoot>
              </ThreadListItemPrimitiveRoot>
              </SessionContextMenu>
            </ThreadListItemByIndexProvider>
          </template>
        </template>
        </template>
      </AuiIf>
      <button v-if="hasMore" type="button" class="aui-text-button aui-session-load-more" :disabled="loadingMore" @click="emit('load-more')">{{ t(loadingMore ? 'agent.assistantUi.loading':'agent.sessions.loadMore') }}</button>
    </div>
  </ThreadListPrimitiveRoot>
</template>

<style scoped>
.aui-thread-list-tabs { display:flex; gap:4px; padding:6px 2px; }.aui-thread-list-tabs button { flex:1; padding:5px 8px; border-radius:6px; color:var(--aui-muted-foreground); font-size:12px; }.aui-thread-list-tabs button[aria-selected=true] { background:var(--aui-muted); color:var(--aui-foreground); }.aui-session-load-more { width:100%; margin-top:8px; }
.aui-thread-search { display:grid; gap:4px; padding-block:8px; }
.aui-thread-search > p { padding:8px; color:var(--aui-muted-foreground); font-size:12px; }
.aui-thread-search__hit { display:grid; gap:4px; min-width:0; padding:9px 10px; border-radius:8px; text-align:start; }
.aui-thread-search__hit:hover,.aui-thread-search__hit:focus-visible { background:var(--aui-muted); }
.aui-thread-search__hit:focus-visible { outline:2px solid var(--aui-ring); outline-offset:-2px; }
.aui-thread-search__hit strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:13px; font-weight:500; }
.aui-thread-search__hit span { display:-webkit-box; overflow:hidden; -webkit-line-clamp:2; -webkit-box-orient:vertical; color:var(--aui-muted-foreground); font-size:11px; overflow-wrap:anywhere; }
</style>

