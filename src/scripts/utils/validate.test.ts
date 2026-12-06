import { describe, it, expect } from 'vitest'
import validate from './validate'

describe('validateEmail', () => {
  it('accepts valid email addresses', () => {
    expect(validate.validateEmail('user@example.com')).toBe(true)
    expect(validate.validateEmail('test.name@domain.org')).toBe(true)
    expect(validate.validateEmail('user-name@sub.domain.com')).toBe(true)
  })

  it('accepts long and modern TLDs used by internal/test deployments', () => {
    // 旧正则把 TLD 限制为 2-3 字符，导致 .local/.info/.museum 等合法地址被误拒
    // （初始化用户向导直接无法提交）。
    expect(validate.validateEmail('trainer@e2e.local')).toBe(true)
    expect(validate.validateEmail('ops@example.info')).toBe(true)
    expect(validate.validateEmail('curator@museum.museum')).toBe(true)
    expect(validate.validateEmail('a@b.technology')).toBe(true)
  })

  it('rejects invalid email addresses', () => {
    expect(validate.validateEmail('')).toBe(false)
    expect(validate.validateEmail('notanemail')).toBe(false)
    expect(validate.validateEmail('@domain.com')).toBe(false)
    expect(validate.validateEmail('user@')).toBe(false)
    expect(validate.validateEmail('user@.com')).toBe(false)
  })
})

describe('validateIpAddress', () => {
  it('accepts valid IPv4 addresses', () => {
    expect(validate.validateIpAddress('192.168.1.1')).toBe(true)
    expect(validate.validateIpAddress('0.0.0.0')).toBe(true)
    expect(validate.validateIpAddress('255.255.255.255')).toBe(true)
  })

  it('rejects invalid IPv4 addresses', () => {
    expect(validate.validateIpAddress('')).toBe(false)
    expect(validate.validateIpAddress('256.1.1.1')).toBe(false)
    expect(validate.validateIpAddress('192.168.1')).toBe(false)
    expect(validate.validateIpAddress('abc.def.ghi.jkl')).toBe(false)
  })

  it('accepts valid IPv6 addresses', () => {
    expect(validate.validateIpAddress('::1')).toBe(true)
    expect(validate.validateIpAddress('fe80::1')).toBe(true)
  })
})

describe('validateSubnetMask', () => {
  it('accepts valid CIDR notation', () => {
    expect(validate.validateSubnetMask('192.168.1.0/24')).toBe(true)
    expect(validate.validateSubnetMask('10.0.0.0/8')).toBe(true)
    expect(validate.validateSubnetMask('0.0.0.0/0')).toBe(true)
  })

  it('rejects invalid subnet masks', () => {
    expect(validate.validateSubnetMask('')).toBe(false)
    expect(validate.validateSubnetMask('192.168.1.0')).toBe(false)
    expect(validate.validateSubnetMask('192.168.1.0/33')).toBe(false)
  })
})

describe('validate_MAC', () => {
  it('accepts valid MAC addresses', () => {
    expect(validate.validate_MAC('00:1A:2B:3C:4D:5E')).toBe(true)
    expect(validate.validate_MAC('00-1A-2B-3C-4D-5E')).toBe(true)
    expect(validate.validate_MAC('aa:bb:cc:dd:ee:ff')).toBe(true)
  })

  it('rejects invalid MAC addresses', () => {
    expect(validate.validate_MAC('')).toBe(false)
    expect(validate.validate_MAC('00:1A:2B:3C:4D')).toBe(false)
    expect(validate.validate_MAC('GG:HH:II:JJ:KK:LL')).toBe(false)
  })
})
