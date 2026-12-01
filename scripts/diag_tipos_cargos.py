import os
import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = os.environ["DATABASE_URL"]
conn = psycopg2.connect(DB)
cur  = conn.cursor()

for cr in ('37', '87', '85', '83'):
    cur.execute("SELECT id, nombre FROM dim_tipos_cargos WHERE codigo_registro = %s ORDER BY nombre", (cr,))
    rows = cur.fetchall()
    print(f"\nCR={cr} ({len(rows)} tipos):")
    for r in rows:
        print(f"  {r[0]}: {r[1]}")

cur.close()
conn.close()
