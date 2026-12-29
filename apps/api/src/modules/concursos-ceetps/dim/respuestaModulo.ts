// Respuesta del módulo Concursos CEETPS (forma ConcursoCeetps del Sprint 27) armada desde dim_*.
// El wizard del módulo no cambia: recibe los mismos campos que antes (ver CEETPS_MODULO_SOBRE_DIM.md).
import { documentoOrigenDeConcurso } from '@srrhh/types'
import { prisma } from '../../../shared/prisma.js'
import { getConcursoDimDetalle } from '../../../dominio/concursos/etapa1.service.js'
import { quitarTrazasEtl } from '../observaciones.js'
import { cargarCeetpsDim, concursoDeDatos, estadoDelModulo, type ConcursoCeetpsDim } from './ceetpsDim.js'

/** Motivo de dim_concurso → motivo del concurso del Sprint 27 (el wizard solo distingue 'nuevo_cargo'). */
const MOTIVO_MODULO: Record<string, string> = {
  baja: 'alta_por_baja',
  nuevo_cargo: 'nuevo_cargo',
  retencion: 'retencion_de_cargo',
  ampliacion: 'cobertura_dotacion',
}
export const motivoDelModulo = (motivoOrigen: string | null) =>
  motivoOrigen ? (MOTIVO_MODULO[motivoOrigen] ?? motivoOrigen) : null

/** Campos propios del concurso (sin relaciones): los de dim_concurso_ceetps con los nombres del Sprint 27. */
export function camposDelModulo(c: ConcursoCeetpsDim, datos: ConcursoCeetpsDim = c) {
  const { estado, subEstado } = estadoDelModulo(c)
  const h = c.ceetps
  return {
    ...h,
    id: c.id,
    concursoId: c.id,
    cargoId: c.codigoCargo ?? '',
    hospitalId: c.efector,
    escalafonId: c.codigoRegistro,
    estado,
    subEstado,
    expedienteConcurso: h.expedienteConcurso ?? c.eeConcurso,
    insalRechazados: h.insalRechazados ?? [],
    cronograma: (h.cronograma ?? {}) as Record<string, string | null>,
    // D6: lugares del jurado y puntajes mínimos son los del concurso principal.
    juradoCantTitulares: datos.ceetps.juradoCantTitulares,
    juradoCantSuplentes: datos.ceetps.juradoCantSuplentes,
    puntajeMinimoExamen: datos.ceetps.puntajeMinimoExamen,
    puntajeMinimoCv: datos.ceetps.puntajeMinimoCv,
    puntajeMinimoEntrevista: datos.ceetps.puntajeMinimoEntrevista,
    observaciones: quitarTrazasEtl(h.observaciones),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  }
}

/** GET /:id — concurso completo con las relaciones que lee el wizard (concurso, cargo, baja, hospital, carrera). */
export async function respuestaModulo(id: string) {
  // Todo en paralelo (cada consulta es un viaje a Neon): el detalle no depende del concurso cargado acá,
  // y el efector ya viene en el detalle.
  const cargado = cargarCeetpsDim(prisma, id)
  const [c, datos, d, etiquetas, personaDesignada] = await Promise.all([
    cargado,
    cargado.then((c) => concursoDeDatos(prisma, c)),
    getConcursoDimDetalle('ceetps', id),
    prisma.dimEtiquetaConcurso.findMany({ where: { concursoId: id }, include: { etiqueta: true } }),
    cargado.then((c) => (c.ceetps.personaDesignadaId ? prisma.persona.findUnique({ where: { id: c.ceetps.personaDesignadaId } }) : null)),
  ])
  const efector = d.efectorRel
  const h = c.ceetps
  const motivoConcurso = motivoDelModulo(c.motivoOrigen)
  // Solo la persona que viene del rol de la baja; el "último ocupante del cargo" no es la persona de la baja
  // (si el concurso no tiene rol de baja, termina siendo el propio designado).
  const personaBaja = d.baja.persona?.fuente === 'baja' ? { apellidoNombre: d.baja.persona.apellidoNombre, cuil: d.baja.persona.cuil } : null
  const hospital = { id: c.efector, sigla: c.efector, nombre: efector?.nombre ?? c.efector }
  return {
    ...camposDelModulo(c, datos),
    concurso: {
      id: c.id,
      motivoConcurso,
      // La autorización del cargo nuevo es de la etapa 1 (Gestión de Cargos): pasada la etapa 1 cuenta como autorizado.
      autorizadoAt: c.estado === 'no_iniciado' ? null : (h.fechaAutorizacion ?? c.updatedAt),
      expediente: d.eeConcurso,
      fechaVacante: h.fechaBaja,
      hospital,
      cargo: {
        codigo: c.codigoCargo ?? '',
        literalPuesto: d.puesto?.nombre ?? d.cargo?.tipoCargo ?? null,
        especialidad: d.especialidadConcurso?.nombre ?? d.cargo?.especialidad ?? null,
        descripcionRepa: null,
        expediente: c.eeCreacion,
        fechaDesde: null,
      },
      persona: personaBaja,
      baja: {
        eeBaja: c.eeBaja,
        fechaBaja: h.fechaBaja,
        docRespaldatoria: c.docRespaldatoria,
        tipificadorOrigen: h.tipificadorOrigen,
        partidaPresupuestaria: c.partidaPresupuestaria,
        cargaHoraria: c.cargaHoraria,
        fechaPaseParalelo: c.fechaPaseParalelo,
        observaciones: null,
        persona: personaBaja,
      },
    },
    hospital,
    escalafon: { id: c.codigoRegistro, nombre: d.carrera?.litCodReg ?? c.codigoRegistro },
    personaDesignada,
    etiquetas: etiquetas.map((e) => ({ etiqueta: e.etiqueta })),
    // La autorización (etapa 1) y la corrección de tipo (D4) no se gestionan desde el módulo.
    autorizacionPendiente: null,
    ultimaAutorizacionRechazada: null,
    correccionesTipo: [],
    documentoOrigen: documentoOrigenDeConcurso({
      motivoConcurso,
      eeBaja: c.eeBaja,
      expedienteConcurso: d.eeConcurso,
      expedienteCargo: c.eeCreacion,
    }),
  }
}
