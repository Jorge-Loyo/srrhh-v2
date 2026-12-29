import type { DefinicionFormulario } from './tipos'

const SI_NO = ['Sí', 'No', 'A confirmar']

/**
 * Datos de las 6 personas designadas (planilla del 28/12/2026) cruzados con el padrón del 08/11/2026.
 * Se muestran como ayuda en cada pregunta para que quien responde pueda buscar a la persona.
 */
const DATOS_ZAMPEDRI =
  'ZAMPEDRI, Ana Laura · CUIL 27-37975361-8 · EE designación EX-2026-40634106-GCABA-DGAYDRH\n' +
  'Padrón: SG-01055 (HGAIP) · idSIAL 001711704-4'
const DATOS_VARELA =
  'VARELA, María Eugenia (nombre en la planilla) · CUIL 23-34430439-4 · EE designación EX-2026-51150662-GCABA-DGAYDRH\n' +
  'Padrón: ese CUIL figura como "Varela, María Julia" en CPH-P-02697 (HGAIP) · idSIAL 001584644-4. ' +
  'El nombre no coincide: indicar cuál es el correcto.'
const DATOS_COWES =
  'COWES, Jazmín Ayelén · CUIL 27-39810377-2 · EE designación EX-2026-48161814-GCABA-DGAYDRH\n' +
  'Padrón: RES-000987 (HIFJM, residente) · idSIAL 001773090-2'
const DATOS_BERRETA =
  'BERRETA BEROLINI, Milagros María · CUIL 27-38464327-8 · EE designación EX-2026-45894893-GCABA-DGAYDRH\n' +
  'Padrón: no figura (sin idSIAL)'
const DATOS_CEVALLOS =
  'CEVALLOS RIOS, Richard Ismael · CUIL 20-95888872-5 · EE designación EX-2026-46914130-GCABA-DGAYDRH\n' +
  'Padrón: no figura (sin idSIAL)'
