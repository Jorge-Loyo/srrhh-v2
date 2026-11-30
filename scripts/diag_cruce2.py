import sys
import psycopg2
import openpyxl

sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

# Cargar Excel: id_sial_rol → codigo_cargo_msgc (normalizar formato)
print("Cargando Excel...")
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']

excel_by_sial = {}   # id_sial_rol (normalizado) → codigo_msgc
excel_by_codigo = {} # codigo_msgc → row data

for r in ws.iter_rows(min_row=3, values_only=True):
    if not r[0]: continue
    codigo_msgc = str(r[0]).strip()
    id_sial_raw = str(r[13]).strip() if r[13] else None
    cr = str(r[1]).strip() if r[1] else None
    efector_sigla = str(r[3]).strip() if r[3] else None  # col 3 = Sigla (efector)
    estado = str(r[7]).strip() if r[7] else None

    if id_sial_raw and id_sial_raw != 'None':
        # Normalizar: quitar espacios, asegurar formato
        id_sial_norm = id_sial_raw.strip()
        excel_by_sial[id_sial_norm] = (codigo_msgc, cr, efector_sigla, estado)

    excel_by_codigo[codigo_msgc] = (id_sial_raw, cr, efector_sigla, estado)

print(f"Excel: {len(excel_by_sial)} por sial, {len(excel_by_codigo)} por codigo")

# Cargar dim_cargos
conn = psycopg2.connect(DB)
cur = conn.cursor()
cur.execute("SELECT codigo_cargo, codigo_registro, efector FROM dim_cargos ORDER BY codigo_cargo")
cargos = cur.fetchall()

# Para los 358 id_sial sin match: ver si están en Excel con formato diferente
print("\n--- Analizando 358 id_sial sin match ---")
sin_match_ids = [(cc, cr, ef) for (cc, cr, ef) in cargos if cc[0].isdigit()]
print(f"Total id_sial en dim_cargos: {len(sin_match_ids)}")

# Ver algunos del Excel para comparar formato
print("\nFormatos en Excel (primeros 5 id_sial):")
for k in list(excel_by_sial.keys())[:5]:
    print(f"  '{k}'")

print("\nFormatos en dim_cargos (primeros 5 id_sial):")
for cc, cr, ef in sin_match_ids[:5]:
    print(f"  '{cc}'")

# Intentar match con normalización
matched = 0
for cc, cr, ef in sin_match_ids:
    # Probar variantes
    variants = [cc, cc.replace('-', ''), cc.upper(), cc.lower()]
    for v in variants:
        if v in excel_by_sial:
            matched += 1
            break
print(f"\nMatch con normalización: {matched}/{len(sin_match_ids)}")

# Para los 2046 normalizados: cruzar via dim_concurso → cargo_sial
print("\n--- Analizando 2046 códigos normalizados ---")
cur.execute("""
    SELECT dc.codigo_cargo, cph.cargo_sial
    FROM dim_concurso dc
    JOIN dim_concurso_cph cph ON cph.concurso_id = dc.id
    WHERE dc.codigo_cargo IS NOT NULL
      AND cph.cargo_sial IS NOT NULL
""")
concurso_sial = {r[0]: r[1] for r in cur.fetchall()}
print(f"dim_concurso con cargo_sial: {len(concurso_sial)}")

# Ver cuántos de los 2046 tienen cargo_sial
norm_cargos = [(cc, cr, ef) for (cc, cr, ef) in cargos if not cc[0].isdigit()]
print(f"Normalizados en dim_cargos: {len(norm_cargos)}")

con_sial = sum(1 for (cc, cr, ef) in norm_cargos if cc in concurso_sial)
print(f"Normalizados con cargo_sial en concurso: {con_sial}")

# Para los que tienen cargo_sial, ¿matchean en Excel?
match_via_sial = 0
for cc, cr, ef in norm_cargos:
    if cc in concurso_sial:
        sial = concurso_sial[cc]
        if sial in excel_by_sial:
            match_via_sial += 1

print(f"Normalizados que matchean via cargo_sial → Excel: {match_via_sial}")

# Ver ejemplos de match via cargo_sial
print("\nEjemplos match via cargo_sial:")
count = 0
for cc, cr, ef in norm_cargos:
    if cc in concurso_sial:
        sial = concurso_sial[cc]
        if sial in excel_by_sial:
            msgc, xcr, xef, xest = excel_by_sial[sial]
            print(f"  dim_cargos={cc} → cargo_sial={sial} → Excel={msgc} (CR={xcr}, ef={xef})")
            count += 1
            if count >= 5: break

cur.close()
conn.close()
