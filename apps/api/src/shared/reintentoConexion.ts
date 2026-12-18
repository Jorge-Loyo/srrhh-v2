// Reintento de consultas cuando Neon corta la conexión (P1001), cierra una conexión del pool (P1017) o el pool se agota (P2024).
// Reglas acordadas con Jorge (17/12/2026): solo esos códigos (P1017 se sumó el 18/12: Neon cierra las conexiones inactivas del pool), máx. 2 reintentos con espera
// creciente (~1 s y ~3 s) más variación al azar, tope de reintentos simultáneos, nunca dentro de
// transacciones interactivas, un log por reintento. Si el log muestra que ayuda poco, se saca.

const CODIGOS = new Set(['P1001', 'P1017', 'P2024'])
// El motor a veces informa el cierre sin código: 'Error in PostgreSQL connection: Error { kind: Closed }'.
const MENSAJE_CIERRE = /kind:\s*Closed|Server has closed the connection|terminating connection/i
const ESPERAS_MS = [1000, 3000]

export interface OpcionesReintento {
  dormir?: (ms: number) => Promise<void>
  log?: (datos: { codigo: string; intento: number; esperaMs: number }, msg: string) => void
  azar?: () => number
  maxSimultaneos?: number
}

function codigoDe(err: unknown): string | undefined {
  const e = err as { code?: unknown; errorCode?: unknown; message?: unknown } | null
  const c = e?.code ?? e?.errorCode
  if (typeof c === 'string') return c
  return typeof e?.message === 'string' && MENSAJE_CIERRE.test(e.message) ? 'P1017' : undefined
}

export function crearReintento(op: OpcionesReintento = {}) {
  const dormir = op.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const log = op.log ?? (() => {})
  const azar = op.azar ?? Math.random
  const tope = op.maxSimultaneos ?? 5
  let enReintento = 0

  return async function conReintento<T>(fn: () => Promise<T>, enTransaccion: boolean): Promise<T> {
    let intento = 0
    for (;;) {
      try {
        return await fn()
      } catch (err) {
        const codigo = codigoDe(err)
        if (enTransaccion || !codigo || !CODIGOS.has(codigo)) throw err
        if (intento >= ESPERAS_MS.length || enReintento >= tope) throw err
        const esperaMs = ESPERAS_MS[intento]! + Math.round(azar() * 500)
        intento++
        log({ codigo, intento, esperaMs }, 'Reintento de consulta por error de conexión')
        enReintento++
        try {
          await dormir(esperaMs)
        } finally {
          enReintento--
        }
      }
    }
  }
}
