import { describe, expect, it } from 'vitest'

import {
  acceleratorMemoryPercent,
  acceleratorBackendLabel,
  acceleratorLabel,
  acceleratorSeriesKey,
  acceleratorSummaryLabel,
  acceleratorVendorSummary,
} from './acceleratorDisplay'

it('uses resident bytes for memory occupancy and distinguishes zero from unknown', () => {
  const memory = { total: 1024, used: 944, usage: 0 }
  expect(acceleratorMemoryPercent(memory)).toBe(92.2)
  expect(acceleratorMemoryPercent({ total: 1024, used: 0 })).toBe(0)
  expect(acceleratorMemoryPercent({ total: 0, used: 0 })).toBeNull()
  expect(acceleratorMemoryPercent({ total: 1024 })).toBeNull()
})

describe('acceleratorSeriesKey', () => {
  it('prefers the backend uuid so same-model cards stay apart', () => {
    const first = { uuid: 'gpu-aaa', name: 'NVIDIA H100', index: 0 }
    const second = { uuid: 'gpu-bbb', name: 'NVIDIA H100', index: 1 }
    expect(acceleratorSeriesKey(first)).toBe('gpu-aaa')
    expect(acceleratorSeriesKey(second)).toBe('gpu-bbb')
    expect(acceleratorSeriesKey(first)).not.toBe(acceleratorSeriesKey(second))
  })

  it('falls back to vendor, type and index when uuid is missing', () => {
    expect(acceleratorSeriesKey({ name: 'NPU', vendor: 'Rockchip', type: 'NPU', index: 0 }))
      .toBe('Rockchip NPU 0')
    expect(acceleratorSeriesKey({ vendor: 'Rockchip', type: 'NPU', index: 1 }))
      .toBe('Rockchip NPU 1')
  })

  it('keeps a real index of zero instead of dropping it', () => {
    const zero = acceleratorSeriesKey({ vendor: 'Rockchip', type: 'NPU', index: 0 })
    const one = acceleratorSeriesKey({ vendor: 'Rockchip', type: 'NPU', index: 1 })
    expect(zero).not.toBe(one)
  })

  it('falls back to the name when neither uuid nor index exist', () => {
    expect(acceleratorSeriesKey({ name: 'Legacy GPU' })).toBe('Legacy GPU')
  })

  it('does not let blank uuid shadow the index fallback', () => {
    expect(acceleratorSeriesKey({ uuid: '   ', vendor: 'AMD', type: 'GPU', index: 2 }))
      .toBe('AMD GPU 2')
  })

  it('returns an empty key for unusable entries', () => {
    expect(acceleratorSeriesKey(null)).toBe('')
    expect(acceleratorSeriesKey(undefined)).toBe('')
    expect(acceleratorSeriesKey(42)).toBe('')
    expect(acceleratorSeriesKey({})).toBe('')
  })
})

describe('acceleratorSummaryLabel', () => {
  it('shows usage together with the device count', () => {
    expect(acceleratorSummaryLabel(4, '58%')).toBe('58% · 4')
  })

  it('keeps a real idle reading of zero percent', () => {
    expect(acceleratorSummaryLabel(1, '0%')).toBe('0% · 1')
  })

  it('shows only the device count when usage was not collected', () => {
    // 读不到 debugfs 的 NPU 会上报设备但省略 usage，不能据此显示 0%。
    expect(acceleratorSummaryLabel(1, '')).toBe('1')
    expect(acceleratorSummaryLabel(1, '   ')).toBe('1')
    expect(acceleratorSummaryLabel(1, undefined)).toBe('1')
    expect(acceleratorSummaryLabel(1, null)).toBe('1')
  })

  it('returns a placeholder when no accelerator was reported', () => {
    expect(acceleratorSummaryLabel(0, '58%')).toBe('—')
    expect(acceleratorSummaryLabel(undefined, '58%')).toBe('—')
    expect(acceleratorSummaryLabel(null, '58%')).toBe('—')
    expect(acceleratorSummaryLabel(-1, '58%')).toBe('—')
  })

  it('ignores non-string usage instead of stringifying it', () => {
    expect(acceleratorSummaryLabel(2, 42)).toBe('2')
    expect(acceleratorSummaryLabel(2, { value: 1 })).toBe('2')
  })

  it('ignores non-finite counts', () => {
    expect(acceleratorSummaryLabel(Number.NaN, '58%')).toBe('—')
    expect(acceleratorSummaryLabel(Number.POSITIVE_INFINITY, '58%')).toBe('—')
  })
})

