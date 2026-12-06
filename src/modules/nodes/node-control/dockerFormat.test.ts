import { describe, expect, it } from 'vitest'

import {
  canStartDockerContainer,
  dockerComposeProjectOf,
  dockerMemoryPercent,
  formatDockerPort,
  indexContainerStats,
  isDockerRunning,
  isDockerTransientStatus,
  normalizeDockerPorts,
  summarizeDockerUsage,
  type DockerResourceUsage,
} from './dockerFormat'

describe('normalizeDockerPorts', () => {
  it('flattens published bindings and keeps the container port', () => {
    const ports = normalizeDockerPorts({
      '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '8080' }],
      '443/tcp': [{ HostIp: '0.0.0.0', HostPort: '8443' }],
    })
    expect(ports).toEqual([
      { privatePort: 80, publicPort: 8080, type: 'tcp', hostIp: '0.0.0.0' },
      { privatePort: 443, publicPort: 8443, type: 'tcp', hostIp: '0.0.0.0' },
    ])
  })

  it('keeps unpublished container ports with a null public port', () => {
    expect(normalizeDockerPorts({ '9000/tcp': null })).toEqual([
      { privatePort: 9000, publicPort: null, type: 'tcp', hostIp: null },
    ])
    expect(normalizeDockerPorts({ '9000/udp': [] })).toEqual([
      { privatePort: 9000, publicPort: null, type: 'udp', hostIp: null },
    ])
  })

  it('deduplicates the same port published on several host IPs', () => {
    // 同一端口常同时绑 IPv4 与 IPv6，docker ps 也只算一条。
    const ports = normalizeDockerPorts({
      '80/tcp': [
        { HostIp: '0.0.0.0', HostPort: '8080' },
        { HostIp: '::', HostPort: '8080' },
      ],
    })
    expect(ports).toHaveLength(1)
    expect(ports[0]).toEqual({ privatePort: 80, publicPort: 8080, type: 'tcp', hostIp: '0.0.0.0' })
  })

  it('keeps distinct host ports for the same container port', () => {
    const ports = normalizeDockerPorts({
      '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '8080' }],
      '8080/tcp': [{ HostIp: '0.0.0.0', HostPort: '8080' }],
    })
    expect(ports).toHaveLength(2)
  })

  it('sorts by the port the user actually reaches', () => {
    const ports = normalizeDockerPorts({
      '9999/tcp': [{ HostIp: '0.0.0.0', HostPort: '443' }],
      '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '8080' }],
    })
    expect(ports.map((port) => port.publicPort)).toEqual([443, 8080])
  })

  it('returns an empty list for malformed payloads instead of throwing', () => {
    expect(normalizeDockerPorts(null)).toEqual([])
    expect(normalizeDockerPorts(undefined)).toEqual([])
    expect(normalizeDockerPorts({ 'not-a-port/tcp': [{ HostPort: '1' }] } as never)).toEqual([])
    expect(normalizeDockerPorts({ '80/tcp': 'oops' } as never)).toEqual([])
  })

  it('ignores non-object bindings and non-numeric host ports', () => {
    const ports = normalizeDockerPorts({
      '80/tcp': [{ HostIp: '0.0.0.0', HostPort: 'not-a-number' }, 'junk' as never],
    })
    expect(ports).toEqual([{ privatePort: 80, publicPort: null, type: 'tcp', hostIp: '0.0.0.0' }])
  })
})

describe('formatDockerPort', () => {
  it('renders published ports as public→private', () => {
    expect(formatDockerPort({ privatePort: 80, publicPort: 8080, type: 'tcp', hostIp: null })).toBe('8080→80/tcp')
  })

  it('renders unpublished ports without an arrow', () => {
    expect(formatDockerPort({ privatePort: 80, publicPort: null, type: 'tcp', hostIp: null })).toBe('80/tcp')
  })
})

describe('container status predicates', () => {
  it('treats paused and restarting as running for resource accounting', () => {
    expect(isDockerRunning('running')).toBe(true)
    expect(isDockerRunning('paused')).toBe(true)
    expect(isDockerRunning('restarting')).toBe(true)
    expect(isDockerRunning('exited')).toBe(false)
    expect(isDockerRunning(undefined)).toBe(false)
  })

  it('only allows start for states Docker accepts', () => {
    expect(canStartDockerContainer('exited')).toBe(true)
    expect(canStartDockerContainer('created')).toBe(true)
    // dead 表示删除失败、待移除，docker start 必然失败。
    expect(canStartDockerContainer('dead')).toBe(false)
    expect(canStartDockerContainer('paused')).toBe(false)
    expect(canStartDockerContainer('restarting')).toBe(false)
    expect(canStartDockerContainer('running')).toBe(false)
  })

  it('flags states where Docker rejects new lifecycle requests', () => {
    expect(isDockerTransientStatus('restarting')).toBe(true)
    expect(isDockerTransientStatus('removing')).toBe(true)
    expect(isDockerTransientStatus('paused')).toBe(true)
    expect(isDockerTransientStatus('running')).toBe(false)
  })
})

