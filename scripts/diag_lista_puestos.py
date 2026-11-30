import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

cur.execute("SELECT COUNT(*) FROM dim_lista_puestos")
print(f"dim_lista_puestos actual: {cur.fetchone()[0]}")

# Estructura
cur.execute("""
    SELECT column_name, data_type, is_nullable
    FROM information_schema.columns
    WHERE table_name = 'dim_lista_puestos'
    ORDER BY ordinal_position
""")
print("\nColumnas dim_lista_puestos:")
for r in cur.fetchall():
    print(f"  {r[0]}: {r[1]} nullable={r[2]}")

# Qué combinaciones únicas tenemos en dim_cargos
cur.execute("""
    SELECT COUNT(DISTINCT (codigo_registro, tipo_cargo_id, especialidad_id))
    FROM dim_cargos
    WHERE tipo_cargo_id IS NOT NULL
""")
print(f"\nCombinaciones únicas (cr, tipo, esp) en dim_cargos: {cur.fetchone()[0]}")

cur.execute("""
    SELECT COUNT(DISTINCT (codigo_registro, tipo_cargo_id))
    FROM dim_cargos
    WHERE tipo_cargo_id IS NOT NULL AND especialidad_id IS NULL
""")
print(f"Combinaciones únicas (cr, tipo) sin especialidad: {cur.fetchone()[0]}")

# Muestra
cur.execute("""
    SELECT dc.codigo_registro, tc.nombre as tipo, de.nombre as esp, COUNT(*) n
    FROM dim_cargos dc
    JOIN dim_tipos_cargos tc ON tc.id = dc.tipo_cargo_id
    LEFT JOIN dim_especialidades de ON de.id = dc.especialidad_id
    GROUP BY 1,2,3
    ORDER BY 4 DESC
    LIMIT 10
""")
print("\nTop combinaciones en dim_cargos:")
for r in cur.fetchall():
    print(f"  CR={r[0]} tipo='{r[1]}' esp='{r[2]}' n={r[3]}")

cur.close()
conn.close()
