export function unwrapApiResponse<T = any>(response: any): T {
  return (response?.data ?? response ?? {}) as T
}
