import type { CodigoRegistro, Escalafon, Hospital, PuestoCatalogoEspecialidad } from '@srrhh/types'
import {
  useHospitales,
  useEscalafones,
  useCodigosRegistro,
  usePuestosCargoNormalizados,
  useEspecialidadesDePuestoId,
} from '@/shared/hooks/useCatalogos'
import { ComboBuscable } from '@/shared/components/selectores/ComboBuscable'
import { opcionesCarreraConCodigosSeparados } from '@/shared/lib/carreraEtiqueta'
import { escalafonLabel } from '@/shared/lib/escalafonLabel'
import { hospitalLabel } from '@/shared/lib/hospitalLabel'
import { capitalizar } from '@/shared/lib/utils'
import { sinPuestoSinEspecificar } from '@/shared/lib/puestoSinEspecificar'

// Valores actuales de la cascada de filtros del catálogo. Todos strings (ids)
// o '' cuando no hay selección — pensado para conectarse a searchParams.
export interface FiltrosCatalogoValores {
  reparticionId: string // (efector/hospital — se muestra como "Repartición")
  escalafonId: string
  // S25: código de registro puntual dentro del escalafón (ej. CPH → 22 ó 37).
  codigoRegistroId: string
  modalidad: '' | 'pof' | 'pou'
  puestoCargoId: string
  especialidadPuestoId: string
}

interface FiltrosCatalogoProps {
  valores: FiltrosCatalogoValores
  onChange: (cambios: Partial<FiltrosCatalogoValores>) => void
  // Permite ocultar el selector de repartición donde no aplique.
  mostrarReparticion?: boolean
  // Permite ocultar el nivel de especialidad (ej. CEETPS, cuyo concurso no
  // guarda especialidad — solo puesto solicitado).
  mostrarEspecialidad?: boolean
  // Permite ocultar el desplegable de modalidad (POF/POU), ej. en /cargos.
  mostrarModalidad?: boolean
  // Clase extra para el contenedor.
  className?: string
}

// Componente de filtros por CATÁLOGO, reutilizable en toda la app (S21).
// Cascada: Repartición · Escalafón → Modalidad → Puesto → Especialidad.
// - Los datos salen del CATÁLOGO (no de cargos cargados): los desplegables se
//   llenan aunque no haya padrón importado.
// - Puesto y especialidad se muestran capitalizados (en la BD están en
//   minúscula — normalizados en S21); es solo presentación.
// - Es un componente CONTROLADO: no maneja su propio estado, recibe `valores`
//   y emite `onChange` con los cambios (la página los sincroniza con la URL).
//   Al cambiar un nivel superior, resetea los inferiores vía `onChange`.
export function FiltrosCatalogo(props: FiltrosCatalogoProps) {
  const { escalafonId, modalidad, puestoCargoId } = props.valores
  const { data: hospitales } = useHospitales()
  // paraNuevaAlta=true → escalafones del catálogo (se llenan sin padrón).
  const { data: escalafones } = useEscalafones(true)
  // S25: códigos de registro del escalafón elegido (ej. CPH → 22 y 37). Un
  // escalafón canónico engloba varios códigos de registro; este nivel deja
  // acotar a uno puntual. El catálogo completo se filtra en memoria por
  // escalafonId (no cambia seguido, cache de TanStack alcanza).
  const { data: codigosRegistro } = useCodigosRegistro()
  const { data: puestos } = usePuestosCargoNormalizados(
    escalafonId || undefined,
    modalidad || undefined,
  )
  // Especialidades del puesto EXACTO por id (no por nombre): evita el bug de
  // puestos homónimos donde el filtro por especialidad no coincidía.
  const { data: especialidades } = useEspecialidadesDePuestoId(puestoCargoId || undefined)
  return (
    <FiltrosCatalogoView
      {...props}
      catalogo={{
        hospitales: hospitales ?? [],
        escalafones: escalafones ?? [],
        codigosRegistro: codigosRegistro ?? [],
        puestos: puestos ?? [],
        especialidades: especialidades ?? [],
      }}
    />
  )
}

// Datos que pinta la cascada (ya filtrados: `puestos` por escalafón/modalidad y
// `especialidades` por puesto). Los provee el wrapper de arriba (catálogo legacy)
// o la pantalla de Personas (catálogo dim_*, ver usePersonasCatalogos).
export interface CatalogoFiltros {
  hospitales: Pick<Hospital, 'id' | 'sigla' | 'nombre'>[]
  escalafones: Escalafon[]
  codigosRegistro: CodigoRegistro[]
  puestos: { id: string; nombre: string }[]
  especialidades: PuestoCatalogoEspecialidad[]
}

