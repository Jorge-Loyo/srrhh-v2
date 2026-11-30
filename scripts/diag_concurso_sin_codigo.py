import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# Ver qué tienen los concursos sin codigo_cargo
cur.execute("""
    SELECT dc.tipo, dc.efector, dc.codigo_registro,
           dc.tipo_cargo_id, dc.especialidad_id,
           cph.cargo_sial, cph.sub_estado
    FROM dim_concurso dc
    LEFT JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
    WHERE dc.codigo_cargo IS NULL
    LIMIT 10
""")
print("Concursos sin codigo_cargo (muestra):")
for r in cur.fetchall():
    print(f"  tipo={r[0]} ef={r[1]} cr={r[2]} tc={r[3]} esp={r[4]} cargo_sial={r[5]} sub={r[6]}")

# Ver cuántos tienen cargo_sial en cph
cur.execute("""
    SELECT COUNT(*) FROM dim_concurso dc
    JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
    WHERE dc.codigo_cargo IS NULL AND cph.cargo_sial IS NOT NULL
""")
print(f"\nCon cargo_sial disponible: {cur.fetchone()[0]}")

# Ver cuántos tienen cargo_sial NULL
cur.execute("""
    SELECT COUNT(*) FROM dim_concurso dc
    JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
    WHERE dc.codigo_cargo IS NULL AND cph.cargo_sial IS NULL
""")
print(f"Sin cargo_sial (CPH): {cur.fetchone()[0]}")

# Ver CEETPS
cur.execute("""
    SELECT COUNT(*) FROM dim_concurso dc
    JOIN dim_concurso_ceetps ceetps ON ceetps.concurso_id = dc.id
    WHERE dc.codigo_cargo IS NULL
""")
print(f"Sin codigo_cargo (CEETPS): {cur.fetchone()[0]}")

# Ver qué tenía dim_actividad_hechos — puede tener el codigo_cargo por id_sial
cur.execute("""
    SELECT dah.codigo_cargo, dah.id_sial_rol, COUNT(*)
    FROM dim_actividad_hechos dah
    WHERE dah.codigo_cargo IS NOT NULL
    GROUP BY 1, 2
    LIMIT 5
""")
print("\nEjemplos dim_actividad_hechos:")
for r in cur.fetchall():
    print(f"  codigo={r[0]} id_sial={r[1]}")

# Ver si dim_actividad_hechos tiene los cargo_sial de los concursos
cur.execute("""
    SELECT dc.id, cph.cargo_sial, dah.codigo_cargo
    FROM dim_concurso dc
    JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
    LEFT JOIN dim_actividad_hechos dah ON dah.id_sial_rol = cph.cargo_sial
    WHERE dc.codigo_cargo IS NULL AND cph.cargo_sial IS NOT NULL
    LIMIT 5
""")
print("\nCruce concurso→cargo_sial→actividad_hechos:")
for r in cur.fetchall():
    print(f"  concurso={r[0]} cargo_sial={r[1]} codigo_en_hechos={r[2]}")

cur.close()
conn.close()
