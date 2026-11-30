import sys
import psycopg2
import openpyxl

sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

# Cargar Excel: codigo_msgc → data
print("Cargando Excel...")
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']

excel_by_codigo = {}  # codigo_msgc → (id_sial, cr, sigla, estado)
for r in ws.iter_rows(min_row=3, values_only=True):
    if not r[0]: continue
    codigo_msgc = str(r[0]).strip()
    id_sial = str(r[13]).strip() if r[13] else None
    cr = str(r[1]).strip() if r[1] else None
    sigla = str(r[3]).strip() if r[3] else None
    estado = str(r[7]).strip() if r[7] else None
    excel_by_codigo[codigo_msgc] = (id_sial, cr, sigla, estado)

print(f"Excel: {len(excel_by_codigo)} códigos")

# Cargar dim_cargos normalizados
conn = psycopg2.connect(DB)
cur = conn.cursor()
cur.execute("""
    SELECT codigo_cargo, codigo_registro, efector
    FROM dim_cargos
    WHERE codigo_cargo !~ '^[0-9]'
    ORDER BY codigo_cargo
""")
norm_cargos = cur.fetchall()
print(f"Normalizados en dim_cargos: {len(norm_cargos)}")

# Ver ejemplos de ambos lados para comparar
print("\nEjemplos dim_cargos normalizados:")
for cc, cr, ef in norm_cargos[:10]:
    print(f"  '{cc}'")

print("\nEjemplos Excel CPH:")
cph_excel = [(k, v) for k, v in excel_by_codigo.items() if k.startswith('CPH-')]
for k, v in cph_excel[:10]:
    print(f"  '{k}'")

# Intentar match directo
match_directo = sum(1 for (cc, cr, ef) in norm_cargos if cc in excel_by_codigo)
print(f"\nMatch directo: {match_directo}/{len(norm_cargos)}")

# Intentar normalizar: quitar ceros extra en el número
def normalizar_codigo(cc):
    """CPH-G-000529 → CPH-G-00529 (5 dígitos) o CPH-G-529"""
    parts = cc.rsplit('-', 1)
    if len(parts) == 2:
        prefix, num = parts
        # Probar con diferentes cantidades de dígitos
        n = int(num) if num.isdigit() else None
        if n is not None:
            return [f"{prefix}-{str(n).zfill(d)}" for d in range(1, 8)]
    return [cc]

match_norm = 0
ejemplos_match = []
for cc, cr, ef in norm_cargos:
    variants = normalizar_codigo(cc)
    for v in variants:
        if v in excel_by_codigo:
            match_norm += 1
            if len(ejemplos_match) < 5:
                ejemplos_match.append((cc, v, excel_by_codigo[v]))
            break

print(f"Match con normalización de dígitos: {match_norm}/{len(norm_cargos)}")
print("\nEjemplos match normalizado:")
for orig, norm_v, data in ejemplos_match:
    print(f"  dim_cargos='{orig}' → Excel='{norm_v}' (id_sial={data[0]}, cr={data[1]})")

cur.close()
conn.close()
