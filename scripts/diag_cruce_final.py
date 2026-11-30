import sys
import psycopg2
import openpyxl
import re

sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

# Cargar Excel: id_sial → codigo_msgc (5 dígitos)
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']
excel_by_sial = {}
for r in ws.iter_rows(min_row=3, values_only=True):
    if not r[0] or not r[13]: continue
    codigo = str(r[0]).strip()
    id_sial = str(r[13]).strip()
    if id_sial and id_sial != 'None':
        excel_by_sial[id_sial] = codigo

conn = psycopg2.connect(DB)
cur = conn.cursor()

# Los 358 id_sial en dim_cargos
cur.execute("""
    SELECT codigo_cargo, codigo_registro, efector
    FROM dim_cargos
    WHERE codigo_cargo ~ '^[0-9]'
    ORDER BY codigo_cargo
""")
id_sial_cargos = cur.fetchall()
print(f"358 id_sial en dim_cargos: {len(id_sial_cargos)}")

# Ver cuántos matchean en Excel
match = [(cc, cr, ef, excel_by_sial[cc]) for (cc, cr, ef) in id_sial_cargos if cc in excel_by_sial]
no_match = [(cc, cr, ef) for (cc, cr, ef) in id_sial_cargos if cc not in excel_by_sial]
print(f"  Match en Excel: {len(match)}")
print(f"  Sin match: {len(no_match)}")

print("\nEjemplos match:")
for cc, cr, ef, msgc in match[:5]:
    print(f"  {cc} → {msgc} (CR={cr}, ef={ef})")

print("\nEjemplos sin match (CR y efector):")
cr_counts = {}
for cc, cr, ef in no_match:
    cr_counts[cr] = cr_counts.get(cr, 0) + 1
for k, v in sorted(cr_counts.items()):
    print(f"  CR={k}: {v}")

# Ver dim_concurso: ¿qué tiene codigo_cargo?
cur.execute("""
    SELECT codigo_cargo, tipo, COUNT(*) as n
    FROM dim_concurso
    WHERE codigo_cargo IS NOT NULL
    GROUP BY codigo_cargo, tipo
    ORDER BY tipo, codigo_cargo
    LIMIT 20
""")
print("\nEjemplos dim_concurso.codigo_cargo:")
for r in cur.fetchall():
    print(f"  {r[0]} ({r[1]}, n={r[2]})")

# Ver si dim_concurso tiene id_sial también
cur.execute("""
    SELECT codigo_cargo FROM dim_concurso
    WHERE codigo_cargo ~ '^[0-9]'
    LIMIT 5
""")
print("\ndim_concurso con id_sial en codigo_cargo:")
for r in cur.fetchall():
    print(f"  {r[0]}")

# Contar nulos en dim_concurso.codigo_cargo
cur.execute("SELECT COUNT(*) FROM dim_concurso WHERE codigo_cargo IS NULL")
print(f"\ndim_concurso sin codigo_cargo: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_concurso WHERE codigo_cargo IS NOT NULL")
print(f"dim_concurso con codigo_cargo: {cur.fetchone()[0]}")

cur.close()
conn.close()
