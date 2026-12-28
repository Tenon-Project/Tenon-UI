import type { NodeInstallAuthMethod, NodeSshProbeResult } from '@/shared/api/node_install'

export type WizardAddMode = 'Single' | 'Multiple'
export type DeployStrategy = 'ssh' | 'manual' | 'defer'
export type ManualPlatformKey = 'linux:x86_64' | 'linux:aarch64' | 'linux:loongarch64' | 'windows:x86_64'

export type WizardAuthRestrictions = {
  enable: boolean
  method: number
  value: string | null
}

export interface SshConnectionDraft {
  host: string
  port: number | string
  username: string
  authMethod: NodeInstallAuthMethod
  password: string
  privateKey: string
  passphrase: string
  hostKeySha256: string
  allowUnknownHost: boolean
  saveCredential: boolean
  enableDocker: boolean
  provisionSshKey: boolean
  autoElevateRoot: boolean
  sudoPassword: string
  targetVersion: string
  probeResult: NodeSshProbeResult | null
}

export interface BatchNodeDraft {
  id: string
  nodeName: string
  nodeTags: string[]
  description: string
  groupId: number | null
  groupName: string
  authRestrictions: WizardAuthRestrictions
  sshHost: string
  sshPort: number
  sshUsername: string
  error: string
  importError?: string
}

export interface BatchInstallTaskRow {
  node_name: string
  node_uuid: string
  task_id: string
  status: string
  target_host?: string
  error?: string
}

export function createDefaultSshDraft(): SshConnectionDraft {
  return {
    host: '',
    port: 22,
    username: 'root',
    authMethod: 'password',
    password: '',
    privateKey: '',
    passphrase: '',
    hostKeySha256: '',
    allowUnknownHost: false,
    saveCredential: true,
    enableDocker: false,
    provisionSshKey: true,
    autoElevateRoot: true,
    sudoPassword: '',
    targetVersion: '',
    probeResult: null,
  }
}

export function splitManualPlatform(key: ManualPlatformKey): {
  target_os: 'linux' | 'windows'
  target_arch: 'x86_64' | 'aarch64' | 'loongarch64'
} {
  const [os, arch] = key.split(':')
  return {
    target_os: os === 'windows' ? 'windows' : 'linux',
    target_arch: arch === 'aarch64' || arch === 'loongarch64' ? arch : 'x86_64',
  }
}
