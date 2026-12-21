import { describe, expect, it } from 'vitest'
import { cookieRefreshOpts, esTokenDeRefresh, payloadRefresh, REFRESH_COOKIE } from '../modules/auth/auth.refresh.js'

describe('token de renovación (refresh)', () => {
  it('el payload lleva el id del usuario y la marca de refresh', () => {
    expect(payloadRefresh('u1')).toEqual({ id: 'u1', tipo: 'refresh' })
  })

  it('reconoce un token de refresh y no uno de acceso', () => {
    expect(esTokenDeRefresh({ id: 'u1', tipo: 'refresh' })).toBe(true)
    expect(esTokenDeRefresh({ id: 'u1', username: 'x', rolSlug: 'admin' })).toBe(false)
    expect(esTokenDeRefresh(null)).toBe(false)
    expect(esTokenDeRefresh('texto')).toBe(false)
  })
})

describe('cookie de refresh', () => {
  it('en producción: httpOnly, Secure y SameSite=None (el front está en otro sitio)', () => {
    expect(cookieRefreshOpts(604800, true)).toEqual({
      httpOnly: true, secure: true, sameSite: 'none', path: '/api/v1/auth', maxAge: 604800,
    })
  })
  it('en desarrollo: httpOnly, sin Secure y SameSite=Lax (localhost es el mismo sitio)', () => {
    expect(cookieRefreshOpts(60, false)).toEqual({
      httpOnly: true, secure: false, sameSite: 'lax', path: '/api/v1/auth', maxAge: 60,
    })
  })
  it('el nombre de la cookie es el que ya espera el logout', () => {
    expect(REFRESH_COOKIE).toBe('srrhh_rt')
  })
})
