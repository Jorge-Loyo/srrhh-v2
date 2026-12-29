// Buffers de los Excel subidos al actualizador: disco temporal + respaldo en memoria
// (mismo criterio que carga-semanal.routes.ts).
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { OrigenArchivo } from '../../dominio/actualizadores/tipos.js'

const BUFFER_DIR = join(tmpdir(), 'srrhh-actualizadores-buffers')
try { mkdirSync(BUFFER_DIR, { recursive: true }) } catch { /* ignorar */ }

const bufferMemoria = new Map<string, Buffer>()
const ORIGENES: OrigenArchivo[] = ['cph', 'ceetps']

const bufferKey = (sesionId: string, origen: OrigenArchivo): string => `${sesionId}__${origen}`
const bufferPath = (sesionId: string, origen: OrigenArchivo): string => join(BUFFER_DIR, `${bufferKey(sesionId, origen)}.xlsx`)

export function guardarBuffer(sesionId: string, origen: OrigenArchivo, buf: Buffer): void {
  bufferMemoria.set(bufferKey(sesionId, origen), buf)
  try { writeFileSync(bufferPath(sesionId, origen), buf) } catch { /* disco opcional */ }
}

export function leerBuffers(sesionId: string): Map<OrigenArchivo, Buffer> {
  const map = new Map<OrigenArchivo, Buffer>()
  for (const origen of ORIGENES) {
    const mem = bufferMemoria.get(bufferKey(sesionId, origen))
    if (mem) { map.set(origen, mem); continue }
    const p = bufferPath(sesionId, origen)
    try { if (existsSync(p)) map.set(origen, readFileSync(p)) } catch { /* ignorar */ }
  }
  return map
}

export function limpiarBuffers(sesionId: string): void {
  for (const origen of ORIGENES) {
    bufferMemoria.delete(bufferKey(sesionId, origen))
    const p = bufferPath(sesionId, origen)
    try { if (existsSync(p)) rmSync(p) } catch { /* ignorar */ }
  }
}
