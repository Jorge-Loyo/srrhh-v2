import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# ── 1. tipo_cargo_id por ILIKE (case-insensitive) ─────────────────────────────
print("1. Completando tipo_cargo_id por ILIKE...")
cur.execute("""
    UPDATE dim_cargos dc
    SET tipo_cargo_id = tc.id
    FROM dim_tipos_cargos tc
    WHERE dc.tipo_cargo_id IS NULL
      AND dc.codigo_registro = tc.codigo_registro
      AND LOWER(dc.literal_puesto) = LOWER(tc.nombre)
""")
print(f"   Actualizados con CR+nombre: {cur.rowcount}")

# Fallback sin CR
cur.execute("""
    UPDATE dim_cargos dc
    SET tipo_cargo_id = tc.id
    FROM dim_tipos_cargos tc
    WHERE dc.tipo_cargo_id IS NULL
      AND LOWER(dc.literal_puesto) = LOWER(tc.nombre)
""")
print(f"   Actualizados sin CR (fallback): {cur.rowcount}")

conn.commit()

cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE tipo_cargo_id IS NULL")
print(f"   Sin tipo_cargo_id restantes: {cur.fetchone()[0]}")

# ── 2. Insertar especialidades faltantes en dim_especialidades ────────────────
print("\n2. Insertando especialidades faltantes en dim_especialidades...")

# Obtener combinaciones (tipo_cargo_id, especialidad_cargo) que no existen
cur.execute("""
    SELECT DISTINCT dc.tipo_cargo_id, LOWER(dc.especialidad_cargo)
    FROM dim_cargos dc
    WHERE dc.tipo_cargo_id IS NOT NULL
      AND dc.especialidad_id IS NULL
      AND dc.especialidad_cargo IS NOT NULL
      AND NOT EXISTS (
          SELECT 1 FROM dim_especialidades de
          WHERE de.tipo_cargo_id = dc.tipo_cargo_id
            AND LOWER(de.nombre) = LOWER(dc.especialidad_cargo)
      )
""")
nuevas = cur.fetchall()
print(f"   Especialidades nuevas a insertar: {len(nuevas)}")

if nuevas:
    cur.executemany("""
        INSERT INTO dim_especialidades (tipo_cargo_id, nombre, activo)
        VALUES (%s, %s, true)
        ON CONFLICT (tipo_cargo_id, nombre) DO NOTHING
    """, nuevas)
    print(f"   Insertadas: {cur.rowcount}")
    conn.commit()

# ── 3. Ahora completar especialidad_id ───────────────────────────────────────
print("\n3. Completando especialidad_id...")
cur.execute("""
    UPDATE dim_cargos dc
    SET especialidad_id = de.id
    FROM dim_especialidades de
    WHERE dc.especialidad_id IS NULL
      AND dc.tipo_cargo_id = de.tipo_cargo_id
      AND LOWER(dc.especialidad_cargo) = LOWER(de.nombre)
""")
print(f"   Actualizados con tipo+esp: {cur.rowcount}")

# Fallback sin tipo_cargo_id
cur.execute("""
    UPDATE dim_cargos dc
    SET especialidad_id = de.id
    FROM dim_especialidades de
    WHERE dc.especialidad_id IS NULL
      AND dc.especialidad_cargo IS NOT NULL
      AND LOWER(dc.especialidad_cargo) = LOWER(de.nombre)
""")
print(f"   Actualizados sin tipo (fallback): {cur.rowcount}")

conn.commit()

# ── Resumen ───────────────────────────────────────────────────────────────────
print("\nResumen final:")
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE tipo_cargo_id IS NOT NULL")
print(f"  Con tipo_cargo_id:   {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE tipo_cargo_id IS NULL")
print(f"  Sin tipo_cargo_id:   {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE especialidad_id IS NOT NULL")
print(f"  Con especialidad_id: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE especialidad_id IS NULL")
print(f"  Sin especialidad_id: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_especialidades")
print(f"  dim_especialidades total: {cur.fetchone()[0]}")

cur.close()
conn.close()
print("\n✓ Listo")
