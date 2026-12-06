import { beforeEach, describe, expect, it } from 'vitest'

import localConfigUtils from './localConfigUtils'

describe('localConfigUtils', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('recovers from malformed client-controlled storage without throwing', () => {
    localStorage.setItem('UserInfo', '{not-json')
    localStorage.setItem('WebsiteSetting', '[]')

    expect(localConfigUtils.load_userinfo()).toEqual({})
    expect(localConfigUtils.load_web_config()).toEqual({ serverConfig: {} })
    expect(localStorage.getItem('UserInfo')).toBeNull()
    expect(localStorage.getItem('WebsiteSetting')).toBeNull()
  })
})