const DATOS_GITARD =
  'GITARD, Lucía · CUIL 27-36727963-5 · EE designación EX-2026-49676501-GCABA-DGAYDRH\n' +
  'Padrón: no figura (sin idSIAL)'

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
          ayuda:
            'Datos para identificar a cada persona:\n' +
            `• ${DATOS_ZAMPEDRI}\n• ${DATOS_VARELA}\n• ${DATOS_COWES}\n` +
            'Los cargos del concurso (CPH-G-06472, CPH-J-POF-02187 y CPH-P-10554) figuran vacantes en el padrón, sin idSIAL.',
        },
        {
          id: 's1_fecha_posesion', tipo: 'parrafo', texto: 'Fecha estimada de toma de posesión / alta para ZAMPEDRI, VARELA y COWES',
          ayuda: `• ${DATOS_ZAMPEDRI}\n• ${DATOS_VARELA}\n• ${DATOS_COWES}`,
        },
        {
          id: 's1_cowes', tipo: 'opcion',
          texto: 'COWES (HGAT, bioquímica): Hoy figura como jefa de residentes en HIFJM. ¿Es la misma persona y deja la residencia para tomar el cargo?',
          opciones: [
            'Sí, es la misma persona y deja la residencia',
            'Sí, es la misma persona pero mantiene la residencia / otra situación',
            'No es la misma persona',
          ],
          ayuda: DATOS_COWES,
        },
        {
          id: 's1_varela', tipo: 'opcion', opciones: SI_NO,
          texto: 'VARELA (CPH-J-POF-02187, HGAIP): Al asumir, ¿su cargo actual de médica de planta (CPH-P-02697) queda vacante y va a concurso?',
          ayuda: DATOS_VARELA,
        },
        {
          id: 's1_zampedri', tipo: 'opcion', opciones: SI_NO,
          texto: 'ZAMPEDRI (CPH-G-06472, HGAIP): Al asumir, ¿su cargo actual de guardia (SG-01055) queda vacante?',
          ayuda: DATOS_ZAMPEDRI,
        },
        {
          id: 's1_no_padron', tipo: 'parrafo',
          texto: 'BERRETA BEROLINI (CPH-G-06473), CEVALLOS RIOS (CPH-P-10560) y GITARD (CPH-P-10605): No figuran en el padrón. ¿Son ingresos nuevos al GCBA, tienen resolución y fecha estimada de alta?',
          ayuda: `• ${DATOS_BERRETA}\n• ${DATOS_CEVALLOS}\n• ${DATOS_GITARD}`,
        },
        {
          id: 's1_cevallos_cuil', tipo: 'opcion',
          texto: 'CEVALLOS RIOS (CUIL 20-95888872-5): ¿Confirman que el CUIL es definitivo (sin cambio pendiente por extranjero)?',
          opciones: ['Sí, es definitivo', 'No, tiene cambio pendiente / provisional', 'A verificar'],
          ayuda: DATOS_CEVALLOS,
        },
        {
          id: 's1_resoluciones', tipo: 'parrafo',
          texto: 'Números de resolución de designación (RESOL/RS) para los 6 casos (o confirmar si los cargarán en la planilla)',
          ayuda:
            `• ${DATOS_ZAMPEDRI}\n• ${DATOS_BERRETA}\n• ${DATOS_VARELA}\n• ${DATOS_COWES}\n• ${DATOS_CEVALLOS}\n• ${DATOS_GITARD}`,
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
            'La planilla no trae designado. Para buscar cada caso (los cargos CPH figuran vacantes en el padrón, sin ocupante ni idSIAL):\n' +
            '• CPH-G-06466 (HGAIP, emergentología) · EE concurso EX-2025-53287343-GCABA-DGAYDRH · EE baja EX-2025-53264580-GCABA-DGAYDRH\n' +
            '• CPH-G-06477 (HGAIP, cirugía general) · EE concurso EX-2026-34517868-GCABA-DGAYDRH · EE baja EX-2026-34499899-GCABA-HGAIP\n' +
            '• CPH-G-06494 (HGAJAF, pediatría) · EE concurso EX-2026-23907662-GCABA-DGAYDRH · EE baja EX-2026-23378240-GCABA-HGAJAF\n' +
            '• CPH-J-POF-02274 (IRPS, odontología general) · EE concurso EX-2026-26470150-GCABA-DGAYDRH · EE baja EX-2026-16439309-GCABA-IRPS\n' +
            '• CPH-J-POF-02275 (IRPS, cirugía general) · EE concurso EX-2026-36679287-GCABA-DGAYDRH · EE baja EX-2026-30875099-GCABA-IRPS\n' +
            '• CPH-P-10491 (HGAP, ortopedia y traumatología) · EE concurso EX-2026-35129038-GCABA-DGAYDRH · EE baja EX-2026-34889718-GCABA-HGAP\n' +
            '• ENF-11156 (HGATA) · EE concurso EX-2026-32489632-GCABA-DGAYDRH · EE baja EX-2026-30695643-GCABA-HGATA\n' +
            '• ENF-11159 (HGNRG) · EE concurso EX-2026-08759279-GCABA-DGAYDRH · EE baja EX-2026-01936306-GCABA-HGNRG\n' +
            '• ENF-11187 (HRRMF) · EE concurso EX-2026-38085262-GCABA-DGAYDRH · EE baja EX-2026-36006826-GCABA-HRRMF\n' +
            '• ENF-11253 (HGAIP) · EE concurso EX-2025-28919842-GCABA-DGAYDRH · EE baja EX-2025-28538179-GCABA-HGAIP\n' +
            '• ENF-11346 (HGAVS) · EE concurso EX-2026-28142851-GCABA-DGAYDRH · EE baja EX-2026-17528623-GCABA-HGAVS',
        },
        {
          id: 's2_enf_fuente', tipo: 'corto',
          texto: 'Enfermería (ENF-11156, 11159, 11187, 11253, 11346): Como la planilla no tiene columna de designado, ¿dónde podemos consultar quién quedó designado en cada uno?',
          ayuda:
            'EE de cada concurso:\n' +
            '• ENF-11156 (HGATA) · EX-2026-32489632-GCABA-DGAYDRH\n' +
            '• ENF-11159 (HGNRG) · EX-2026-08759279-GCABA-DGAYDRH\n' +
            '• ENF-11187 (HRRMF) · EX-2026-38085262-GCABA-DGAYDRH\n' +
            '• ENF-11253 (HGAIP) · EX-2025-28919842-GCABA-DGAYDRH\n' +
            '• ENF-11346 (HGAVS) · EX-2026-28142851-GCABA-DGAYDRH',
        },
        {
          id: 's2_suspendido', tipo: 'parrafo',
          texto: 'CPH-P-10781 (SSAPAC – Suspendido): ¿Por qué se suspende? ¿Se reabre más adelante o se da de baja el cargo?',
          ayuda:
            'CPH-P-10781 (SSAPAC, médico de planta · medicina general y/o familiar) · EE concurso EX-2025-21575825-GCABA-DGAYDRH · ' +
            'EE baja EX-2025-20373604-GCABA-SSAPAC · El cargo figura vacante en el padrón, sin idSIAL.',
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
          ayuda:
            'Los cargos POU vacantes que figuran en el padrón no tienen ocupante ni idSIAL (CPH-G-07289, 07290 y 07328 todavía no figuran). Se identifican por código y por el EE del concurso:\n' +
            '• HGACA, cardiología (ecocardiograma) · EE concurso EX-2026-55758984-GCABA-DGAYDRH · Cargos: CPH-G-06390, CPH-G-06772, CPH-G-06773, CPH-G-07289, CPH-G-07290\n' +
            '• HGAIP, anestesiología · EE concurso EX-2026-55799411-GCABA-DGAYDRH · Cargos: CPH-G-06463, 06464, 06465, 06467, 06468, 06475, 06814\n' +
            '• HGAIP, ortopedia y traumatología · EE concurso EX-2026-55797449-GCABA-DGAYDRH · Cargos: CPH-G-06476, CPH-G-07328\n' +
            '• HGAPP, cardiología (ecocardiograma) · EE concurso EX-2026-55762840-GCABA-DGAYDRH · Cargo: CPH-G-06572\n' +
            '• HGNRG, cardiología · EE concurso EX-2026-55775915-GCABA-DGAYDRH · Cargo: CPH-G-06677',
        },
        {
          id: 's3_hgata_cardio', tipo: 'parrafo',
          texto: 'HGATA – Cardiología (2 concursos y 1 solo cargo vacante: CPH-G-07358): ¿De qué cargo sale el segundo concurso? ¿Es un cargo hoy ocupado cuyo titular pasa a planta?',
          ayuda:
            'Los dos concursos de HGATA, cardiología:\n' +
            '• EE concurso EX-2026-55743842-GCABA-DGAYDRH\n' +
            '• EE concurso EX-2026-55739475-GCABA-DGAYDRH\n' +
            'El cargo vacante CPH-G-07358 todavía no figura en el padrón del 08/11/2026 (sin idSIAL).',
        },
        {
          id: 's3_sin_vacante', tipo: 'parrafo',
          texto: 'Especialidades sin vacante o sin fila en la norma POU (HGACD gastro/derma/endocrino, HGAIP psiquiatría/farmacia/entre otras, HGATA, HGAVS, HIFJM): ¿de qué cargo POU sale cada uno? ¿Puede salir de otra especialidad, otro hospital o un cargo ocupado?',
          ayuda:
            'EE de cada concurso:\n' +
            '• HGACD, gastroenterología · EX-2026-55759563-GCABA-DGAYDRH\n' +
            '• HGACD, dermatología · EX-2026-55756951-GCABA-DGAYDRH\n' +
            '• HGACD, endocrinología · EX-2026-55752215-GCABA-DGAYDRH\n' +
            '• HGACA, gastroenterología · EX-2026-55760733-GCABA-DGAYDRH\n' +
            '• HGAIP, psiquiatría · EX-2026-55796525-GCABA-DGAYDRH\n' +
            '• HGAIP, endocrinología · EX-2026-55766838-GCABA-DGAYDRH\n' +
            '• HGAIP, nefrología · EX-2026-55768232-GCABA-DGAYDRH\n' +
            '• HGAIP, oncología · EX-2026-55765156-GCABA-DGAYDRH\n' +
            '• HGAIP, otorrinolaringología · EX-2026-55797948-GCABA-DGAYDRH\n' +
            '• HGAIP, psicología clínica · EX-2026-55795604-GCABA-DGAYDRH\n' +
            '• HGAIP, terapia ocupacional · EX-2026-55794163-GCABA-DGAYDRH\n' +
            '• HGAIP, trabajo social · EX-2026-55795239-GCABA-DGAYDRH\n' +
            '• HGAIP, urología infantil · EX-2026-55797009-GCABA-DGAYDRH\n' +
            '• HGATA, dermatología · EX-2026-55756277-GCABA-DGAYDRH\n' +
            '• HGATA, endocrinología · EX-2026-55751283-GCABA-DGAYDRH\n' +
            '• HGATA, gastroenterología · EX-2026-55752924-GCABA-DGAYDRH\n' +
            '• HGATA, otorrinolaringología · EX-2026-55748833-GCABA-DGAYDRH\n' +
            '• HGATA, urología · EX-2026-55747555-GCABA-DGAYDRH\n' +
            '• HGAVS, kinesiología · EX-2026-55780282-GCABA-DGAYDRH\n' +
            '• HIFJM, cardiología (ecocardiograma) · EX-2026-55751938-GCABA-DGAYDRH',
        },
        {
          id: 's3_farmacia', tipo: 'opcion', opciones: SI_NO,
          texto: 'HGAIP – Farmacia (CPH-G-06480): Está vacante pero no figura como fila en la norma POU del HGAIP. ¿Es ese el cargo que pasa a planta?',
          ayuda:
            'EE concurso EX-2026-55796028-GCABA-DGAYDRH (farmacéutico de planta · farmacia hospitalaria).\n' +
            'Según el padrón del 08/11/2026, el CPH-G-06480 figura ocupado por Astorga, Adriana Cecilia · CUIL 27-17572948-3 · idSIAL 001674038-3. ' +
            'Si es así, el cargo no está vacante: confirmar.',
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
          ayuda:
            'idSIAL del rol de la baja: 001562831-3 · EE baja EX-2026-47107260-GCABA-HNJTB.\n' +
            'En el sistema: CPH-J-POF-02262 (HNJTB), vacante, con concurso EX-2026-47348513 en etapa 1. La planilla trae además el EX-2026-57746387.',
        },
        {
          id: 's4_hnjtb_baja', tipo: 'corto',
          texto: 'Si en HNJTB son dos concursos distintos: ¿De qué baja o vacante sale el segundo cargo?',
          ayuda: 'Primer concurso: EX-2026-47348513 (baja EX-2026-47107260-GCABA-HNJTB, idSIAL 001562831-3). Segundo concurso: EX-2026-57746387.',
        },
        {
          id: 's4_hmomc', tipo: 'parrafo',
          texto: 'HMOMC – Medicina nuclear (EX-2026-28188021): Ese EE ya dio origen a ENF-11387. ¿La ampliación incluye más de un cargo (enfermería + médico) o el de medicina nuclear sale de otra baja?',
          ayuda: 'Ampliación EX-2026-28188021 (obra 26 / PET) · concurso de enfermería ENF-11387 · concurso de médico de planta de medicina nuclear en la planilla.',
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
            'CPH-P-10797 (SSAPAC): Tocoginecología → Oftalmología · CPH-P-11152 (HGAT): Psicólogo de planta → Psicólogo de guardia, vinculado a CPH-G-06925\n' +
            'CPH-P-10797 y CPH-G-06925 figuran vacantes en el padrón, sin idSIAL. TEC-03908 y CPH-P-11152 todavía no figuran en el padrón del 08/11/2026.',
        },
        { id: 's5_detalle', tipo: 'parrafo', texto: 'Detalle de los casos mixtos / aclaraciones' },
        {
          id: 's5_enf_atp', tipo: 'parrafo',
          texto: 'ENF-ATP-00812 a 00817 (HGNRG): ¿Qué significa vincular un cargo ATP a una jefatura (ENF-J-00528, ENF-J-00517) o a ENF-07331? ¿Fue un error de columna?',
          ayuda:
            'Cargos a los que la planilla vincula los ATP (padrón del 08/11/2026):\n' +
            '• ENF-J-00528 (HGNRG) · Fernandez de la Ve, Isabel · CUIL 27-18149412-9 · idSIAL 001066200-1 · vinculado desde ENF-ATP-00812 y 00813\n' +
            '• ENF-J-00517 (HGNRG) · Aguirre, Estela Miriam · CUIL 27-17313509-8 · idSIAL 001448921-1 · vinculado desde ENF-ATP-00814 y 00815\n' +
            '• ENF-07331 (HGNRG) · Palacios, Norma Beatriz · CUIL 27-16568432-5 · idSIAL 001452819-2 · vinculado desde ENF-ATP-00816 y 00817\n' +
            'Los ENF-ATP-00812 a 00817 todavía no figuran en el padrón.',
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
