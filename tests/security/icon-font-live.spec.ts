import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

test('实际页面加载图标字体且不开放其他宿主文件', async ({ page, request }) => {
  const fontResponses: { url: string; status: number }[] = []
  page.on('response', response => {
    if (new URL(response.url()).pathname.endsWith('materialdesignicons-webfont.woff2')) {
      fontResponses.push({ url: response.url(), status: response.status() })
    }
  })
  await page.goto('/login')
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => Array.from(document.fonts).some(font =>
    font.family.replace(/["']/g, '') === 'Material Design Icons' && font.status === 'loaded',
  ))).toBe(true)
  expect(fontResponses.length).toBeGreaterThan(0)
  expect(fontResponses.every(response => response.status === 200)).toBe(true)
  for (const extension of ['woff2', 'woff', 'ttf']) {
    const font = await request.get(fontResponses[0].url.replace(/\.woff2(?=\?|$)/, '.' + extension))
    expect(font.status()).toBe(200)
    expect((await font.body()).length).toBeGreaterThan(100_000)
  }
  const outside = await mkdtemp(join(tmpdir(), 'frontend-file-boundary-'))
  try {
    await writeFile(join(outside, 'sentinel.txt'), 'outside-frontend-roots')
    const denied = await request.get('/@fs' + join(outside, 'sentinel.txt'))
    expect(denied.status()).toBe(403)
  } finally {
    await rm(outside, { recursive: true, force: true })
  }
})
