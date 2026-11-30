import sys
import psycopg2
import openpyxl

sys.stdout.reconfigure(encoding='utf-8')

DB   = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']

excel_by_sial = {}
for r in ws.iter_rows(min_row=3, values_only=True):
    if not r[0] or not r[13]: continue
    id_sial = str(r[13]).strip()
    codigo  = str(r[0]).strip()
    estado  = str(r[7]).strip() if r[7] else None
    excel_by_sial[id_sial] = (codigo, estado)

conn = psycopg2.connect(DB)
cur  = conn.cursor()
cur.execute("SELECT codigo_cargo, codigo_registro, efector FROM dim_cargos WHERE codigo_cargo ~ '^[0-9]'")
id_sial_cargos = cur.fetchall()

print(f"358 id_sial en dim_cargos: {len(id_sial_cargos)}")
print(f"Excel tiene {len(excel_by_sial)} id_sial")

# Muestra los primeros 5 de dim_cargos y busca manualmente en el Excel
print("\nPrimeros 5 id_sial de dim_cargos:")
for cc, cr, ef in id_sial_cargos[:5]:
    en_excel = excel_by_sial.get(cc)
    print(f"  '{cc}' (CR={cr}, ef={ef}) → Excel: {en_excel}")

# Ver si el formato difiere (espacios, guiones, etc.)
print("\nPrimeros 5 id_sial del Excel (CR 87/85/83):")
count = 0
for sial, (codigo, estado) in excel_by_sial.items():
    prefix = codigo.split('-')[0]
    if prefix in ('ENF', 'TEC', 'SGAII', 'ENF-J', 'TEC-J', 'SGAII-J'):
        print(f"  '{sial}' → {codigo} ({estado})")
        count += 1
        if count >= 5: break

# Ver si alguno de los 358 está en el Excel con estado No vigente
print("\nBuscando los 358 en Excel (incluyendo no vigentes)...")
# Recargar Excel sin filtrar por estado
excel_all = {}
for r in ws.iter_rows(min_row=3, values_only=True):
    if not r[0] or not r[13]: continue
    excel_all[str(r[13]).strip()] = (str(r[0]).strip(), str(r[7]).strip() if r[7] else None)

found = [(cc, cr, ef, excel_all[cc]) for (cc, cr, ef) in id_sial_cargos if cc in excel_all]
not_found = [(cc, cr, ef) for (cc, cr, ef) in id_sial_cargos if cc not in excel_all]
print(f"  Encontrados: {len(found)}")
print(f"  No encontrados: {len(not_found)}")

if found:
    print("\nEjemplos encontrados:")
    for cc, cr, ef, (msgc, estado) in found[:5]:
        print(f"  {cc} → {msgc} ({estado})")

if not_found:
    print("\nEjemplos NO encontrados (primeros 5):")
    for cc, cr, ef in not_found[:5]:
        print(f"  '{cc}' (CR={cr}, ef={ef})")
    # Ver si hay diferencia de formato
    sample = not_found[0][0]
    print(f"\n  Formato muestra: repr='{repr(sample)}'")
    # Buscar similar en Excel
    for sial in list(excel_all.keys())[:3]:
        print(f"  Excel sial repr='{repr(sial)}'")

cur.close()
conn.close()
