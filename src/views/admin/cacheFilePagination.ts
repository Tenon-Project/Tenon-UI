export const CACHE_FILE_PAGE_SIZE = 20

export async function fetchCacheFilePage<T>(
  requestedPage: number,
  fetch: (page: number, pageSize: number) => Promise<T[]>,
): Promise<{ page: number; rows: T[]; hasMore: boolean }> {
  let page = Math.max(1, Math.floor(requestedPage))
  let rows = await fetch(page, CACHE_FILE_PAGE_SIZE)

  // An empty page after eviction or a concurrent deletion may be beyond the last page.
  // The current API returns arrays, but page_size=1 lets us probe an exact offset.
  if (!rows.length && page > 1) {
    let low = 1
    let high = page - 1
    let last = 1
    while (low <= high) {
      const middle = Math.floor((low + high) / 2)
      const first = await fetch((middle - 1) * CACHE_FILE_PAGE_SIZE + 1, 1)
      if (first.length) {
        last = middle
        low = middle + 1
      } else {
        high = middle - 1
      }
    }
    page = last
    rows = await fetch(page, CACHE_FILE_PAGE_SIZE)
    // If another eviction races the recovery, the first page is always valid.
    if (!rows.length && page > 1) {
      page = 1
      rows = await fetch(page, CACHE_FILE_PAGE_SIZE)
    }
  }

  const hasMore = rows.length === CACHE_FILE_PAGE_SIZE &&
    (await fetch(page * CACHE_FILE_PAGE_SIZE + 1, 1)).length > 0
  return { page, rows, hasMore }
}
