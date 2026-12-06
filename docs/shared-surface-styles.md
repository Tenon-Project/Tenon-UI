# 共用详情与列表样式

`src/styles/surfaces.scss` 由 SPA 入口加载，宿主页面和动态插件页面均可直接使用。
类名只定义布局与主题，不包含路由、权限、API、业务状态或按钮文案。

| 类名 | 用途 |
| --- | --- |
| `sm-page-header` / `__row` / `__identity` / `__title` | 页头、标题与控件对齐，长名称可收缩 |
| `sm-page-header__meta` / `__summary` / `__tools` / `__primary` | 元信息、说明、小图标工具及独立主操作区域；手机主操作全宽 |
| `sm-detail-panel` | 无嵌套卡片边框的详情表面，继承当前 Vuetify surface/on-surface |
| `sm-detail-panel__header` | 标题栏、统一留白与下边框 |
| `sm-detail-panel__heading` | 图标与标题组合，长标题可收缩换行 |
| `sm-detail-panel__title` | 标题排版边界；字号沿用 Vuetify typography |
| `sm-detail-panel__tools` | 右上角关闭、刷新等图标控件 |
| `sm-detail-panel__body` | 统一内容留白 |
| `sm-row-actions` | 常用图标和更多菜单的行内操作区 |
| `sm-row-actions--start` | 卡片操作区左对齐 |
| `sm-list-table` | 表头不拆字、单元格居中和表内横向滚动 |
| `sm-list-table--pinned-actions` | 平板/桌面表格最后一列固定在右侧，工具不会被局部横滚裁切；继承主题底色 |
| `sm-expand-content` | Vuetify ExpandTransition的300ms内容过渡，遵循减少动态效果设置 |
| `sm-expand-content--measured` | 内容高度变化的300ms过渡，适用于异步加载内容；仅裁切过渡内容 |
| `sm-bottom-sheet` | 底部浮层容器，统一全宽、固定标题栏与顶部握柄 |
| `sm-bottom-sheet__surface` | 底部内容表面，统一圆角、最大高度、滚动与安全区 |

`--sm-detail-padding` 默认 `20px`，同时控制标题与内容的留白；
`--sm-control-hit-size` 默认 `44px`。覆盖这两个 CSS 变量即可统一调整使用这些类的界面。
`--sm-sheet-height` 默认 `min(86dvh, 760px)`，`--sm-sheet-radius` 默认 `24px`。
BottomSheet 使用 `sm-bottom-sheet`，内容表面使用 `sm-bottom-sheet__surface`。
标题和正文分别使用 `sm-detail-panel__header` 与 `sm-detail-panel__body`；标题不滚动，正文单独滚动并保留底部安全区。
`@tenon/plugin-ui` 导出 `PluginSheetHandle` 和 `PluginExpandableTitle`。
握柄的 `close` 事件交给页面原关闭链路；取消、短拖和上拖恢复位置。标题通过 `collapsible` 控制单行省略与点击展开，文案由插件翻译后传入。

插件保留自己的数据加载、字段、状态、操作、权限、确认、i18n、列宽和响应式结构。
不要为采用这些样式增加原本不存在的删除、更多菜单或资源操作，也不要覆盖全部 `.v-card`。

```vue
<section class="sm-detail-panel">
  <header class="sm-detail-panel__header">
    <div class="sm-detail-panel__heading">
      <h2 class="sm-detail-panel__title text-h6">{{ title }}</h2>
    </div>
    <div class="sm-detail-panel__tools">
      <v-btn icon="mdi-close" :aria-label="closeLabel" @click="emit('close')" />
    </div>
  </header>
  <div class="sm-detail-panel__body"><slot /></div>
</section>
```
