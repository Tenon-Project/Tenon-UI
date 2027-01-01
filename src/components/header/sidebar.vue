<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { listPluginMenuComponents, invalidatePluginComponentsCatalog, pluginI18nRevision, preloadPluginMenuI18n } from "@/scripts/plugins/runtimeLoader"
import { useWebsiteSettingStore } from "@/store/webSiteSetting"
import bus from "vue3-eventbus"
import bus_constant from "@/scripts/constant/bus_constant"
import { hasPermission as canAccess } from "@/shared/session/user"
import { extractPluginRouteParams, resolvePluginRoutePath } from "@/shared/plugin-sdk/routePathMatch"

interface MenuItem {
  key: string
  title: string
  icon: string
  name?: string | null
  path?: string | null
  params?: Record<string, any> | null
  query?: Record<string, any> | null
  permission?: any
  children?: MenuItem[]
  order?: number
}

type SectionMenuItem = MenuItem & { section: string; parent?: string | null }

interface PluginMenuItem {
  plugin_id: string
  plugin_name?: string
  component_name: string
  menu_title: string
  menu_title_key?: string
  menu_icon?: string
  menu_order?: number
  menu_section?: string
  menu_parent?: string
  menu_parent_title?: string
  menu_parent_title_key?: string
  menu_parent_icon?: string
  menu_parent_order?: number | null
  menu_active_route?: string
  route_path?: string
  required_permission?: string
}

const props = defineProps<{
  display: boolean
  mobile?: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'update'): void
}>()

const route = useRoute()
const router = useRouter()
const { t, te } = useI18n()
const webConfigStore = useWebsiteSettingStore()

const open = ref<string[]>([])
const temp = ref<string[]>([])
const pluginMenuItems = ref<PluginMenuItem[]>([])
let pluginMenuUpdateHandler: (() => void) | null = null

const sectionMeta: Record<string, { title?: () => string; order: number }> = {
  main: { title: () => t("navigation.sections.main"), order: 10 },
  training: { title: () => t("navigation.sections.training"), order: 20 },
  operations: { title: () => t("navigation.operations.title"), order: 30 },
  system: { title: () => t("navigation.system.title"), order: 40 },
  other: { title: () => t("navigation.other.title"), order: 50 },
}

