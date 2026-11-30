import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# Ver los 909 restantes
cur.execute("""
    SELECT codigo_registro, literal_puesto, COUNT(*) n
    FROM dim_cargos WHERE tipo_cargo_id IS NULL
    GROUP BY 1,2 ORDER BY 3 DESC LIMIT 30
""")
print("Sin tipo_cargo_id restantes:")
for r in cur.fetchall():
    print(f"  CR={r[0]} lit='{r[1]}' n={r[2]}")

# Insertar los tipos faltantes
print("\nInsertando tipos_cargos faltantes...")
cur.execute("""
    INSERT INTO dim_tipos_cargos (codigo_registro, nombre, tipo_cargo, activo)
    SELECT DISTINCT
        dc.codigo_registro,
        LOWER(dc.literal_puesto),
        CASE
            WHEN LOWER(dc.literal_puesto) LIKE '%jefe%'
              OR LOWER(dc.literal_puesto) LIKE '%director%'
              OR LOWER(dc.literal_puesto) LIKE '%jefatura%'
            THEN 'conduccion'
            ELSE 'ejecucion'
        END,
        true
    FROM dim_cargos dc
    WHERE dc.tipo_cargo_id IS NULL
      AND dc.literal_puesto IS NOT NULL
      AND dc.codigo_registro IS NOT NULL
    ON CONFLICT (codigo_registro, nombre) DO NOTHING
""")
print(f"  Insertados: {cur.rowcount}")
conn.commit()

# Completar tipo_cargo_id con los nuevos
cur.execute("""
    UPDATE dim_cargos dc
    SET tipo_cargo_id = tc.id
    FROM dim_tipos_cargos tc
    WHERE dc.tipo_cargo_id IS NULL
      AND dc.codigo_registro = tc.codigo_registro
      AND LOWER(dc.literal_puesto) = tc.nombre
""")
print(f"  tipo_cargo_id completados: {cur.rowcount}")
conn.commit()

# Insertar especialidades faltantes para los nuevos tipos
cur.execute("""
    INSERT INTO dim_especialidades (tipo_cargo_id, nombre, activo)
    SELECT DISTINCT dc.tipo_cargo_id, LOWER(dc.especialidad_cargo), true
    FROM dim_cargos dc
    WHERE dc.tipo_cargo_id IS NOT NULL
      AND dc.especialidad_id IS NULL
      AND dc.especialidad_cargo IS NOT NULL
      AND NOT EXISTS (
          SELECT 1 FROM dim_especialidades de
          WHERE de.tipo_cargo_id = dc.tipo_cargo_id
            AND de.nombre = LOWER(dc.especialidad_cargo)
      )
""")
print(f"\nEspecialidades nuevas insertadas: {cur.rowcount}")
conn.commit()

# Completar especialidad_id
cur.execute("""
    UPDATE dim_cargos dc
    SET especialidad_id = de.id
    FROM dim_especialidades de
    WHERE dc.especialidad_id IS NULL
      AND dc.tipo_cargo_id = de.tipo_cargo_id
      AND LOWER(dc.especialidad_cargo) = de.nombre
""")
print(f"especialidad_id completados: {cur.rowcount}")
conn.commit()

# Resumen
print("\nResumen final:")
for label, sql in [
    ("tipo_cargo_id OK",    "SELECT COUNT(*) FROM dim_cargos WHERE tipo_cargo_id IS NOT NULL"),
    ("tipo_cargo_id NULL",  "SELECT COUNT(*) FROM dim_cargos WHERE tipo_cargo_id IS NULL"),
    ("especialidad_id OK",  "SELECT COUNT(*) FROM dim_cargos WHERE especialidad_id IS NOT NULL"),
    ("especialidad_id NULL","SELECT COUNT(*) FROM dim_cargos WHERE especialidad_id IS NULL"),
    ("dim_tipos_cargos",    "SELECT COUNT(*) FROM dim_tipos_cargos"),
    ("dim_especialidades",  "SELECT COUNT(*) FROM dim_especialidades"),
]:
    cur.execute(sql)
    print(f"  {label}: {cur.fetchone()[0]}")

cur.close()
conn.close()
