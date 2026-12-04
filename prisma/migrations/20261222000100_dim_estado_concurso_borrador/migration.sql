-- Estado 'borrador' para concursos de Alta por Baja guardados sin confirmar (asistente sin legacy).
ALTER TYPE "DimEstadoConcurso" ADD VALUE IF NOT EXISTS 'borrador' BEFORE 'no_iniciado';
