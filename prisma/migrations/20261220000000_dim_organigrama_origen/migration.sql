-- X-6: distingue los nodos creados/editados a mano (G-J3) de los del Árbol oficial.
-- NO aplicada. La carga del Árbol conserva los nodos con origen = 'manual' hasta que el Árbol
-- oficial incluya su codigo_reparticion. Los nodos existentes quedan como 'arbol'.
ALTER TABLE "dim_organigrama" ADD COLUMN IF NOT EXISTS "origen" VARCHAR(10) NOT NULL DEFAULT 'arbol';
-- Backfill (a ejecutar a mano justo después de aplicarla y ANTES de la primera carga del Árbol):
-- los nodos manuales que ya existen quedan como 'arbol' por el default y la carga los borraría.
-- UPDATE "dim_organigrama" SET "origen" = 'manual' WHERE "codigo_reparticion" IN ('<códigos creados con POST /organigrama/nodos>');
