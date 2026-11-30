import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE literal_puesto IS NOT NULL")
print(f"Con literal_puesto: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE literal_puesto IS NULL")
print(f"Sin literal_puesto: {cur.fetchone()[0]}")

cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE modalidad IS NOT NULL")
print(f"Con modalidad: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE modalidad IS NULL")
print(f"Sin modalidad: {cur.fetchone()[0]}")

# Valores actuales de modalidad
cur.execute("SELECT modalidad, COUNT(*) FROM dim_cargos GROUP BY 1 ORDER BY 2 DESC")
print("\nModalidad actual:")
for r in cur.fetchall():
    print(f"  {r[0]}: {r[1]}")

# Muestra de filas sin literal_puesto
cur.execute("""
    SELECT codigo_cargo, codigo_registro, efector, modalidad
    FROM dim_cargos WHERE literal_puesto IS NULL LIMIT 5
""")
print("\nSin literal_puesto (muestra):")
for r in cur.fetchall():
    print(f"  {r[0]} CR={r[1]} ef={r[2]} mod={r[3]}")

cur.close()
conn.close()