describe('acceleratorBackendLabel', () => {
  it('maps known runtime stacks to readable names', () => {
    expect(acceleratorBackendLabel('cuda')).toBe('CUDA')
    expect(acceleratorBackendLabel('hip')).toBe('HIP')
    expect(acceleratorBackendLabel('rocm')).toBe('ROCm')
    expect(acceleratorBackendLabel('rknn')).toBe('RKNN')
  })

  it('is case-insensitive for the stored identifier', () => {
    expect(acceleratorBackendLabel('RKNN')).toBe('RKNN')
    expect(acceleratorBackendLabel('  Rknn ')).toBe('RKNN')
  })

  it('passes unknown vendor stacks through instead of hiding them', () => {
    expect(acceleratorBackendLabel('npu_accelerator_xyz')).toBe('npu_accelerator_xyz')
  })

  it('returns an empty string for missing or non-string values', () => {
    expect(acceleratorBackendLabel(undefined)).toBe('')
    expect(acceleratorBackendLabel(null)).toBe('')
    expect(acceleratorBackendLabel('   ')).toBe('')
    expect(acceleratorBackendLabel(7)).toBe('')
  })
})

describe('acceleratorLabel', () => {
  it('formats a Rockchip NPU entry without duplicating the SoC name', () => {
    expect(acceleratorLabel({
      name: 'Rockchip RK3566 NPU',
      vendor: 'Rockchip',
      architecture: 'RK3566',
    })).toBe('Rockchip RK3566 NPU')
  })

  it('combines vendor, model and architecture for a Hygon DCU entry', () => {
    expect(acceleratorLabel({
      name: 'Hygon DCU BW',
      vendor: 'Hygon',
      architecture: 'BW',
    })).toBe('Hygon DCU BW')
  })

  it('appends architecture when it is not part of the model name', () => {
    expect(acceleratorLabel({
      name: 'NVIDIA H100 80GB HBM3',
      vendor: 'NVIDIA',
      architecture: 'Hopper',
    })).toBe('NVIDIA H100 80GB HBM3（Hopper）')
  })

  it('does not duplicate the vendor when the model already contains it', () => {
    expect(acceleratorLabel({ name: 'NVIDIA H100', vendor: 'NVIDIA' })).toBe('NVIDIA H100')
  })

  it('supports legacy entries that only carry a name', () => {
    expect(acceleratorLabel({ name: 'GPU-A' })).toBe('GPU-A')
  })

  it('falls back to the vendor when the model is missing', () => {
    expect(acceleratorLabel({ vendor: 'Hygon' })).toBe('Hygon')
  })

  it('returns plain strings unchanged', () => {
    expect(acceleratorLabel('GPU-A')).toBe('GPU-A')
  })

  it('returns an empty string for unusable entries', () => {
    expect(acceleratorLabel(null)).toBe('')
    expect(acceleratorLabel(undefined)).toBe('')
    expect(acceleratorLabel(42)).toBe('')
    expect(acceleratorLabel({})).toBe('')
    expect(acceleratorLabel({ name: '   ' })).toBe('')
  })

  it('ignores non-string fields instead of stringifying them', () => {
    expect(acceleratorLabel({ name: 'GPU-A', vendor: 7, architecture: { a: 1 } })).toBe('GPU-A')
  })
})

describe('acceleratorVendorSummary', () => {
  it('counts devices per vendor', () => {
    const devices = Array.from({ length: 8 }, () => ({ vendor: 'Hygon' }))
    expect(acceleratorVendorSummary(devices)).toBe('Hygon × 8')
  })

  it('lists several vendors in first-seen order', () => {
    expect(acceleratorVendorSummary([
      { vendor: 'NVIDIA' }, { vendor: 'AMD' }, { vendor: 'NVIDIA' },
    ])).toBe('NVIDIA × 2、AMD × 1')
  })

  it('returns an empty string when no vendor information exists', () => {
    expect(acceleratorVendorSummary([{ name: 'GPU-A' }])).toBe('')
    expect(acceleratorVendorSummary([])).toBe('')
    expect(acceleratorVendorSummary(null)).toBe('')
    expect(acceleratorVendorSummary('not-a-list')).toBe('')
  })

  it('ignores entries with non-string or blank vendors', () => {
    expect(acceleratorVendorSummary([
      { vendor: 'Hygon' }, { vendor: 7 }, { vendor: '   ' }, null,
    ])).toBe('Hygon × 1')
  })
})
