import type { AssetName, Manifest } from './types'

export const REQUIRED_ASSETS: AssetName[] = ['detect', 'classify', 'library', 'equip', 'ort']

export function validateManifest(m: Manifest): void {
  if (!m || typeof m !== 'object' || typeof m.version !== 'string') {
    throw new Error('manifest 格式不符：缺 version')
  }
  for (const name of REQUIRED_ASSETS) {
    const e = m.files?.[name]
    if (!e) throw new Error(`manifest 缺资产：${name}`)
    if (!/^[0-9a-f]{64}$/.test(e.sha256)) throw new Error(`manifest 资产 ${name} 的 sha256 非法`)
    if (!Number.isFinite(e.bytes) || e.bytes <= 0) throw new Error(`manifest 资产 ${name} 的 bytes 非法`)
    if (e.packed !== undefined && (!Number.isFinite(e.packed) || e.packed <= 0)) {
      throw new Error(`manifest 资产 ${name} 的 packed 非法`)
    }
    if (typeof e.file !== 'string' || !e.file) throw new Error(`manifest 资产 ${name} 的 file 非法`)
  }
}
