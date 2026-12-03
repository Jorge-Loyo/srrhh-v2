-- X-6: distingue los nodos creados/editados a mano (G-J3) de los del Árbol oficial.
-- NO aplicada. La carga del Árbol conserva los nodos con origen = 'manual' hasta que el Árbol
-- oficial incluya su codigo_reparticion. Los nodos existentes quedan como 'arbol'.
ALTER TABLE "dim_organigrama" ADD COLUMN IF NOT EXISTS "origen" VARCHAR(10) NOT NULL DEFAULT 'arbol';
