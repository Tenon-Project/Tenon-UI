import axios from '@/shared/api/http'

export type MessageLevel = 'info' | 'success' | 'warning' | 'error'
export type MessageFilterMethod = 'all' | 'unread' | 'starred' | 'read'
export type MessageBatchAction = 'mark_read' | 'mark_unread' | 'star' | 'unstar' | 'delete'

export interface MessageCategoryMeta {
  id: string
  ownerType: 'module' | 'plugin' | 'builtin'
  ownerId: string
  label: string
  labelKey: string
  description: string
  descriptionKey: string
  icon: string
  color: string
  order: number
  allowAdminCompose: boolean
}

export interface MessageLevelMeta {
  id: MessageLevel
  labelKey: string
  color: string
  icon: string
}

export interface MessageChannelOption {
  title: string
  label: string
  value: string
  plugin_id: string
  description: string
  enabled: boolean
  configured: boolean
  icon: string
  requires_phone?: boolean
  disabled?: boolean
  disabled_reason?: string
}

export interface MessageMetaResponse {
  categories: MessageCategoryMeta[]
  levels: MessageLevelMeta[]
  channels: MessageChannelOption[]
  phoneBindingEnabled: boolean
  canSend: boolean
  canManageTemplates: boolean
}

export interface PluginNoticePresentation {
  body: string
  icon: string
  facts: { labels: Record<string, string>; value: string }[]
}

export interface MessageItem {
  id: number
  title: string
  content: string
  category: string
  level: MessageLevel
  source: string
  templateKey: string
  noticePresentation?: PluginNoticePresentation
  senderName: string
  linkUrl: string
  linkLabel: string
  correlationKey: string
  resolutionState: 'open' | 'resolved'
  resolvedAt: string | null
  resolvedBy: number | null
  createTime: string
  read: boolean
  readAt: string | null
  starred: boolean
}

export interface MessageListResponse {
  list: MessageItem[]
  maxPage: number
  totalCount: number
  unread: number
  read: number
  starred: number
  total: number
  categoryUnread: Record<string, number>
}

export interface MessageRecipientUser {
  id: number
  userName: string
  realName: string
}

export interface MessageRecipientGroup {
  id: number
  key: string
  name: string
}

export interface MessageRecipientOptions {
  users: MessageRecipientUser[]
  groups: MessageRecipientGroup[]
}

export interface SendMessagePayload {
  targetType: 'all' | 'groups' | 'users'
  userIds?: number[]
  groupIds?: number[]
  category?: string
  level?: MessageLevel
  title?: string
  content?: string
  linkUrl?: string
  linkLabel?: string
  templateKey?: string
  variables?: Record<string, unknown>
  channels?: string[]
}

export interface EmailThemeSchema {
  accentColor: string
  backgroundColor: string
  cardRadius: number
  showHeader: boolean
  headerTitle: string
  footerText: string
}

export type EmailBlockType = 'heading' | 'text' | 'callout' | 'key_value' | 'button' | 'divider' | 'spacer'

export interface EmailBlockSchema {
  id: string
  type: EmailBlockType
  text?: string
  title?: string
  level?: 'h1' | 'h2' | 'h3'
  align?: 'left' | 'center' | 'right'
  muted?: boolean
  tone?: 'auto' | 'info' | 'success' | 'warning' | 'error'
  rows?: Array<{ label: string; value: string }>
  label?: string
  url?: string
  color?: string
  height?: number
}

export interface EmailDesignSchema {
  version: number
  theme: EmailThemeSchema
  blocks: EmailBlockSchema[]
}

export interface ChannelTemplateItem {
  channelId: string
  enabled: boolean
  format: string
  titleTemplate: string
  contentTemplate: string
  designSchema: EmailDesignSchema | Record<string, unknown>
  externalTemplateCode: string
  signName: string
  paramMapping: Record<string, string>
  overridden?: boolean
}

export interface MessageTemplateVariable {
  name: string
  label?: string
  labelKey?: string
  example?: string
  required?: boolean
}

export interface MessageTemplateItem {
  key: string
  ownerType: 'module' | 'plugin' | 'custom' | 'builtin'
  ownerId: string
  category: string
  level: MessageLevel
  name: string
  nameKey: string
  description: string
  descriptionKey: string
  titleTemplate: string
  contentTemplate: string
  linkLabelTemplate: string
  enabled: boolean
  channels: string[]
  variables: MessageTemplateVariable[]
  channelTemplates: Record<string, ChannelTemplateItem>
  isCustom: boolean
  hasOverride: boolean
}

export const getMessageMetaApi = () => {
  return axios.get('/api/messages/meta')
}

export const getListApi = (params: Record<string, unknown>) => {
  return axios.get('/api/messages/', { params })
}

export const getByIdApi = (id: string | number) => {
  return axios.get(`/api/messages/${id}`)
}

export const patchMessageStateApi = (
  id: string | number,
  payload: { read?: boolean; starred?: boolean },
) => {
  return axios.patch(`/api/messages/${id}`, payload)
}

export const batchOperateMessagesApi = (payload: {
  action: MessageBatchAction
  messageIds: number[]
}) => {
  return axios.post('/api/messages/batch', payload)
}

export const deleteAllApi = () => {
  return axios.delete('/api/messages/')
}

export const deleteByIdApi = (id: string | number) => {
  return axios.delete(`/api/messages/${id}`)
}

export const readAllApi = () => {
  return axios.put('/api/messages/')
}

export const getUnreadCountApi = () => {
  return axios.get('/api/messages/unread')
}

export const getMessageRecipientsApi = () => {
  return axios.get('/api/messages/recipients')
}

export const sendMessageApi = (payload: SendMessagePayload) => {
  return axios.post('/api/messages/send', payload)
}

export const getMessageTemplatesApi = () => {
  return axios.get('/api/messages/templates')
}

export const createMessageTemplateApi = (payload: Record<string, unknown>) => {
  return axios.post('/api/messages/templates', payload)
}

export const updateMessageTemplateApi = (key: string, payload: Record<string, unknown>) => {
  return axios.put(`/api/messages/templates/${encodeURIComponent(key)}`, payload)
}

export const deleteOrResetMessageTemplateApi = (key: string) => {
  return axios.delete(`/api/messages/templates/${encodeURIComponent(key)}`)
}

export const previewMessageTemplateApi = (payload: Record<string, unknown>) => {
  return axios.post('/api/messages/templates/preview', payload)
}

export const sendTestEmailTemplateApi = (payload: Record<string, unknown>) => {
  return axios.post('/api/messages/templates/test-email', payload)
}

export interface BrowserPushConfig {
  publicKey: string
  subscriptionHashes: string[]
  previewSubscriptionHashes?: string[]
}

export interface BrowserPushSubscriptionPayload {
  endpoint: string
  p256dh: string
  auth: string
  applicationKey: string
  showPreview?: boolean
}

export const getBrowserPushConfigApi = () => axios.get('/api/messages/browser-push')
export const subscribeBrowserPushApi = (payload: BrowserPushSubscriptionPayload) =>
  axios.post('/api/messages/browser-push', payload)
export const updateBrowserPushPreviewApi = (payload: { endpointHash: string; showPreview: boolean }) =>
  axios.patch('/api/messages/browser-push', payload)
export const unsubscribeBrowserPushApi = (payload: { endpointHash: string } | { all: true }) =>
  axios.delete('/api/messages/browser-push', { data: payload, timeout: 2500 })