// Vista presentacional de la cascada (sin hooks): mismo JSX para cualquier
// fuente de catálogo.
export function FiltrosCatalogoView({
  valores,
  onChange,
  catalogo,
  mostrarReparticion = true,
  mostrarEspecialidad = true,
  mostrarModalidad = true,
  className,
}: FiltrosCatalogoProps & { catalogo: CatalogoFiltros }) {
  const { reparticionId, escalafonId, codigoRegistroId, modalidad, puestoCargoId, especialidadPuestoId } = valores
  const hospitales = catalogo.hospitales
  const escalafones = catalogo.escalafones
  const codigosRegistro = catalogo.codigosRegistro
  const puestosLista = sinPuestoSinEspecificar(catalogo.puestos)
  const especialidadesLista = catalogo.especialidades
  const escalafonesOrdenados = [...escalafones].sort((a, b) =>
    escalafonLabel(a.nombre).localeCompare(escalafonLabel(b.nombre), 'es'),
  )

  // Cambios que resetean la cascada inferior:
  const cambiarEscalafon = (id: string) =>
    onChange({ escalafonId: id, codigoRegistroId: '', modalidad: '', puestoCargoId: '', especialidadPuestoId: '' })
  // La CPH se elige ya por código de registro (22 ó 37): value `cr:{id}`.
  const crDeCarrera = codigoRegistroId
    ? codigosRegistro.find((cr) => cr.id === codigoRegistroId && cr.escalafonId === escalafonId)
    : undefined
  const carreraSeleccionada = !escalafonId ? [] : crDeCarrera ? [`cr:${crDeCarrera.id}`] : [escalafonId]
  const elegirCarrera = (v: string) => {
    if (v.startsWith('cr:')) {
      const cr = codigosRegistro.find((x) => x.id === v.slice(3))
      if (cr) {
        onChange({ escalafonId: cr.escalafonId, codigoRegistroId: cr.id, modalidad: '', puestoCargoId: '', especialidadPuestoId: '' })
        return
      }
    }
    cambiarEscalafon(v)
  }
  const cambiarModalidad = (m: string) =>
    onChange({ modalidad: (m as '' | 'pof' | 'pou'), puestoCargoId: '', especialidadPuestoId: '' })
  const cambiarPuesto = (id: string) =>
    onChange({ puestoCargoId: id, especialidadPuestoId: '' })

  const selectCls =
    'h-10 px-3 border border-gray-300 rounded focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary'

  return (
    <div className={`flex flex-wrap gap-3 ${className ?? ''}`}>
      {mostrarReparticion && (
        <select
          value={reparticionId}
          onChange={(e) => onChange({ reparticionId: e.target.value })}
          className={selectCls}
        >
          <option value="">Todas las reparticiones</option>
          {hospitales.map((h) => (
            <option key={h.id} value={h.id}>
              {hospitalLabel(h)}
            </option>
          ))}
        </select>
      )}

      <div>
        <ComboBuscable
          modo="unico"
          label="" anchoAuto
          options={opcionesCarreraConCodigosSeparados(escalafones, codigosRegistro)}
          selected={carreraSeleccionada}
          onChange={(v) => elegirCarrera(v[0] ?? '')}
          placeholder="Todas las carreras"
        />
      </div>

      {mostrarModalidad && escalafonId && (
        <select value={modalidad} onChange={(e) => cambiarModalidad(e.target.value)} className={selectCls}>
          <option value="">Todas las modalidades</option>
          <option value="pof">Planta (POF)</option>
          <option value="pou">Guardia (POU)</option>
        </select>
      )}

      {escalafonId && (
        <div>
          <ComboBuscable
            modo="unico"
            label="" anchoAuto
            options={puestosLista.map((p) => ({ value: p.id, label: capitalizar(p.nombre) }))}
            selected={puestoCargoId ? [puestoCargoId] : []}
            onChange={(v) => cambiarPuesto(v[0] ?? '')}
            placeholder="Todos los puestos"
          />
        </div>
      )}

      {mostrarEspecialidad && puestoCargoId && especialidadesLista.length > 0 && (
        <div>
          <ComboBuscable
            modo="unico"
            label="" anchoAuto
            options={especialidadesLista.map((esp) => ({ value: esp.id, label: capitalizar(esp.nombre) }))}
            selected={especialidadPuestoId ? [especialidadPuestoId] : []}
            onChange={(v) => onChange({ especialidadPuestoId: v[0] ?? '' })}
            placeholder="Todas las especialidades"
          />
        </div>
      )}
    </div>
  )
}
