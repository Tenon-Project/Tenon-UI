import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

const apiMocks = vi.hoisted(() => ({
  getInventory: vi.fn(),
  getHealth: vi.fn(),
  listReservations: vi.fn(),
  getConfig: vi.fn(),
  listOperations: vi.fn(),
  collectInventory: vi.fn(),
  createOperation: vi.fn(),
  cancelOperation: vi.fn(),
  updateConfig: vi.fn(),
  createReservation: vi.fn(),
  releaseReservation: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}))

vi.mock('@/shared/api/node_manager', () => ({
  getNodeStorageInventoryApi: (...args: unknown[]) => apiMocks.getInventory(...args),
  getNodeStorageHealthApi: (...args: unknown[]) => apiMocks.getHealth(...args),
  listNodeStorageReservationsApi: (...args: unknown[]) => apiMocks.listReservations(...args),
  getNodeStorageConfigApi: (...args: unknown[]) => apiMocks.getConfig(...args),
  listNodeStorageOperationsApi: (...args: unknown[]) => apiMocks.listOperations(...args),
  collectNodeStorageInventoryApi: (...args: unknown[]) => apiMocks.collectInventory(...args),
  createNodeStorageOperationApi: (...args: unknown[]) => apiMocks.createOperation(...args),
  cancelNodeStorageOperationApi: (...args: unknown[]) => apiMocks.cancelOperation(...args),
  updateNodeStorageConfigApi: (...args: unknown[]) => apiMocks.updateConfig(...args),
  createNodeStorageReservationApi: (...args: unknown[]) => apiMocks.createReservation(...args),
  releaseNodeStorageReservationApi: (...args: unknown[]) => apiMocks.releaseReservation(...args),
}))

vi.mock('@/scripts/utils/message', () => ({
  default: { showSuccess: vi.fn(), showInfo: vi.fn(), showWarning: vi.fn(), showError: vi.fn() },
}))

import message from '@/scripts/utils/message'
import StoragePanel from './StoragePanel.vue'
import StorageOperationDialog from './storage/StorageOperationDialog.vue'

const vuetify = createVuetify()