const parentMeta: Record<string, { title: () => string; icon: string; order: number }> = {
  "node-manager": {
    title: () => t("navigation.operations.nodeManagement"),
    icon: "mdi-server-network",
    order: 10,
  },
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function pluginMenuSection(item: PluginMenuItem): string {
  const declared = cleanText(item.menu_section)
  return declared && sectionMeta[declared] ? declared : "other"
}

function pluginMenuOrder(value: unknown, fallback = 10): number {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : fallback
}

function pluginMenuTitle(item: PluginMenuItem): string {
  const key = cleanText(item.menu_title_key)
  if (key && te(key)) return t(key)
  return cleanText(item.menu_title) || item.plugin_name || item.plugin_id
}

function pluginMenuParentTitle(item: PluginMenuItem, pluginId: string): string {
  const key = cleanText(item.menu_parent_title_key)
  if (key && te(key)) return t(key)
  return cleanText(item.menu_parent_title) || item.plugin_name || pluginId
}

function pluginMenuParentKey(item: PluginMenuItem, legacyGroupCount: number): string | null {
  const pluginId = cleanText(item.plugin_id)
  const declaredParent = cleanText(item.menu_parent)
  if (declaredParent) return `plugin-${declaredParent}`
  return legacyGroupCount > 1 ? `plugin-${pluginId}` : null
}

function contextualPluginMenuPath(item: PluginMenuItem): string | null {
  const targetPattern = cleanText(item.route_path)
  if (!targetPattern) return null
  if (!targetPattern.includes(':') && !targetPattern.includes('*')) return targetPattern

  const currentComponent = route.meta?.pluginPageComponent
  if (!currentComponent || typeof currentComponent !== 'object' || Array.isArray(currentComponent)) return null
  const currentPattern = cleanText((currentComponent as { route_path?: unknown }).route_path)
  if (!currentPattern) return null
  const currentParams = extractPluginRouteParams(currentPattern, route.path)
  return resolvePluginRoutePath(targetPattern, currentParams)
}

function registerPluginParentMeta(item: PluginMenuItem, parentKey: string): void {
  // 跨插件共用父级（如训练资源管理）时首个声明生效，避免目录顺序不同导致父级标题抖动
  if (parentMeta[parentKey]) return
  const pluginId = cleanText(item.plugin_id)
  parentMeta[parentKey] = {
    title: () => pluginMenuParentTitle(item, pluginId),
    icon: cleanText(item.menu_parent_icon) || item.menu_icon || "mdi-puzzle-outline",
    order: pluginMenuOrder(item.menu_parent_order, pluginMenuOrder(item.menu_order)),
  }
}

function inferSection(menuId: string): string {
  // 兜底推断：宿主模块清单应显式声明 menu.section，仅路由未声明时生效
  if (menuId === "dashboard" || menuId === "screen") return "main"
  if (menuId.startsWith("nodes.") || menuId.startsWith("groups.") || menuId === "web-status") return "operations"
  if (menuId.startsWith("admin.")) return "system"
  return "other"
}

function inferParent(menuId: string): string | null {
  if (menuId.startsWith("nodes.") || menuId.startsWith("groups.")) return "node-manager"
  return null
}

function menuTitle(record: any, menu: any): string {
  const titleKey = menu?.titleKey || record.meta?.titleKey
  if (titleKey && te(titleKey)) return t(titleKey)
  if (menu?.title) return menu.title
  if (record.meta?.title) return record.meta.title
  return String(record.name || record.path)
}

function routeMenuItems(): SectionMenuItem[] {
  return router.getRoutes()
    .map((record: any) => {
      const menu = record.meta?.menu
      if (!menu) return null
      const menuId = String(menu.id || record.name || record.path)
      return {
        key: menuId,
        title: menuTitle(record, menu),
        icon: menu.icon || "mdi-circle-outline",
        name: record.name ? String(record.name) : null,
        path: record.name ? null : record.path,
        permission: record.meta?.permission || menu.permission || null,
        order: Number(menu.order ?? 99),
        section: menu.section || inferSection(menuId),
        parent: menu.parent === undefined ? inferParent(menuId) : menu.parent,
      }
    })
    .filter(Boolean) as SectionMenuItem[]
}

function buildSections(items: SectionMenuItem[]) {
  const sectionMap = new Map<string, { key: string; title?: string; order: number; items: MenuItem[] }>()
  const parentMap = new Map<string, MenuItem>()

  Object.entries(sectionMeta).forEach(([key, meta]) => {
    sectionMap.set(key, { key, title: meta.title?.(), order: meta.order, items: [] })
  })

  items
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .forEach((item) => {
      const sectionKey = item.section || "other"
      const section = sectionMap.get(sectionKey) || sectionMap.get("other")!
      const parentKey = item.parent || null
      if (!parentKey) {
        section.items.push(item)
        return
      }
      const mapKey = `${section.key}:${parentKey}`
      let parent = parentMap.get(mapKey)
      if (!parent) {
        const meta = parentMeta[parentKey]
        parent = {
          key: mapKey,
          title: meta?.title?.() || parentKey,
          icon: meta?.icon || "mdi-folder-outline",
          order: meta?.order || 99,
          children: [],
        }
        parentMap.set(mapKey, parent)
        section.items.push(parent)
      }
      parent.children?.push(item)
    })

  sectionMap.forEach((section) => {
    section.items.sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    section.items.forEach(item => item.children?.sort((a, b) => (a.order ?? 99) - (b.order ?? 99)))
  })

  return [...sectionMap.values()]
    .sort((a, b) => a.order - b.order)
    .map((section) => ({ ...section, items: visibleItems(section.items) }))
    .filter((section) => section.items.length > 0)
}

const menuSections = computed(() => {
  // 插件语言包在插件页面加载时才合并进 i18n；以合并版本号为依赖，
  // 保证合并完成后 menu_title_key / menu_parent_title_key 声明的菜单项能重算为已翻译标题。
  void pluginI18nRevision.value
  const items = routeMenuItems()
  const normalizedPluginItems = pluginMenuItems.value

  const seenPluginKeys = new Set<string>()
  const seenPluginPaths = new Set<string>()
  const dedupedPluginItems: PluginMenuItem[] = []
  for (const item of normalizedPluginItems) {
    const pluginId = cleanText(item.plugin_id)
    const componentKey = `${pluginId}:${cleanText(item.component_name)}`
    const routeKey = cleanText(item.route_path)
    if (seenPluginKeys.has(componentKey)) continue
    if (routeKey && seenPluginPaths.has(`${pluginMenuSection(item)}:${cleanText(item.menu_parent)}:${routeKey}`)) continue
    seenPluginKeys.add(componentKey)
    if (routeKey) {
      seenPluginPaths.add(`${pluginMenuSection(item)}:${cleanText(item.menu_parent)}:${routeKey}`)
    }
    dedupedPluginItems.push(item)
  }

  const legacyPluginCounts = new Map<string, number>()
  for (const item of dedupedPluginItems) {
    if (cleanText(item.menu_parent)) continue
    const pluginId = cleanText(item.plugin_id)
    legacyPluginCounts.set(pluginId, (legacyPluginCounts.get(pluginId) || 0) + 1)
  }

  for (const item of dedupedPluginItems) {
    const pluginId = cleanText(item.plugin_id)
    const resolvedPath = contextualPluginMenuPath(item)
    if (item.route_path && !resolvedPath) continue
    const legacyGroupCount = legacyPluginCounts.get(pluginId) || 0
    const parentKey = pluginMenuParentKey(item, legacyGroupCount)
    if (parentKey) registerPluginParentMeta(item, parentKey)
    items.push({
      key: `plugin-${pluginId}-${item.component_name}`,
      title: pluginMenuTitle(item),
      icon: item.menu_icon || "mdi-puzzle-outline",
      name: item.route_path ? null : "pluginPage",
      path: resolvedPath,
      params: item.route_path ? null : { pluginId },
      permission: item.required_permission || null,
      section: pluginMenuSection(item),
      parent: parentKey,
      order: pluginMenuOrder(item.menu_order),
    } as SectionMenuItem)
  }

  return buildSections(items)
})

const railMenuSections = computed(() =>
  menuSections.value
    .map((section) => ({
      ...section,
      items: section.items
        .map((item) => {
          if (!item.children) return item
          if (item.children.length <= 1) {
            const onlyChild = item.children[0]
            return onlyChild ? { ...onlyChild, key: `${item.key}-single`, icon: onlyChild.icon || item.icon } : null
          }
          return item
        })
        .filter(Boolean) as MenuItem[]
    }))
    .filter((section) => section.items.length > 0)
)

const mobileDrawerOpen = computed({
  get: () => props.display,
  set: (value: boolean) => {
    if (!value) emit("close")
    else emit("update")
  }
})

function hasPermission(permission: any): boolean {
  return canAccess(permission as any, route)
}

function visibleItems(items: MenuItem[]): MenuItem[] {
  return items
    .map((item) => {
      if (!hasPermission(item.permission)) return null
      if (!item.children) return item
      const children = visibleItems(item.children)
      return children.length > 0 ? { ...item, children } : null
    })
    .filter(Boolean) as MenuItem[]
}

function routeTarget(item: MenuItem) {
  if (item.path) return { path: item.path }
  const target: any = { name: item.name }
  if (item.params) target.params = item.params
  if (item.query) target.query = item.query
  return target
}

function collectLeafItems(items: MenuItem[]): MenuItem[] {
  const leaves: MenuItem[] = []
  for (const item of items) {
    if (item.children && item.children.length > 0) {
      leaves.push(...collectLeafItems(item.children))
    } else {
      leaves.push(item)
    }
  }
  return leaves
}

function matchesNamedRoute(item: MenuItem): boolean {
  if (!item.name || route.name !== item.name) return false
  if (item.params) {
    return Object.entries(item.params).every(([key, value]) => String(route.params?.[key]) === String(value))
  }
  return true
}

function resolvedPluginActiveRoute(): string {
  const pluginMeta = route.meta?.pluginPageComponent as { menu_active_route?: unknown; menuActiveRoute?: unknown } | undefined
  return cleanText(pluginMeta?.menu_active_route) || cleanText(pluginMeta?.menuActiveRoute)
}

const activeLeafKey = computed<string | null>(() => {
  const currentPath = cleanText(route.path)
  const leaves = menuSections.value.flatMap(section => collectLeafItems(section.items))

  for (const leaf of leaves) {
    if (leaf.path ? currentPath === leaf.path : matchesNamedRoute(leaf)) {
      return leaf.key || leaf.path || leaf.name || null
    }
  }

  const declaredActiveRoute = resolvedPluginActiveRoute()
  if (declaredActiveRoute) {
    const declaredLeaf = leaves.find(leaf => leaf.path && leaf.path === declaredActiveRoute)
    if (declaredLeaf) return declaredLeaf.key || declaredLeaf.path || declaredLeaf.name || null
  }

  let bestPrefixMatch: { key: string; length: number } | null = null
  for (const leaf of leaves) {
    if (!leaf.path) continue
    if (currentPath.startsWith(`${leaf.path}/`) && (!bestPrefixMatch || leaf.path.length > bestPrefixMatch.length)) {
      const key = leaf.key || leaf.path || leaf.name || ''
      if (key) bestPrefixMatch = { key, length: leaf.path.length }
    }
  }
  return bestPrefixMatch ? bestPrefixMatch.key : null
})

function isRouteActive(item: MenuItem | null): boolean {
  if (!item) return false
  if (item.children?.some((child) => isRouteActive(child))) return true
  const itemKey = item.key || item.path || item.name || null
  if (activeLeafKey.value !== null) {
    return itemKey === activeLeafKey.value
  }
  if (item.path) return route.path === item.path
  return matchesNamedRoute(item)
}

function syncActiveGroupOpen(): void {
  if (props.display) return
  for (const section of menuSections.value) {
    for (const item of section.items) {
      if (item.children?.length && item.children.some(child => isRouteActive(child)) && !open.value.includes(item.key)) {
        open.value = [...open.value, item.key]
      }
    }
  }
}

function listItemClass(isChild = false) {
  return ["custom-list-item", { list_group_item: isChild, "pl-8": isChild && !props.display }]
}

function handleDisplayChange(collapsed: boolean) {
  if (collapsed) {
    temp.value = [...open.value]
    open.value = []
    return
  }
  open.value = [...temp.value]
  temp.value = []
}

async function loadPluginMenuItems() {
  if (!webConfigStore.serverConfig?.installed) {
    pluginMenuItems.value = []
    return
  }
  try {
    // 走共享清单缓存，避免 sidebar / global / app_bar 各自发起 GET /api/plugins/components
    pluginMenuItems.value = await listPluginMenuComponents() as PluginMenuItem[]
    // 声明了 menu_title_key 的插件无需进入页面即可获得已翻译菜单标题；
    // 合并完成后 pluginI18nRevision 递增，menuSections 会自动重算。
    void preloadPluginMenuI18n(pluginMenuItems.value).catch(() => {})
  } catch (e) {
    pluginMenuItems.value = []
  }
}

onMounted(() => {
  loadPluginMenuItems()
  pluginMenuUpdateHandler = () => { invalidatePluginComponentsCatalog(); loadPluginMenuItems() }
  bus.on(bus_constant.UPDATE_PLUGIN_MENU, pluginMenuUpdateHandler)
})

onBeforeUnmount(() => {
  if (pluginMenuUpdateHandler) bus.off(bus_constant.UPDATE_PLUGIN_MENU, pluginMenuUpdateHandler)
})

watch(() => webConfigStore.serverConfig?.installed, (installed) => {
  if (installed) loadPluginMenuItems()
})

watch(() => props.display, (val) => {
  if (props.mobile) return
  handleDisplayChange(val)
  if (!val) syncActiveGroupOpen()
})

watch([activeLeafKey, menuSections], () => {
  syncActiveGroupOpen()
}, { immediate: true })
</script>

<template>
  <v-navigation-drawer
    :class="[
      'sidebar',
      'custom-drawer',
      {
        'is-rail': !mobile && display,
        'is-mobile': mobile
      }
    ]"
    :model-value="mobile ? mobileDrawerOpen : true"
    :width="mobile ? 300 : (display ? 72 : 300)"
    disable-route-watcher
    disable-resize-watcher
    :permanent="!mobile"
    :temporary="mobile"
    :scrim="mobile"
    @update:model-value="value => { if (mobile && !value) $emit('close') }"
  >
    <div v-if="!mobile && display" class="rail-nav" :aria-label="$t('navigation.ariaLabel')">
      <template
        v-for="(section, sectionIndex) in railMenuSections"
        :key="section.key"
      >
        <v-divider v-if="sectionIndex > 0" class="rail-divider" />
        <template
          v-for="(item, itemIndex) in section.items"
          :key="item.key || item.name || itemIndex"
        >
          <v-menu
            v-if="item.children && item.children.length > 1"
            location="end"
            open-on-hover
            :open-delay="80"
            :close-delay="120"
            offset="8"
          >
            <template #activator="{ props }">
              <v-btn
                v-bind="props"
                :aria-label="item.title"
                :class="[
                  'rail-nav-button',
                  { 'rail-nav-button--active': isRouteActive(item) }
                ]"
                icon
                variant="text"
              >
                <v-icon :icon="item.icon" />
              </v-btn>
            </template>
            <v-card class="rail-menu-card" elevation="6">
              <v-list density="compact" nav class="rail-menu-list">
                <v-list-subheader>{{ item.title }}</v-list-subheader>
                <v-list-item
                  v-for="child in item.children"
                  :key="child.key || child.name || child.path || ''"
                  :to="routeTarget(child)"
                  :title="child.title"
                  :prepend-icon="child.icon"
                  :active="isRouteActive(child)"
                  class="rail-menu-item"
                  color="primary"
                  rounded="lg"
                />
              </v-list>
            </v-card>
          </v-menu>
          <v-tooltip
            v-else
            :text="item.title"
            location="end"
          >
            <template #activator="{ props }">
              <v-btn
                v-bind="props"
                :to="routeTarget(item)"
                :aria-label="item.title"
                :class="[
                  'rail-nav-button',
                  { 'rail-nav-button--active': isRouteActive(item) }
                ]"
                icon
                variant="text"
              >
                <v-icon :icon="item.icon" />
              </v-btn>
            </template>
          </v-tooltip>
        </template>
      </template>
    </div>

    <v-list
      v-else
      density="comfortable"
      nav
      class="sidebar-list"
      v-model:opened="open"
    >
      <template
        v-for="(section, sectionIndex) in menuSections"
        :key="section.key"
      >
        <v-divider v-if="sectionIndex > 0" class="my-2 opacity-20" />
        <v-list-subheader
          v-if="section.title"
          class="sidebar-subtitle text-uppercase font-weight-bold"
        >
          <span class="text-caption">{{ section.title }}</span>
        </v-list-subheader>

        <template
          v-for="(item, itemIndex) in section.items"
          :key="item.key || item.name || itemIndex"
        >
          <v-list-group
            v-if="item.children && item.children.length > 0"
            :value="item.key"
          >
            <template #activator="{ props }">
              <v-list-item
                v-bind="props"
                :title="item.title"
                :prepend-icon="item.icon"
                :class="listItemClass()"
                :active="isRouteActive(item)"
                color="primary"
                rounded="lg"
              />
            </template>
            <v-list-item
              v-for="child in item.children"
              :key="child.key || child.name || child.path || ''"
              :to="routeTarget(child)"
              :title="child.title"
              :prepend-icon="child.icon"
              :class="listItemClass(true)"
              :active="isRouteActive(child)"
              density="comfortable"
              color="primary"
              rounded="lg"
              @click="mobile && $emit('close')"
            />
          </v-list-group>

          <v-list-item
            v-else
            :to="routeTarget(item)"
            :title="item.title"
            :prepend-icon="item.icon"
            :class="listItemClass()"
            :active="isRouteActive(item)"
            color="primary"
            rounded="lg"
            @click="mobile && $emit('close')"
          />
        </template>
      </template>
    </v-list>
  </v-navigation-drawer>
