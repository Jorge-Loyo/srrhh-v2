import type { DefinicionFormulario } from './tipos'

const SI_NO = ['Sí', 'No', 'A confirmar']

/**
 * Consultas a Supervisión de Concursos antes de confirmar la sesión del Actualizador
 * 17fd5b17 (carga del 28/12/2026). Detalle: .agents/tasks/preguntas_supervision_concursos_2026-12-29.md
 */
export const supervisionConcursos2026: DefinicionFormulario = {
  slug: 'supervision-concursos-2026-12',
  titulo: 'Consultas para Supervisión de Concursos – Carga 28/12/2026',
  descripcion:
    'Antes de confirmar la actualización de las planillas _Seguimiento Concursos CPH (3).xlsx y GO CONCURSOS ENF-TEC-SERV (3).xlsx, ' +
    'necesitamos validar los siguientes puntos. Hasta contar con las respuestas, la actualización no se confirma.',
  secciones: [
    {
      titulo: 'Sección 1: Concursos "Finalizados" con designado (6 casos)',
      descripcion: 'Ninguno figura todavía ocupando el cargo del concurso en el padrón (08/11/2026).',
      preguntas: [
        {
          id: 's1_estado_sin_posesion', tipo: 'opcion', otro: true,
          texto: 'ZAMPEDRI (CPH-G-06472, HGAIP), VARELA (CPH-J-POF-02187, HGAIP) y COWES (CPH-P-10554, HGAT): Mientras no tomen posesión del nuevo cargo, ¿cómo registramos el estado?',
          opciones: ['Dejar el cargo como "Vacante" y el concurso como "Finalizado con designado"'],
        },
        { id: 's1_fecha_posesion', tipo: 'parrafo', texto: 'Fecha estimada de toma de posesión / alta para ZAMPEDRI, VARELA y COWES' },
        {
          id: 's1_cowes', tipo: 'opcion',
          texto: 'COWES (HGAT, bioquímica): Hoy figura como jefa de residentes en HIFJM. ¿Es la misma persona y deja la residencia para tomar el cargo?',
          opciones: [
            'Sí, es la misma persona y deja la residencia',
            'Sí, es la misma persona pero mantiene la residencia / otra situación',
            'No es la misma persona',
          ],
        },
        {
          id: 's1_varela', tipo: 'opcion', opciones: SI_NO,
          texto: 'VARELA (CPH-J-POF-02187, HGAIP): Al asumir, ¿su cargo actual de médica de planta (CPH-P-02697) queda vacante y va a concurso?',
        },
        {
          id: 's1_zampedri', tipo: 'opcion', opciones: SI_NO,
          texto: 'ZAMPEDRI (CPH-G-06472, HGAIP): Al asumir, ¿su cargo actual de guardia (SG-01055) queda vacante?',
        },
        {
          id: 's1_no_padron', tipo: 'parrafo',
          texto: 'BERRETA BEROLINI (CPH-G-06473), CEVALLOS RIOS (CPH-P-10560) y GITARD (CPH-P-10605): No figuran en el padrón. ¿Son ingresos nuevos al GCBA, tienen resolución y fecha estimada de alta?',
        },
        {
          id: 's1_cevallos_cuil', tipo: 'opcion',
          texto: 'CEVALLOS RIOS (CUIL 20-95888872-5): ¿Confirman que el CUIL es definitivo (sin cambio pendiente por extranjero)?',
          opciones: ['Sí, es definitivo', 'No, tiene cambio pendiente / provisional', 'A verificar'],
        },
        {
          id: 's1_resoluciones', tipo: 'parrafo',
          texto: 'Números de resolución de designación (RESOL/RS) para los 6 casos (o confirmar si los cargarán en la planilla)',
        },
      ],
    },
    {
      titulo: 'Sección 2: Concursos "Finalizados" o "Suspendidos" sin designado (12 casos)',
      preguntas: [
        {
          id: 's2_designados', tipo: 'parrafo',
          texto: 'Designados o desiertos (CPH y Enfermería): Indicar nombre, CUIL y EE de designación para los 11 concursos marcados como Finalizado (o aclarar si alguno quedó desierto)',
          ayuda:
            'CPH-G-06466 (HGAIP) / CPH-G-06477 (HGAIP) / CPH-G-06494 (HGAJAF) / CPH-J-POF-02274 (IRPS) / CPH-J-POF-02275 (IRPS) / CPH-P-10491 (HGAP)\n' +
            'ENF-11156 (HGATA) / ENF-11159 (HGNRG) / ENF-11187 (HRRMF) / ENF-11253 (HGAIP) / ENF-11346 (HGAVS)',
        },
        {
          id: 's2_enf_fuente', tipo: 'corto',
          texto: 'Enfermería (ENF-11156, 11159, 11187, 11253, 11346): Como la planilla no tiene columna de designado, ¿dónde podemos consultar quién quedó designado en cada uno?',
        },
        {
          id: 's2_suspendido', tipo: 'parrafo',
          texto: 'CPH-P-10781 (SSAPAC – Suspendido): ¿Por qué se suspende? ¿Se reabre más adelante o se da de baja el cargo?',
        },
      ],
    },
    {
      titulo: 'Sección 3: Concursos "POU A POF" – Ampliación 2026 (28 casos)',
      descripcion: 'Todos vinculados al EX-2026-55381458-GCABA-DGAYDRH.',
      archivo: { texto: 'Adjuntar el anexo / IF del EX-2026-55381458 (opcional, PDF, imagen, Excel o Word, hasta 10 MB)' },
      preguntas: [
        {
          id: 's3_anexo', tipo: 'parrafo',
          texto: 'Anexo / IF del EX-2026-55381458: ¿Pueden adjuntar o indicar dónde encontrar el listado que detalla qué cargo POU pasa a POF en cada concurso?',
        },
        {
          id: 's3_multiples_vacantes', tipo: 'parrafo',
          texto: 'Casos con más de un cargo vacante (ej. HGAIP anestesiología, HGACA cardiología, HGAIP ortopedia): ¿cuál cargo POU exacto pasa a planta en cada uno?',
        },
        {
          id: 's3_hgata_cardio', tipo: 'parrafo',
          texto: 'HGATA – Cardiología (2 concursos y 1 solo cargo vacante: CPH-G-07358): ¿De qué cargo sale el segundo concurso? ¿Es un cargo hoy ocupado cuyo titular pasa a planta?',
        },
        {
          id: 's3_sin_vacante', tipo: 'parrafo',
          texto: 'Especialidades sin vacante o sin fila en la norma POU (HGACD gastro/derma/endocrino, HGAIP psiquiatría/farmacia/entre otras, HGATA, HGAVS, HIFJM): ¿de qué cargo POU sale cada uno? ¿Puede salir de otra especialidad, otro hospital o un cargo ocupado?',
        },
        {
          id: 's3_farmacia', tipo: 'opcion', opciones: SI_NO,
          texto: 'HGAIP – Farmacia (CPH-G-06480): Está vacante pero no figura como fila en la norma POU del HGAIP. ¿Es ese el cargo que pasa a planta?',
        },
        {
          id: 's3_axb', tipo: 'corto',
          texto: 'Etiqueta "AxB" (presente en 17 de los 28 concursos): ¿Qué significa y si cambia algo en la vinculación?',
        },
        {
          id: 's3_circuito', tipo: 'opcion', otro: true,
          texto: 'Circuito de pasaje: Al finalizar el concurso, se da de baja el cargo POU en la norma y se crea el cargo de planta (CPH-P) con el designado. ¿Es correcto?',
          opciones: ['Sí, es correcto'],
          ayuda: 'Si no es correcto, especificarlo en "Otro".',
        },
      ],
    },
    {
      titulo: 'Sección 4: HNJTB y HMOMC (casos puntuales)',
      preguntas: [
        {
          id: 's4_hnjtb', tipo: 'opcion',
          texto: 'HNJTB (EX-2026-57746387 vs. EX-2026-47348513): Ambos figuran para la misma baja (EX-2026-47107260-GCABA-HNJTB / rol 001562831-3). ¿Qué corresponde?',
          opciones: [
            'El EX-2026-57746387 reemplaza al anterior (actualizar el cargo CPH-J-POF-02262)',
            'Son dos concursos distintos (indicar abajo de qué baja sale el segundo)',
          ],
        },
        {
          id: 's4_hnjtb_baja', tipo: 'corto',
          texto: 'Si en HNJTB son dos concursos distintos: ¿De qué baja o vacante sale el segundo cargo?',
        },
        {
          id: 's4_hmomc', tipo: 'parrafo',
          texto: 'HMOMC – Medicina nuclear (EX-2026-28188021): Ese EE ya dio origen a ENF-11387. ¿La ampliación incluye más de un cargo (enfermería + médico) o el de medicina nuclear sale de otra baja?',
        },
      ],
    },
    {
      titulo: 'Sección 5: Cambios de datos de cargo (125 filas)',
      preguntas: [
        {
          id: 's5_cambios', tipo: 'opcion',
          texto: 'Cambios llamativos detectados (TEC-03908, ENF-11535, CPH-P-10797, CPH-P-11152): ¿Son correcciones intencionales o errores de carga?',
          opciones: ['Son errores de carga en la planilla', 'Son correcciones intencionales', 'Mixto (detallar abajo)'],
          ayuda:
            'TEC-03908 (HGAJAF): puesto Técnico en farmacia → Técnico en radiología · ENF-11535 (HRRMF): Licenciado en enfermería → Técnico en prácticas cardiológicas · ' +
            'CPH-P-10797 (SSAPAC): Tocoginecología → Oftalmología · CPH-P-11152 (HGAT): Psicólogo de planta → Psicólogo de guardia, vinculado a CPH-G-06925',
        },
        { id: 's5_detalle', tipo: 'parrafo', texto: 'Detalle de los casos mixtos / aclaraciones' },
        {
          id: 's5_enf_atp', tipo: 'parrafo',
          texto: 'ENF-ATP-00812 a 00817 (HGNRG): ¿Qué significa vincular un cargo ATP a una jefatura (ENF-J-00528, ENF-J-00517) o a ENF-07331? ¿Fue un error de columna?',
        },
        {
          id: 's5_regla', tipo: 'opcion',
          texto: 'Regla general para próximas cargas: ¿La planilla es fuente válida para modificar datos del cargo (puesto, especialidad, vínculos) o solo para el estado del concurso?',
          opciones: [
            'Solo para el estado del concurso (ignorar cambios de datos del cargo)',
            'También es fuente válida para puesto, especialidad y vínculos',
          ],
        },
      ],
    },
  ],
}

export const FORMULARIOS: Record<string, DefinicionFormulario> = {
  [supervisionConcursos2026.slug]: supervisionConcursos2026,
}
