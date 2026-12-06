import { describe, expect, it } from 'vitest'
import fileUtils from './fileUtils'

describe('fileUtils avatar hashing', () => {
  it('calculates SHA-256 for avatar blob', async () => {
    const blob = new Blob(['test'], { type: 'image/webp' })

    await expect(fileUtils.calculateBlobSha256(blob)).resolves.toBe(
      '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    )
  })
})