</template>

<style scoped>
.custom-drawer {
  background-color: rgb(var(--v-theme-surface));
  border-right: 1px solid rgba(var(--v-border-color), 0.12) !important;
  box-shadow: none;
  transition: none !important;
}

.custom-drawer :deep(.v-navigation-drawer__content) {
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-width: none;
}

.custom-drawer :deep(.v-navigation-drawer__content::-webkit-scrollbar) {
  display: none;
}

.sidebar-list {
  width: 300px;
  min-width: 300px;
  padding: 10px 12px;
  overflow: visible;
}

.custom-drawer.is-mobile .sidebar-list {
  width: 100%;
  min-width: 0;
}

.custom-list-item {
  width: 276px;
  max-width: 276px;
  min-height: 40px;
  margin-bottom: 4px;
  border-radius: 8px !important;
  color: rgba(var(--v-theme-on-surface), 0.76) !important;
  white-space: nowrap;
  --v-activated-opacity: 0;
  --v-hover-opacity: 0;
}

.custom-drawer.is-mobile .custom-list-item {
  width: 276px;
  max-width: 100%;
}

.custom-list-item :deep(.v-list-item__overlay) {
  opacity: 0 !important;
}

.custom-list-item :deep(.v-list-item__prepend),
.custom-list-item :deep(.v-list-item-title),
.custom-list-item :deep(.v-list-item__append),
.sidebar-subtitle {
  transition: none;
}

