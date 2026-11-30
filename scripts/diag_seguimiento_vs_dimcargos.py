import sys
import psycopg2
import openpyxl

sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

conn = psycopg2.connect(DB)
cur = conn.cursor()

# Estado actual de dim_cargos
cur.execute("SELECT COUNT(*) FROM dim_cargos")
print(f"dim_cargos total: {cur.fetchone()[0]}")

cur.execute("""
    SELECT codigo_cargo, codigo_registro, efector
    FROM dim_cargos
    ORDER BY codigo_cargo
    LIMIT 10
""")
print("\nEjemplos dim_cargos:")
for r in cur.fetchall():
    print(f"  {r[0]} | CR={r[1]} | efector={r[2]}")

# Prefijos actuales
cur.execute("SELECT codigo_cargo FROM dim_cargos")
prefijos = {}
for (cc,) in cur.fetchall():
    p = cc.split('-')[0] if cc else ''
    prefijos[p] = prefijos.get(p, 0) + 1
print("\nPrefijos actuales en dim_cargos:")
for k, v in sorted(prefijos.items()):
    print(f"  {k}: {v}")

# Ver si hay relación con dim_concurso.codigo_cargo
cur.execute("""
    SELECT dc.codigo_cargo, COUNT(*) as concursos
    FROM dim_concurso dc
    WHERE dc.codigo_cargo IS NOT NULL
    GROUP BY dc.codigo_cargo
    HAVING COUNT(*) > 0
    LIMIT 10
""")
print("\nEjemplos codigo_cargo en dim_concurso:")
for r in cur.fetchall():
    print(f"  {r[0]} ({r[1]} concursos)")

# Ver cargo_sial en dim_concurso_cph (id_sial_rol guardado)
cur.execute("""
    SELECT cargo_sial, COUNT(*) FROM dim_concurso_cph
    WHERE cargo_sial IS NOT NULL
    GROUP BY cargo_sial
    LIMIT 5
""")
print("\nEjemplos cargo_sial en dim_concurso_cph:")
for r in cur.fetchall():
    print(f"  {r[0]} ({r[1]})")

cur.close()
conn.close()

# Cargar Excel y ver columnas relevantes
print("\n--- Excel NOMINAL DE CARGOS ---")
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']
# Fila 2 = headers
headers = [str(c).strip() if c else '' for c in list(ws.iter_rows(min_row=2, max_row=2, values_only=True))[0]]
print("Columnas:", [(i, h) for i, h in enumerate(headers) if h])

rows = [r for r in ws.iter_rows(min_row=3, values_only=True) if r[0]]
print(f"\nTotal: {len(rows)}")

# Ver ejemplos de prefijos CPH
cph_rows = [r for r in rows if str(r[0]).startswith('CPH-')]
print(f"\nCPH rows: {len(cph_rows)}")
for r in cph_rows[:5]:
    print(f"  codigo={r[0]} | CR={r[1]} | id_sial={r[13]} | estado={r[7]}")
