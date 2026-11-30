import sys
import psycopg2
import openpyxl

sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

# Cargar Excel: id_sial_rol → codigo_cargo
print("Cargando Excel...")
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']
excel_map = {}  # id_sial_rol → codigo_cargo_msgc
for r in ws.iter_rows(min_row=3, values_only=True):
    if not r[0]: continue
    codigo_msgc = str(r[0]).strip()
    id_sial = str(r[13]).strip() if r[13] else None
    if id_sial and id_sial != 'None':
        excel_map[id_sial] = codigo_msgc
print(f"Excel: {len(excel_map)} entradas con id_sial_rol")

# Cargar dim_cargos
conn = psycopg2.connect(DB)
cur = conn.cursor()
cur.execute("SELECT codigo_cargo, codigo_registro, efector FROM dim_cargos")
cargos = cur.fetchall()
print(f"dim_cargos: {len(cargos)} registros")

# Analizar cruce
match_directo = 0   # codigo_cargo es id_sial y matchea en Excel
match_via_conc = 0  # codigo_cargo es CPH-P/ENF/etc — necesita otro cruce
sin_match = 0
no_id_sial = 0

ejemplos_match = []
ejemplos_sin_match = []
ejemplos_via_conc = []

for (cc, cr, ef) in cargos:
    if not cc:
        no_id_sial += 1
        continue
    # ¿Es un id_sial_rol? (formato 001xxxxxx-x)
    if cc[0].isdigit():
        if cc in excel_map:
            match_directo += 1
            if len(ejemplos_match) < 5:
                ejemplos_match.append((cc, excel_map[cc], cr, ef))
        else:
            sin_match += 1
            if len(ejemplos_sin_match) < 5:
                ejemplos_sin_match.append((cc, cr, ef))
    else:
        # Es un código normalizado (CPH-P, ENF, etc.)
        match_via_conc += 1
        if len(ejemplos_via_conc) < 5:
            ejemplos_via_conc.append((cc, cr, ef))

print(f"\nResultados cruce:")
print(f"  Match directo (id_sial → Excel): {match_directo}")
print(f"  Código normalizado (CPH-P/ENF/etc): {match_via_conc}")
print(f"  Sin match (id_sial no en Excel): {sin_match}")
print(f"  Sin id_sial: {no_id_sial}")

print(f"\nEjemplos match directo:")
for cc, msgc, cr, ef in ejemplos_match:
    print(f"  {cc} → {msgc} (CR={cr}, ef={ef})")

print(f"\nEjemplos sin match:")
for cc, cr, ef in ejemplos_sin_match:
    print(f"  {cc} (CR={cr}, ef={ef})")

print(f"\nEjemplos código normalizado (necesitan cruce diferente):")
for cc, cr, ef in ejemplos_via_conc:
    print(f"  {cc} (CR={cr}, ef={ef})")

# Para los normalizados: ¿tienen cargo_sial en dim_concurso_cph?
cur.execute("""
    SELECT dc.codigo_cargo, cph.cargo_sial
    FROM dim_concurso dc
    JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
    WHERE dc.codigo_cargo IS NOT NULL
      AND cph.cargo_sial IS NOT NULL
    LIMIT 5
""")
print(f"\nEjemplos dim_concurso con cargo_sial:")
for r in cur.fetchall():
    print(f"  codigo_cargo={r[0]} | cargo_sial={r[1]}")

cur.close()
conn.close()