.custom-list-item :deep(.v-list-item__prepend) {
  width: 48px;
  min-width: 48px;
  justify-content: center;
}

.custom-list-item :deep(.v-list-item__prepend > .v-icon) {
  margin-inline-end: 0;
}

.custom-list-item:hover {
  background-color: rgba(var(--v-theme-on-surface), 0.06) !important;
  color: rgb(var(--v-theme-on-surface)) !important;
}

.custom-list-item.v-list-item--active,
.custom-list-item.v-list-item--active:hover {
  background: rgba(var(--v-theme-primary), 0.14) !important;
  color: rgb(var(--v-theme-primary)) !important;
  font-weight: 500;
}

.custom-list-item.v-list-item--active::before {
  display: none;
}

.rail-nav {
  width: 72px;
  padding: 10px 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.rail-nav-button {
  width: 44px;
  height: 40px;
  border-radius: 8px;
  color: rgba(var(--v-theme-on-surface), 0.72);
}

.rail-nav-button:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
  color: rgb(var(--v-theme-on-surface));
}

.rail-nav-button--active,
.rail-nav-button--active:hover {
  background: rgba(var(--v-theme-primary), 0.16);
  color: rgb(var(--v-theme-primary));
  box-shadow: inset 0 0 0 1px rgba(var(--v-theme-primary), 0.18);
}

.rail-divider {
  width: 36px;
  margin: 8px 0;
  opacity: 0.22;
}

.rail-menu-card {
  width: 218px;
  border: 1px solid rgba(var(--v-border-color), 0.18);
  border-radius: 8px !important;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
}

.rail-menu-list {
  padding: 6px;
}

.rail-menu-item {
  border-radius: 8px !important;
}

.sidebar-subtitle {
  height: 32px;
  min-height: 32px;
  padding-left: 8px;
  color: rgba(var(--v-theme-on-surface), 0.48) !important;
  letter-spacing: 0;
}

</style>
