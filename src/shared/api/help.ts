import http from '@/shared/api/http'

export interface HelpActionPayload {
  id: string
  kind: 'navigate' | 'highlight' | 'focus'
  label: string
  route?: string
  target?: string
}

export interface HelpDocumentSummary {
  id: string
  group_id: string
  owner_kind: 'system' | 'plugin'
  owner_id: string
  language: string
  title: string
  summary: string
  navigation_title: string
  navigation_order: number
  route?: string
  tags: string[]
  version: string
  content_hash: string
}

export interface HelpDocumentDetail extends HelpDocumentSummary {
  content: string
  actions: HelpActionPayload[]
}

export interface HelpGroupPayload {
  id: string
  owner_kind: 'system' | 'plugin'
  owner_id: string
  language: string
  title: string
  icon: string
  order: number
  home_document_id: string
  documents: HelpDocumentSummary[]
}

export interface HelpSearchResult extends HelpDocumentSummary {
  excerpt: string
  content: string
  score: number
  actions: HelpActionPayload[]
}

interface ListEnvelope<TItem> {
  list: TItem[]
  count: number
}

function responseData<TPayload>(response: unknown): TPayload {
  const outer = response as { data?: unknown }
  const payload = (outer?.data ?? response) as { data?: unknown }
  return (payload?.data ?? payload) as TPayload
}

export async function getHelpGroups(language: string): Promise<HelpGroupPayload[]> {
  const response = await http.get('/api/help/groups', { params: { language } })
  return responseData<ListEnvelope<HelpGroupPayload>>(response).list || []
}

export async function getHelpDocument(
  ownerKind: 'system' | 'plugin',
  ownerId: string,
  documentId: string,
  language: string,
): Promise<HelpDocumentDetail> {
  const response = await http.get(`/api/help/documents/${ownerKind}/${ownerId}/${documentId}`, { params: { language } })
  return responseData<HelpDocumentDetail>(response)
}

export async function searchHelp(query: string, language: string, limit = 20): Promise<HelpSearchResult[]> {
  const response = await http.get('/api/help/search', { params: { query, language, limit } })
  return responseData<ListEnvelope<HelpSearchResult>>(response).list || []
}
