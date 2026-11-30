import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

cur.execute("""
    SELECT REGEXP_REPLACE(codigo_cargo, '-\d+$', '') as prefijo,
           codigo_registro, COUNT(*) as n
    FROM dim_cargos
    WHERE literal_puesto IS NULL
    GROUP BY 1, 2 ORDER BY 3 DESC
""")
print("Sin literal_puesto por prefijo:")
for r in cur.fetchall():
    print(f"  {r[0]} CR={r[1]}: {r[2]}")

cur.close()
conn.close()
