import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# Ver los 533 que no matchean
cur.execute("""
    SELECT dc.codigo_cargo, dc.codigo_registro, dc.efector,
           dc.tipo_cargo_id, dc.especialidad_id,
           ceetps.sub_estado
    FROM dim_concurso dc
    LEFT JOIN dim_concurso_ceetps ceetps ON ceetps.concurso_id = dc.id
    WHERE dc.codigo_cargo IS NOT NULL
      AND dc.codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos)
    LIMIT 10
""")
print("Muestra 533 sin match en dim_cargos:")
for r in cur.fetchall():
    print(f"  cc={r[0]} CR={r[1]} ef={r[2]} tc={r[3]} esp={r[4]} sub={r[5]}")

# Distribución por CR
cur.execute("""
    SELECT dc.codigo_registro, COUNT(*) n
    FROM dim_concurso dc
    WHERE dc.codigo_cargo IS NOT NULL
      AND dc.codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos)
    GROUP BY 1 ORDER BY 2 DESC
""")
print("\nPor CR:")
for r in cur.fetchall():
    print(f"  CR={r[0]}: {r[1]}")

# ¿Tienen punto y coma?
cur.execute("""
    SELECT COUNT(*) FROM dim_concurso
    WHERE codigo_cargo LIKE '%;%'
""")
print(f"\nCon punto y coma: {cur.fetchone()[0]}")

# ¿Son id_sial o códigos normalizados?
cur.execute("""
    SELECT COUNT(*) FROM dim_concurso
    WHERE codigo_cargo ~ '^[0-9]'
      AND codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos)
""")
print(f"Son id_sial (empiezan con dígito): {cur.fetchone()[0]}")

cur.execute("""
    SELECT COUNT(*) FROM dim_concurso
    WHERE codigo_cargo !~ '^[0-9]'
      AND codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos)
""")
print(f"Son código normalizado sin match: {cur.fetchone()[0]}")

# Ver los normalizados sin match
cur.execute("""
    SELECT codigo_cargo, codigo_registro, efector
    FROM dim_concurso
    WHERE codigo_cargo !~ '^[0-9]'
      AND codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos)
    LIMIT 10
""")
print("\nNormalizados sin match:")
for r in cur.fetchall():
    print(f"  {r[0]} CR={r[1]} ef={r[2]}")

cur.close()
conn.close()
