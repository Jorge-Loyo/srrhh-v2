import { describe, it, expect, vi } from 'vitest'
import { errorHandler } from '../shared/errors/error.handler.js'

function responder(error: Error) {
  const reply = { status: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis(), log: { error: vi.fn() } }
  errorHandler(error, {} as never, reply as never)
  return reply
}

describe('errorHandler con id mal formado', () => {
  it('responde 400 cuando Prisma no puede armar el UUID', () => {
    const e = Object.assign(new Error('Inconsistent column data: Error creating UUID, invalid length'), { code: 'P2023' })
    const reply = responder(e)
    expect(reply.status).toHaveBeenCalledWith(400)
    expect(reply.send).toHaveBeenCalledWith({ error: { code: 'ID_INVALIDO', message: 'El identificador no es válido' } })
  })

  it('otro dato inconsistente sigue siendo 500', () => {
    const e = Object.assign(new Error('Inconsistent column data: Could not convert value'), { code: 'P2023' })
    expect(responder(e).status).toHaveBeenCalledWith(500)
  })
})
