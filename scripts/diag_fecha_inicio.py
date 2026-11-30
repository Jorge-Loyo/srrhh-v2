import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# Ver qué campos tienen los 1558
cur.execute("""
    SELECT dc.tipo, dc.codigo_cargo,
           cph.cargo_sial, cph.fecha_baja, cph.sub_estado
    FROM dim_concurso dc
    LEFT JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
    WHERE dc.fecha_inicio IS NULL AND dc.tipo = 'cph'
    LIMIT 5
""")
print("CPH sin fecha_inicio (muestra):")
for r in cur.fetchall():
    print(f"  cc={r[1]} cargo_sial={r[2]} fecha_baja={r[3]} sub={r[4]}")

cur.execute("""
    SELECT COUNT(*) FROM dim_concurso dc
    JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
    WHERE dc.fecha_inicio IS NULL AND cph.cargo_sial IS NOT NULL
""")
print(f"\nCPH sin fecha_inicio con cargo_sial: {cur.fetchone()[0]}")

# Ver si dim_actividad_hechos tiene esos cargo_sial
cur.execute("""
    SELECT COUNT(*) FROM dim_concurso dc
    JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
    JOIN dim_actividad_hechos dah ON dah.id_sial_rol = cph.cargo_sial
    WHERE dc.fecha_inicio IS NULL AND cph.cargo_sial IS NOT NULL
""")
print(f"CPH cargo_sial matchea dim_actividad_hechos: {cur.fetchone()[0]}")

# Cruce por codigo_cargo en dim_actividad_hechos
cur.execute("""
    SELECT COUNT(*) FROM dim_concurso dc
    JOIN dim_actividad_hechos dah ON dah.codigo_cargo = dc.codigo_cargo
    WHERE dc.fecha_inicio IS NULL AND dc.codigo_cargo IS NOT NULL
""")
print(f"codigo_cargo matchea dim_actividad_hechos: {cur.fetchone()[0]}")

# Ver dim_actividad_hechos estructura
cur.execute("""
    SELECT id_sial_rol, codigo_cargo, fecha_desde, fecha_hasta, es_actual
    FROM dim_actividad_hechos LIMIT 3
""")
print("\ndim_actividad_hechos muestra:")
for r in cur.fetchall():
    print(f"  sial={r[0]} cc={r[1]} desde={r[2]} hasta={r[3]} actual={r[4]}")

cur.close()
conn.close()
