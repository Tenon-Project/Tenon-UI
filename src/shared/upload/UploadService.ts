import { tokenStorage } from '@/shared/auth/tokenStorage'
import type { ChunkUploadResponse } from '@/types/upload'

export interface UploadProgress {
  loaded: number
  total: number
  percent: number
}

export class UploadService {
  constructor(private baseUrl: string = '/api/files') {}

  async uploadChunk(file: File, chunkIndex: number, totalChunks: number, hash: string): Promise<ChunkUploadResponse> {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('chunk_index', String(chunkIndex))
    formData.append('total_chunks', String(totalChunks))
    formData.append('hash', hash)
    const token = tokenStorage.getAccess()
    const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {}
    const resp = await fetch(`${this.baseUrl}/upload/chunk`, {
      method: 'POST',
      body: formData,
      headers,
    })
    return resp.json()
  }
}
