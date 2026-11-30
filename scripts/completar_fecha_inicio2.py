import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# Usar fecha_hasta del último registro no actual (= fecha de baja del cargo)
cur.execute("""
    UPDATE dim_concurso dc
    SET fecha_inicio = sub.fecha_hasta
    FROM (
        SELECT DISTINCT ON (codigo_cargo)
               codigo_cargo, fecha_hasta
        FROM dim_actividad_hechos
        WHERE es_actual = false
          AND fecha_hasta IS NOT NULL
        ORDER BY codigo_cargo, fecha_hasta DESC
    ) sub
    WHERE dc.codigo_cargo = sub.codigo_cargo
      AND dc.fecha_inicio IS NULL
""")
print(f"fecha_inicio desde actividad_hechos (fecha_hasta): {cur.rowcount}")

# Fallback: usar fecha_desde del registro actual (cargo vacante desde esa fecha)
cur.execute("""
    UPDATE dim_concurso dc
    SET fecha_inicio = sub.fecha_desde
    FROM (
        SELECT DISTINCT ON (codigo_cargo)
               codigo_cargo, fecha_desde
        FROM dim_actividad_hechos
        WHERE es_actual = true
          AND fecha_desde IS NOT NULL
        ORDER BY codigo_cargo, fecha_desde DESC
    ) sub
    WHERE dc.codigo_cargo = sub.codigo_cargo
      AND dc.fecha_inicio IS NULL
""")
print(f"fecha_inicio desde actividad_hechos (fecha_desde actual): {cur.rowcount}")

conn.commit()

cur.execute("SELECT COUNT(*) FROM dim_concurso WHERE fecha_inicio IS NOT NULL")
print(f"\nCon fecha_inicio: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_concurso WHERE fecha_inicio IS NULL")
print(f"Sin fecha_inicio: {cur.fetchone()[0]}")

cur.close()
conn.close()
