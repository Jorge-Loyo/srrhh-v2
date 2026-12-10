import { useState } from 'react'
import type { Usuario } from '@srrhh/types'
import { useAuth } from '../../auth/hooks/useAuth'
import { useSetUsuarioActivo, useUsuarios } from '../hooks/useUsuarios'
import { UsuarioFormModal } from '../components/UsuarioFormModal'

type ModalState = { mode: 'create' } | { mode: 'edit'; usuario: Usuario } | null

// Búsqueda sin tildes ni mayúsculas; en el CUIL se ignoran guiones y espacios.
const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
function coincide(u: Usuario, q: string): boolean {
  if (!q) return true
  const texto = normalizar([u.username, u.nombre, u.apellido, u.email, u.rol].filter(Boolean).join(' '))
  const cuil = (u.cuil ?? '').replace(/\D/g, '')
  const qDigitos = q.replace(/\D/g, '')
  return normalizar(q).split(/\s+/).every((p) => texto.includes(p)) || (qDigitos.length >= 3 && cuil.includes(qDigitos))
}

export function AdminUsuariosPage() {
  const { user: currentUser } = useAuth()
  const [modal, setModal] = useState<ModalState>(null)
  const [busqueda, setBusqueda] = useState('')

  const { data: usuarios, isLoading, isError } = useUsuarios()
  const setActivo = useSetUsuarioActivo()
  const q = busqueda.trim()
  const filtrados = (usuarios ?? []).filter((u) => coincide(u, q))

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-primary text-2xl font-bold text-gray-900">Usuarios</h1>
        <button className="btn-primary" onClick={() => setModal({ mode: 'create' })}>
          + Nuevo usuario
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre, usuario o CUIL…"
          aria-label="Buscar usuarios"
          className="input w-80"
        />
        {usuarios && q && (
          <span className="text-sm text-gray-500">{filtrados.length} de {usuarios.length} usuarios</span>
        )}
      </div>

      <div className="bg-white rounded-lg shadow-sm overflow-hidden">
        {isLoading && <p className="p-6 text-sm text-gray-400">Cargando usuarios...</p>}
        {isError && <p className="p-6 text-sm text-danger">No se pudo cargar la lista de usuarios.</p>}

        {usuarios && (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-left">
              <tr>
                <th className="px-4 py-3 font-semibold">Usuario</th>
                <th className="px-4 py-3 font-semibold">Nombre</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">CUIL</th>
                <th className="px-4 py-3 font-semibold">Rol</th>
                <th className="px-4 py-3 font-semibold">Estado</th>
                <th className="px-4 py-3 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtrados.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium text-gray-800">{u.username}</td>
                  <td className="px-4 py-3 text-gray-600">
                    {`${u.apellido ?? ''} ${u.nombre ?? ''}`.trim() || '—'}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{u.email}</td>
                  <td className="px-4 py-3 text-gray-600">{u.cuil ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-600">{u.rol}</td>
                  <td className="px-4 py-3">
                    <span className={u.activo ? 'badge-success' : 'badge-default'}>
                      {u.activo ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => setModal({ mode: 'edit', usuario: u })}
                        className="btn-outline text-xs"
                      >
                        Editar
                      </button>
                      <button
                        disabled={setActivo.isPending || u.id === currentUser?.id}
                        title={u.id === currentUser?.id ? 'No podés desactivar tu propio usuario' : undefined}
                        onClick={() => setActivo.mutate({ id: u.id, activo: !u.activo })}
                        className={u.activo ? 'btn-danger' : 'btn-outline'}
                      >
                        {u.activo ? 'Desactivar' : 'Activar'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtrados.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-gray-400">
                    {q ? 'Ningún usuario coincide con la búsqueda.' : 'No hay usuarios cargados todavía.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {modal && (
        <UsuarioFormModal
          mode={modal.mode}
          usuario={modal.mode === 'edit' ? modal.usuario : undefined}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  )
}
