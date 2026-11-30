"""
1. Restaura dim_concurso.codigo_cargo cruzando cargo_sial / id_sial con dim_cargos
2. Diagnostica los sin tipo_cargo_id y sin especialidad_id
"""
import sys, re, unicodedata, psycopg2, openpyxl
sys.stdout.reconfigure(encoding='utf-8')

DB   = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

conn = psycopg2.connect(DB)
cur  = conn.cursor()

# ── 1. Restaurar dim_concurso.codigo_cargo ────────────────────────────────────
# El Excel tiene id_sial_rol → codigo_cargo (5 dígitos)
# dim_concurso_cph.cargo_sial tiene el id_sial_rol original
print("Cargando mapa id_sial → codigo_cargo del Excel...")
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']
sial_to_codigo = {}
for r in ws.iter_rows(min_row=3, values_only=True):
    if not r[0] or not r[13]: continue
    sial_to_codigo[str(r[13]).strip()] = str(r[0]).strip()
print(f"  {len(sial_to_codigo)} entradas")

# Obtener concursos con cargo_sial
cur.execute("""
    SELECT dc.id, cph.cargo_sial
    FROM dim_concurso dc
    JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
    WHERE cph.cargo_sial IS NOT NULL
      AND dc.codigo_cargo IS NULL
""")
cph_con_sial = cur.fetchall()
print(f"\ndim_concurso_cph con cargo_sial: {len(cph_con_sial)}")

ok = sin_match = 0
for concurso_id, cargo_sial in cph_con_sial:
    codigo = sial_to_codigo.get(cargo_sial)
    if codigo:
        cur.execute("UPDATE dim_concurso SET codigo_cargo = %s WHERE id = %s", (codigo, concurso_id))
        ok += 1
    else:
        sin_match += 1

conn.commit()
print(f"  Restaurados: {ok}, sin match: {sin_match}")

# Estado de dim_concurso
cur.execute("SELECT COUNT(*) FROM dim_concurso WHERE codigo_cargo IS NULL")
print(f"  dim_concurso sin codigo_cargo: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_concurso WHERE codigo_cargo IS NOT NULL")
print(f"  dim_concurso con codigo_cargo: {cur.fetchone()[0]}")

# ── 2. Diagnosticar sin tipo_cargo_id ─────────────────────────────────────────
print("\n--- Sin tipo_cargo_id (muestra por CR y literal_puesto) ---")
cur.execute("""
    SELECT codigo_registro, literal_puesto, COUNT(*) as n
    FROM dim_cargos
    WHERE tipo_cargo_id IS NULL AND literal_puesto IS NOT NULL
    GROUP BY 1, 2
    ORDER BY 3 DESC
    LIMIT 20
""")
for r in cur.fetchall():
    print(f"  CR={r[0]} | lit='{r[1]}' | n={r[2]}")

cur.execute("""
    SELECT codigo_registro, COUNT(*) as n
    FROM dim_cargos
    WHERE tipo_cargo_id IS NULL
    GROUP BY 1 ORDER BY 2 DESC
""")
print("\nSin tipo_cargo_id por CR:")
for r in cur.fetchall():
    print(f"  CR={r[0]}: {r[1]}")

# ── 3. Diagnosticar sin especialidad_id ───────────────────────────────────────
print("\n--- Sin especialidad_id (tiene tipo_cargo_id pero no especialidad) ---")
cur.execute("""
    SELECT codigo_registro, especialidad_cargo, COUNT(*) as n
    FROM dim_cargos
    WHERE tipo_cargo_id IS NOT NULL AND especialidad_id IS NULL
      AND especialidad_cargo IS NOT NULL
    GROUP BY 1, 2
    ORDER BY 3 DESC
    LIMIT 20
""")
for r in cur.fetchall():
    print(f"  CR={r[0]} | esp='{r[1]}' | n={r[2]}")

cur.execute("""
    SELECT COUNT(*) FROM dim_cargos
    WHERE tipo_cargo_id IS NOT NULL AND especialidad_id IS NULL
      AND especialidad_cargo IS NULL
""")
print(f"\nSin especialidad_id porque especialidad_cargo es NULL: {cur.fetchone()[0]}")

cur.close()
conn.close()