describe('dockerMemoryPercent', () => {
  it('rounds to one decimal place', () => {
    expect(dockerMemoryPercent(800, 1000)).toBe(80)
    expect(dockerMemoryPercent(1, 3)).toBe(33.3)
  })

  it('returns null when either side is unknown or the limit is zero', () => {
    expect(dockerMemoryPercent(null, 1000)).toBeNull()
    expect(dockerMemoryPercent(100, null)).toBeNull()
    expect(dockerMemoryPercent(100, 0)).toBeNull()
    expect(dockerMemoryPercent(-1, 0)).toBeNull()
  })

  it('never exceeds 100% even when usage overshoots the limit', () => {
    expect(dockerMemoryPercent(2000, 1000)).toBe(100)
  })
})

describe('indexContainerStats', () => {
  it('indexes sampled containers by id', () => {
    const index = indexContainerStats([
      { id: 'abc', cpu_percent: 1.5, memory_usage: 10, memory_limit: 100, network_rx_bytes: 1, network_tx_bytes: 2, pids: 3 },
    ])
    expect(index.get('abc')).toEqual({
      cpuPercent: 1.5,
      memoryUsage: 10,
      memoryLimit: 100,
      networkRxBytes: 1,
      networkTxBytes: 2,
      pids: 3,
    })
  })

  it('keeps nulls for missing numeric fields instead of coercing to zero', () => {
    const index = indexContainerStats([{ id: 'abc' }])
    expect(index.get('abc')).toEqual({
      cpuPercent: null,
      memoryUsage: null,
      memoryLimit: null,
      networkRxBytes: null,
      networkTxBytes: null,
      pids: null,
    })
  })

  it('drops entries without a usable id and non-array payloads', () => {
    expect(indexContainerStats([{ cpu_percent: 1 }]).size).toBe(0)
    expect(indexContainerStats(null).size).toBe(0)
    expect(indexContainerStats({ items: [] }).size).toBe(0)
  })
})

describe('summarizeDockerUsage', () => {
  const statsOf = (entries: Record<string, Partial<DockerResourceUsage>>): Map<string, DockerResourceUsage> => (
    new Map(Object.entries(entries).map(([id, usage]) => [id, {
      cpuPercent: null,
      memoryUsage: null,
      memoryLimit: null,
      networkRxBytes: null,
      networkTxBytes: null,
      pids: null,
      ...usage,
    }]))
  )

  it('counts only running containers toward resource totals', () => {
    const summary = summarizeDockerUsage(
      [
        { id: 'a', status: 'running' },
        { id: 'b', status: 'exited' },
        { id: 'c', status: 'paused' },
      ],
      statsOf({ a: { cpuPercent: 10, memoryUsage: 100, memoryLimit: 1000 }, c: { cpuPercent: 5, memoryUsage: 50, memoryLimit: 1000 } }),
    )
    expect(summary).toEqual({
      runningCount: 2,
      totalCount: 3,
      totalCpuPercent: 15,
      totalMemoryUsage: 150,
      totalMemoryLimit: 1000,
      sampledCount: 2,
    })
  })

  it('reports sampledCount below runningCount when a container has no sample', () => {
    const summary = summarizeDockerUsage(
      [{ id: 'a', status: 'running' }, { id: 'b', status: 'running' }],
      statsOf({ a: { cpuPercent: 10 } }),
    )
    expect(summary.runningCount).toBe(2)
    expect(summary.sampledCount).toBe(1)
  })

  it('takes the max memory limit rather than summing shared host limits', () => {
    const summary = summarizeDockerUsage(
      [{ id: 'a', status: 'running' }, { id: 'b', status: 'running' }],
      statsOf({
        a: { memoryUsage: 10, memoryLimit: 1000 },
        b: { memoryUsage: 20, memoryLimit: 1000 },
      }),
    )
    expect(summary.totalMemoryUsage).toBe(30)
    expect(summary.totalMemoryLimit).toBe(1000)
  })

  it('returns zero totals for an empty container list', () => {
    expect(summarizeDockerUsage([], new Map())).toEqual({
      runningCount: 0,
      totalCount: 0,
      totalCpuPercent: 0,
      totalMemoryUsage: 0,
      totalMemoryLimit: 0,
      sampledCount: 0,
    })
  })
})

describe('dockerComposeProjectOf', () => {
  it('reads the compose project label', () => {
    expect(dockerComposeProjectOf({ 'com.docker.compose.project': 'sm-train-e2e' })).toBe('sm-train-e2e')
  })

  it('returns null for absent, empty, or non-string labels', () => {
    expect(dockerComposeProjectOf(null)).toBeNull()
    expect(dockerComposeProjectOf({})).toBeNull()
    expect(dockerComposeProjectOf({ 'com.docker.compose.project': '' })).toBeNull()
    expect(dockerComposeProjectOf({ 'com.docker.compose.project': 42 })).toBeNull()
  })
})
