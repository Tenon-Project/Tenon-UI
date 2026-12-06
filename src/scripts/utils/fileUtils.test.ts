import { describe, expect, it } from 'vitest'
import fileUtils from './fileUtils'

describe('fileUtils avatar hashing', () => {
  it('calculates MD5 for avatar blob compatibility', async () => {
    const blob = new Blob(['test'], { type: 'image/webp' })

    await expect(fileUtils.calculateBlobMD5(blob)).resolves.toBe('098f6bcd4621d373cade4e832627b4f6')
  })
})