describe('StoragePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    apiMocks.getInventory.mockResolvedValue({
      data: {
        data: {
          stale: false,
          inventory: {
            snapshot_id: 'snap-1',
            collected_at: '2026-12-20T00:00:00Z',
            platform: 'linux',
            elevated: true,
            devices: [
              {
                fingerprint: 'fp-1234567890',
                device_path: '/dev/nvme0n1',
                model: 'Samsung PM9A1',
                serial: 'SER-1',
                size_bytes: 512 * 1024 ** 3,
                rotational: false,
                transport: 'nvme',
                device_type: 'disk',
                mount_point: '/data',
                writable: true,
                partitions: [
                  { name: 'nvme0n1p1', size_bytes: 512 * 1024 ** 3, fstype: 'ext4', mount_point: '/data', partition_type: 'linux' },
                ],
              },
            ],
            raids: [],
            network_mounts: [
              { kind: 'nfs4', source: '10.0.0.5:/exports/data', mount_point: '/mnt/nfs', options: 'rw,relatime' },
            ],
            warnings: ['smartctl not installed on node'],
          },
        },
      },
    })
    apiMocks.getHealth.mockResolvedValue({ data: { data: { samples: [] } } })
    apiMocks.listReservations.mockResolvedValue({ data: { data: { reservations: [] } } })
    apiMocks.getConfig.mockResolvedValue({ data: { data: { data_root: '/var/lib/tenon', applied_root: '/var/lib/tenon', previous_root: '', migration_state: 'idle', latest_change: null } } })
    apiMocks.listOperations.mockResolvedValue({
      data: {
        data: [
          { operation_id: 'op-1', operation: 'mount_device', status: 'waiting_approval' },
        ],
      },
    })
  })

  it('renders specific warnings, localized top active operations, and network mounts', async () => {
    const wrapper = mount(StoragePanel, {
      props: { nodeUuid: 'node-1', online: true },
      global: { plugins: [vuetify], mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    // Specific warning text is shown
    const warningsAlert = wrapper.get('[data-testid="storage-warnings-alert"]')
    expect(warningsAlert.text()).toContain('smartctl not installed on node')

    // Active operations bar renders localized operation and status keys above tabs
    const opsAlert = wrapper.get('[data-testid="storage-active-operations"]')
    expect(opsAlert.text()).toContain('node.storage.operations.mount')
    expect(opsAlert.text()).toContain('node.storage.operationStatus.waitingApproval')

    // Network mounts section is rendered in Devices tab
    const networkMounts = wrapper.get('[data-testid="storage-network-mounts"]')
    expect(networkMounts.text()).toContain('10.0.0.5:/exports/data')
    expect(networkMounts.text()).toContain('/mnt/nfs')

    wrapper.unmount()
  })

  it('shows read_only switch in StorageOperationDialog only for mount_device', async () => {
    const wrapper = mount(StorageOperationDialog, {
      props: {
        modelValue: false,
        initialKind: 'mount_device',
        initialFingerprint: 'fp-123456',
        selectableDevices: [{ fingerprint: 'fp-123456', label: 'Disk 1' }],
      },
      global: {
        plugins: [vuetify],
        mocks: { $t: (key: string) => key },
        stubs: { VDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' } },
      },
    })

    await wrapper.setProps({ modelValue: true, initialKind: 'mount_device' })
    await flushPromises()
    expect(wrapper.find('[data-testid="storage-op-read-only"]').exists()).toBe(true)

    await wrapper.setProps({ modelValue: false })
    await wrapper.setProps({ modelValue: true, initialKind: 'format_device' })
    await flushPromises()
    expect(wrapper.find('[data-testid="storage-op-read-only"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="storage-op-mount-point"]').exists()).toBe(false)

    wrapper.unmount()
  })

  it('auto-collects storage inventory once when online and initial inventory is null', async () => {
    vi.useFakeTimers()
    try {
      const collectedInventory = {
        snapshot_id: 'snap-auto',
        collected_at: '2026-12-21T05:00:00Z',
        platform: 'linux',
        elevated: true,
        devices: [
          {
            fingerprint: 'fp-auto-1',
            device_path: '/dev/sda',
            model: 'Auto Disk',
            serial: 'AUTO-1',
            size_bytes: 100 * 1024 ** 3,
            rotational: false,
            transport: 'sata',
            device_type: 'disk',
            mount_point: '/',
            writable: false,
            partitions: [],
          },
        ],
        raids: [],
        network_mounts: [],
        warnings: [],
      }
      apiMocks.getInventory
        .mockResolvedValueOnce({ status: 1, data: { stale: true, inventory: null } })
        .mockResolvedValue({ status: 1, data: { stale: false, inventory: collectedInventory } })
      apiMocks.collectInventory.mockResolvedValue({ status: 1, data: { request_id: 'req-1' } })

      const wrapper = mount(StoragePanel, {
        props: { nodeUuid: 'node-auto-1', online: true },
        global: { plugins: [vuetify], mocks: { $t: (key: string) => key } },
      })
      await flushPromises()
      expect(apiMocks.collectInventory).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(1500)
      await flushPromises()

      expect(wrapper.text()).toContain('Auto Disk')
      expect(apiMocks.collectInventory).toHaveBeenCalledTimes(1)
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows real error toast and never shows refreshed success toast when collect fails', async () => {
    apiMocks.getInventory.mockResolvedValue({ status: 1, data: { stale: true, inventory: null } })
    apiMocks.collectInventory.mockRejectedValueOnce(new Error('node unreachable'))

    const wrapper = mount(StoragePanel, {
      props: { nodeUuid: 'node-err-1', online: false },
      global: { plugins: [vuetify], mocks: { $t: (key: string) => key } },
    })
    await flushPromises()
    await wrapper.setProps({ online: true })
    await flushPromises()

    expect(message.showError).toHaveBeenCalledWith(null, 'node unreachable')
    expect(message.showSuccess).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('expands multipath devices independently even when they share the same fingerprint and serial', async () => {
    apiMocks.getInventory.mockResolvedValueOnce({
      data: {
        data: {
          stale: false,
          inventory: {
            snapshot_id: 'snap-mpath',
            collected_at: '2026-12-21T06:00:00Z',
            platform: 'linux',
            elevated: true,
            devices: [
              {
                fingerprint: 'fp-shared-iscsi',
                device_path: '/dev/sde',
                model: 'iSCSI Disk',
                serial: 'd87679f5637b6c9',
                size_bytes: 450 * 1024 ** 3,
                rotational: false,
                transport: 'iscsi',
                device_type: 'disk',
                mount_point: '',
                writable: true,
                partitions: [
                  { name: 'train_datasets', size_bytes: 450 * 1024 ** 3, fstype: 'ext4', mount_point: '/mnt/train_datasets', partition_type: 'mpath' },
                ],
              },
              {
                fingerprint: 'fp-shared-iscsi',
                device_path: '/dev/sdf',
                model: 'iSCSI Disk',
                serial: 'd87679f5637b6c9',
                size_bytes: 450 * 1024 ** 3,
                rotational: false,
                transport: 'iscsi',
                device_type: 'disk',
                mount_point: '',
                writable: true,
                partitions: [
                  { name: 'train_datasets', size_bytes: 450 * 1024 ** 3, fstype: 'ext4', mount_point: '/mnt/train_datasets', partition_type: 'mpath' },
                ],
              },
            ],
            raids: [],
            network_mounts: [],
            warnings: [],
          },
        },
      },
    })

    const wrapper = mount(StoragePanel, {
      props: { nodeUuid: 'node-mpath-1', online: true },
      global: { plugins: [vuetify], mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    const expandButtons = wrapper.findAll('.v-data-table__td button').filter((btn) => btn.find('.mdi-chevron-down, .mdi-chevron-up').exists())
    expect(expandButtons.length).toBe(2)

    await expandButtons[0].trigger('click')
    await flushPromises()

    expect(wrapper.findAll('[data-testid="storage-device-partitions-row"]')).toHaveLength(1)
    wrapper.unmount()
  })
})
