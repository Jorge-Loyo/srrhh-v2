import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

cur.execute("""
    UPDATE dim_concurso
    SET codigo_cargo = NULL
    WHERE codigo_cargo LIKE 'EX-%'
""")
print(f"Expedientes nulleados: {cur.rowcount}")
conn.commit()

# Resumen final
print("\nResumen dim_concurso:")
for col in ('codigo_cargo', 'tipo_cargo_id', 'especialidad_id', 'etapa', 'fecha_inicio'):
    cur.execute(f"SELECT COUNT(*) FROM dim_concurso WHERE {col} IS NOT NULL")
    ok = cur.fetchone()[0]
    cur.execute(f"SELECT COUNT(*) FROM dim_concurso WHERE {col} IS NULL")
    null = cur.fetchone()[0]
    print(f"  {col}: {ok} ok / {null} null")

cur.execute("""
    SELECT COUNT(*) FROM dim_concurso dc
    JOIN dim_cargos c ON c.codigo_cargo = dc.codigo_cargo
""")
print(f"\n  codigo_cargo matchea dim_cargos: {cur.fetchone()[0]}")

cur.close()
conn.close()
