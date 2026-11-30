"""
Migración: reemplaza codigo_cargo en dim_cargos y dim_concurso
con los códigos reales del Excel MSGC (5 dígitos).

Cruce:
  - dim_cargos normalizados (CPH-G-000529 etc.): 6→5 dígitos (quitar 0 extra)
  - dim_cargos id_sial (000147367-1 etc.): buscar en Excel por id_sial_rol
  - dim_concurso.codigo_cargo: mismo cruce que dim_cargos (FK)
"""
import sys
import re
import psycopg2
import openpyxl

sys.stdout.reconfigure(encoding='utf-8')

DB   = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

# ── Cargar Excel ──────────────────────────────────────────────────────────────
print("Cargando Excel...")
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']

excel_by_sial   = {}  # id_sial_rol → codigo_msgc (5 dígitos)
excel_by_codigo5 = {} # codigo_5dig → codigo_msgc (para verificar)

for r in ws.iter_rows(min_row=3, values_only=True):
    if not r[0]: continue
    codigo = str(r[0]).strip()
    id_sial = str(r[13]).strip() if r[13] else None
    if id_sial and id_sial != 'None':
        excel_by_sial[id_sial] = codigo
    excel_by_codigo5[codigo] = id_sial

print(f"  {len(excel_by_sial)} entradas con id_sial, {len(excel_by_codigo5)} códigos totales")

# ── Helpers ───────────────────────────────────────────────────────────────────

def codigo6_a_5(cc):
    """CPH-G-000529 → CPH-G-00529 (quita el 0 extra del padding 6→5)"""
    m = re.match(r'^(.+?)-(\d{6})$', cc)
    if not m:
        return None
    prefix, num = m.group(1), m.group(2)
    n = int(num)
    return f"{prefix}-{str(n).zfill(5)}"

# ── Conectar ──────────────────────────────────────────────────────────────────
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# ── Leer dim_cargos ───────────────────────────────────────────────────────────
cur.execute("SELECT codigo_cargo, codigo_registro, efector FROM dim_cargos ORDER BY codigo_cargo")
cargos = cur.fetchall()

# Construir mapa: codigo_cargo_actual → codigo_nuevo
renames = {}   # old → new
sin_match = []

for (cc, cr, ef) in cargos:
    if not cc:
        continue

    if cc[0].isdigit():
        # Es id_sial_rol → buscar en Excel
        nuevo = excel_by_sial.get(cc)
        if nuevo:
            renames[cc] = nuevo
        else:
            sin_match.append((cc, cr, ef))
    else:
        # Es código normalizado 6 dígitos → convertir a 5
        nuevo = codigo6_a_5(cc)
        if nuevo and nuevo in excel_by_codigo5:
            renames[cc] = nuevo
        elif nuevo:
            # El código 5 dígitos no está en el Excel (cargo nuevo sin asignar aún)
            renames[cc] = nuevo  # igual lo convertimos a 5 dígitos
        else:
            sin_match.append((cc, cr, ef))

print(f"\nPlan de migración:")
print(f"  Con rename: {len(renames)}")
print(f"  Sin match (quedan igual): {len(sin_match)}")

if sin_match:
    print(f"\nSin match (primeros 10):")
    for cc, cr, ef in sin_match[:10]:
        print(f"  {cc} (CR={cr}, ef={ef})")

# Verificar colisiones: ¿algún nuevo código ya existe en dim_cargos?
nuevos = set(renames.values())
existentes = {cc for (cc, cr, ef) in cargos}
colisiones = nuevos & (existentes - set(renames.keys()))
if colisiones:
    print(f"\n⚠ Colisiones detectadas: {colisiones}")
    sys.exit(1)

# Verificar duplicados en los nuevos
if len(nuevos) < len(renames):
    from collections import Counter
    cnt = Counter(renames.values())
    dups = {k: v for k, v in cnt.items() if v > 1}
    print(f"\n⚠ Duplicados en nuevos códigos: {dups}")
    sys.exit(1)

print(f"\nEjemplos de rename:")
for old, new in list(renames.items())[:10]:
    print(f"  '{old}' → '{new}'")

# ── Ejecutar migración ────────────────────────────────────────────────────────
print("\nEjecutando migración...")

# dim_cargos es PK → hay que renombrar en orden para evitar conflictos
# Estrategia: usar nombre temporal primero, luego el definitivo
# (o deshabilitar FK temporalmente)

# 1. Deshabilitar FK de dim_concurso → dim_cargos temporalmente
cur.execute("ALTER TABLE dim_concurso DROP CONSTRAINT IF EXISTS dim_concurso_codigo_cargo_fkey")
conn.commit()

# 2. Renombrar en dim_cargos (PK)
ok_cargos = 0
for old, new in renames.items():
    cur.execute(
        "UPDATE dim_cargos SET codigo_cargo = %s WHERE codigo_cargo = %s",
        (new, old)
    )
    ok_cargos += cur.rowcount

conn.commit()
print(f"  dim_cargos: {ok_cargos} actualizados")

# 3. Actualizar dim_concurso.codigo_cargo con el mismo mapa
ok_conc = 0
for old, new in renames.items():
    cur.execute(
        "UPDATE dim_concurso SET codigo_cargo = %s WHERE codigo_cargo = %s",
        (new, old)
    )
    ok_conc += cur.rowcount

conn.commit()
print(f"  dim_concurso: {ok_conc} actualizados")

# 4. Verificar estado final
cur.execute("""
    SELECT LEFT(codigo_cargo, POSITION('-' IN REVERSE(codigo_cargo)) * -1 + LENGTH(codigo_cargo) + 1 - 1) as prefix,
           LENGTH(REVERSE(SPLIT_PART(REVERSE(codigo_cargo), '-', 1))) as num_digits,
           COUNT(*) as n
    FROM dim_cargos
    WHERE codigo_cargo !~ '^[0-9]'
    GROUP BY 1, 2
    ORDER BY 1
""")
# Más simple:
cur.execute("""
    SELECT codigo_cargo FROM dim_cargos ORDER BY codigo_cargo LIMIT 10
""")
print("\nEjemplos dim_cargos post-migración:")
for (cc,) in cur.fetchall():
    print(f"  {cc}")

cur.execute("""
    SELECT codigo_cargo FROM dim_concurso WHERE codigo_cargo IS NOT NULL ORDER BY codigo_cargo LIMIT 10
""")
print("\nEjemplos dim_concurso post-migración:")
for (cc,) in cur.fetchall():
    print(f"  {cc}")

# Resumen prefijos
cur.execute("SELECT codigo_cargo FROM dim_cargos")
prefijos = {}
for (cc,) in cur.fetchall():
    m = re.match(r'^(.+?)-(\d+)$', cc)
    p = m.group(1) if m else cc[:8]
    prefijos[p] = prefijos.get(p, 0) + 1
print("\nPrefijos finales en dim_cargos:")
for k, v in sorted(prefijos.items()):
    print(f"  {k}: {v}")

cur.close()
conn.close()
print("\n✓ Migración completada")
