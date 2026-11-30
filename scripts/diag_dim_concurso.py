import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

cur.execute("SELECT COUNT(*) FROM dim_concurso")
print(f"Total dim_concurso: {cur.fetchone()[0]}")

# Cobertura de cada campo
for col, label in [
    ('tipo_cargo_id',  'tipo_cargo_id'),
    ('especialidad_id','especialidad_id'),
    ('codigo_cargo',   'codigo_cargo'),
    ('etapa',          'etapa'),
    ('fecha_inicio',   'fecha_inicio'),
    ('ee_baja',        'ee_baja'),
    ('ee_concurso',    'ee_concurso'),
]:
    cur.execute(f"SELECT COUNT(*) FROM dim_concurso WHERE {col} IS NOT NULL")
    ok = cur.fetchone()[0]
    cur.execute(f"SELECT COUNT(*) FROM dim_concurso WHERE {col} IS NULL")
    null = cur.fetchone()[0]
    print(f"  {label}: {ok} ok / {null} null")

# Estado y tipo
print()
cur.execute("""
    SELECT tipo, estado, COUNT(*) n
    FROM dim_concurso GROUP BY 1,2 ORDER BY 1,2
""")
print("Por tipo/estado:")
for r in cur.fetchall():
    print(f"  {r[0]} {r[1]}: {r[2]}")

# codigo_cargo: cuántos matchean con dim_cargos
cur.execute("""
    SELECT COUNT(*) FROM dim_concurso dc
    JOIN dim_cargos c ON c.codigo_cargo = dc.codigo_cargo
""")
print(f"\ncodigo_cargo que existe en dim_cargos: {cur.fetchone()[0]}")

cur.execute("""
    SELECT COUNT(*) FROM dim_concurso
    WHERE codigo_cargo IS NOT NULL
      AND codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos)
""")
print(f"codigo_cargo que NO existe en dim_cargos: {cur.fetchone()[0]}")

# Muestra de los que no matchean
cur.execute("""
    SELECT codigo_cargo, tipo, codigo_registro, efector
    FROM dim_concurso
    WHERE codigo_cargo IS NOT NULL
      AND codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos)
    LIMIT 10
""")
print("\nEjemplos sin match en dim_cargos:")
for r in cur.fetchall():
    print(f"  {r[0]} tipo={r[1]} CR={r[2]} ef={r[3]}")

cur.close()
conn.close()
