import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE tipo_cargo_id IS NULL")
print(f"Sin tipo_cargo_id: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE especialidad_id IS NULL")
print(f"Sin especialidad_id: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE tipo_cargo_id IS NOT NULL AND especialidad_id IS NULL AND especialidad_cargo IS NOT NULL")
print(f"Tiene tipo pero no esp (con especialidad_cargo): {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE tipo_cargo_id IS NOT NULL AND especialidad_id IS NULL AND especialidad_cargo IS NULL")
print(f"Tiene tipo pero no esp (sin especialidad_cargo): {cur.fetchone()[0]}")

# Sin tipo_cargo_id: top causas
print("\nSin tipo_cargo_id — top literal_puesto:")
cur.execute("""
    SELECT codigo_registro, literal_puesto, COUNT(*) n
    FROM dim_cargos WHERE tipo_cargo_id IS NULL
    GROUP BY 1,2 ORDER BY 3 DESC LIMIT 20
""")
for r in cur.fetchall():
    print(f"  CR={r[0]} lit='{r[1]}' n={r[2]}")

# Tiene tipo pero no esp: top especialidad_cargo
print("\nTiene tipo_cargo_id pero no especialidad_id — top especialidad_cargo:")
cur.execute("""
    SELECT codigo_registro, especialidad_cargo, COUNT(*) n
    FROM dim_cargos
    WHERE tipo_cargo_id IS NOT NULL AND especialidad_id IS NULL
      AND especialidad_cargo IS NOT NULL
    GROUP BY 1,2 ORDER BY 3 DESC LIMIT 20
""")
for r in cur.fetchall():
    print(f"  CR={r[0]} esp='{r[1]}' n={r[2]}")

cur.close()
conn.close()
