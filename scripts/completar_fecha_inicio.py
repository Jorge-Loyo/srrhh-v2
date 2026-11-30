import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# Ver qué tiene dim_puestos para cruzar
cur.execute("SELECT COUNT(*) FROM dim_puestos WHERE puesto_hasta IS NOT NULL")
print(f"dim_puestos con puesto_hasta: {cur.fetchone()[0]}")

cur.execute("SELECT COUNT(*) FROM dim_puestos WHERE doc_resp_baja IS NOT NULL")
print(f"dim_puestos con doc_resp_baja: {cur.fetchone()[0]}")

# Cruce CPH: cargo_sial en dim_concurso_cph → id_sial_rol en dim_puestos → puesto_hasta
cur.execute("""
    UPDATE dim_concurso dc
    SET fecha_inicio = p.puesto_hasta
    FROM dim_concurso_cph cph
    JOIN dim_puestos p ON p.id_sial_rol = cph.cargo_sial
    WHERE cph.concurso_id = dc.id
      AND dc.fecha_inicio IS NULL
      AND p.puesto_hasta IS NOT NULL
""")
print(f"\nCPH fecha_inicio desde dim_puestos (cargo_sial): {cur.rowcount}")

# Cruce por codigo_cargo → dim_cargos → dim_actividad_hechos
cur.execute("""
    UPDATE dim_concurso dc
    SET fecha_inicio = dah.fecha_hasta
    FROM dim_actividad_hechos dah
    WHERE dah.codigo_cargo = dc.codigo_cargo
      AND dc.fecha_inicio IS NULL
      AND dah.fecha_hasta IS NOT NULL
      AND dah.es_actual = false
""")
print(f"fecha_inicio desde dim_actividad_hechos: {cur.rowcount}")

conn.commit()

# Resumen
cur.execute("SELECT COUNT(*) FROM dim_concurso WHERE fecha_inicio IS NOT NULL")
print(f"\nCon fecha_inicio: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_concurso WHERE fecha_inicio IS NULL")
print(f"Sin fecha_inicio: {cur.fetchone()[0]}")

cur.close()
conn.close()
