import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

print("19 sin match en dim_cargos:")
cur.execute("""
    SELECT dc.codigo_cargo, dc.codigo_registro, dc.efector, dc.tipo
    FROM dim_concurso dc
    WHERE dc.codigo_cargo IS NOT NULL
      AND dc.codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos)
""")
for r in cur.fetchall():
    print(f"  '{r[0]}' CR={r[1]} ef={r[2]} tipo={r[3]}")

print("\n123 sin codigo_cargo (por tipo y estado):")
cur.execute("""
    SELECT tipo, estado, COUNT(*) n
    FROM dim_concurso
    WHERE codigo_cargo IS NULL
    GROUP BY 1,2 ORDER BY 1,2
""")
for r in cur.fetchall():
    print(f"  {r[0]} {r[1]}: {r[2]}")

cur.close()
conn.close()
