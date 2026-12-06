/**
 * Shared type definitions for Docker-related data structures.
 */

export interface DockerPayload {
  [key: string]: unknown
}

export interface DockerOptions {
  method?: 'get' | 'post' | 'put' | 'delete'
  params?: Record<string, unknown>
}
