/**
 * Shared type definitions for file upload data structures.
 */

export interface ChunkUploadResponse {
  success?: boolean
  chunk_index?: number
  file_hash?: string
  [key: string]: unknown
}
