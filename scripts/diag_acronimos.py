import sys
import psycopg2
import openpyxl
import re

sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

# Cargar Excel
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']

# Extraer acrónimos del Excel (todo lo que precede al número final)
def get_acronimo(codigo):
    m = re.match(r'^(.+?)-(\d+)$', str(codigo).strip())
    return m.group(1) if m else None

excel_acronimos = {}
excel_by_codigo = {}
for r in ws.iter_rows(min_row=3, values_only=True):
    if not r[0]: continue
    codigo = str(r[0]).strip()
    id_sial = str(r[13]).strip() if r[13] else None
    cr = str(r[1]).strip() if r[1] else None
    sigla = str(r[3]).strip() if r[3] else None
    estado = str(r[7]).strip() if r[7] else None
    acr = get_acronimo(codigo)
    if acr:
        excel_acronimos[acr] = excel_acronimos.get(acr, 0) + 1
    excel_by_codigo[codigo] = (id_sial, cr, sigla, estado)

print("Acrónimos en Excel:")
for k, v in sorted(excel_acronimos.items()):
    print(f"  {k}: {v}")

# Cargar dim_cargos
conn = psycopg2.connect(DB)
cur = conn.cursor()
cur.execute("SELECT codigo_cargo, codigo_registro, efector FROM dim_cargos WHERE codigo_cargo !~ '^[0-9]'")
norm_cargos = cur.fetchall()

sistema_acronimos = {}
for (cc, cr, ef) in norm_cargos:
    acr = get_acronimo(cc)
    if acr:
        sistema_acronimos[acr] = sistema_acronimos.get(acr, 0) + 1

print("\nAcrónimos en dim_cargos (normalizados):")
for k, v in sorted(sistema_acronimos.items()):
    print(f"  {k}: {v}")

# Cargar dim_concurso
cur.execute("SELECT DISTINCT codigo_cargo FROM dim_concurso WHERE codigo_cargo IS NOT NULL AND codigo_cargo !~ '^[0-9]'")
conc_codigos = [r[0] for r in cur.fetchall()]
conc_acronimos = {}
for cc in conc_codigos:
    acr = get_acronimo(cc)
    if acr:
        conc_acronimos[acr] = conc_acronimos.get(acr, 0) + 1

print("\nAcrónimos en dim_concurso:")
for k, v in sorted(conc_acronimos.items()):
    print(f"  {k}: {v}")

# Intentar match Excel→sistema con padding 5→6 dígitos
def excel_to_sistema(codigo_excel):
    m = re.match(r'^(.+?)-(\d+)$', str(codigo_excel).strip())
    if not m: return None
    prefix, num = m.group(1), m.group(2)
    return f"{prefix}-{num.zfill(6)}"

match = 0
no_match = []
for cc, cr, ef in norm_cargos:
    # Buscar en Excel: sistema→excel = quitar un 0
    m = re.match(r'^(.+?)-(\d{6})$', cc)
    if m:
        prefix, num = m.group(1), m.group(2)
        excel_code = f"{prefix}-{str(int(num)).zfill(5)}"
        if excel_code in excel_by_codigo:
            match += 1
        else:
            no_match.append((cc, excel_code, cr, ef))

print(f"\nMatch sistema→Excel (6→5 dígitos): {match}/{len(norm_cargos)}")
print(f"Sin match: {len(no_match)}")
print("\nEjemplos sin match:")
for orig, excel_v, cr, ef in no_match[:15]:
    print(f"  sistema='{orig}' → buscado='{excel_v}' (CR={cr}, ef={ef})")

cur.close()
conn.close()
