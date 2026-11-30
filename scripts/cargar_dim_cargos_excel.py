"""
Carga dim_cargos desde Seguimiento_Cargos_MSGC_22-11-26.xlsx
"""
import sys, re, unicodedata, psycopg2, openpyxl
sys.stdout.reconfigure(encoding='utf-8')

DB   = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

def norm(v):
    if v is None: return None
    s = str(v).strip()
    return s if s and s not in ('None', 'nan', '-') else None

def normalizar(v):
    if not v: return None
    s = unicodedata.normalize('NFD', str(v).strip().lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'\s+', ' ', s).strip() or None

def map_modalidad(v):
    s = norm(v)
    if not s: return None
    return 'POF' if s == 'Planta' else 'POU'

# ── caches ────────────────────────────────────────────────────────────────────
conn = psycopg2.connect(DB)
cur  = conn.cursor()

print("Cargando caches...")
cur.execute("SELECT sigla FROM dim_efectores")
efectores_validos = {r[0] for r in cur.fetchall()}

cur.execute("SELECT id, codigo_registro, nombre FROM dim_tipos_cargos")
_tipos = {}
for tid, cr, nombre in cur.fetchall():
    _tipos[(cr, normalizar(nombre))] = tid

cur.execute("SELECT id, tipo_cargo_id, nombre FROM dim_especialidades")
_esps = {}
for eid, tcid, nombre in cur.fetchall():
    _esps[(tcid, normalizar(nombre))] = eid

def get_tipo(cr, lit):
    n = normalizar(lit)
    if not n or not cr: return None
    return _tipos.get((str(cr), n)) or next((v for (c,k),v in _tipos.items() if k==n), None)

def get_esp(tcid, esp):
    n = normalizar(esp)
    if not n or not tcid: return None
    return _esps.get((tcid, n)) or next((v for (t,k),v in _esps.items() if k==n), None)

# ── leer Excel ────────────────────────────────────────────────────────────────
print("Leyendo Excel...")
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']
rows = [r for r in ws.iter_rows(min_row=3, values_only=True) if r[0]]
print(f"  {len(rows)} filas")

# ── vaciar ────────────────────────────────────────────────────────────────────
print("Vaciando dim_cargos...")
cur.execute("UPDATE dim_concurso SET codigo_cargo = NULL")
cur.execute("DELETE FROM dim_cargos")
conn.commit()

# ── insertar con COPY ─────────────────────────────────────────────────────────
print("Insertando...")

import io, csv

buf = io.StringIO()
writer = csv.writer(buf, delimiter='\t', quoting=csv.QUOTE_MINIMAL)

sin_efector = sin_tipo = sin_esp = 0

for r in rows:
    codigo     = norm(r[0]);  
    if not codigo: continue
    cr         = norm(r[1])
    sigla      = norm(r[3])
    modalidad  = map_modalidad(r[6])
    estado     = norm(r[7]) or 'Vigente'
    sub_estado = norm(r[8])
    lit        = norm(r[9])
    esp        = norm(r[18])

    efector = sigla if sigla in efectores_validos else None
    if not efector: sin_efector += 1

    tc_id  = get_tipo(cr, lit)
    esp_id = get_esp(tc_id, esp)
    if not tc_id:  sin_tipo += 1
    if not esp_id: sin_esp  += 1

    def col(v): return '' if v is None else str(v)
    writer.writerow([
        col(codigo), col(cr), col(efector), col(modalidad),
        col(estado), col(sub_estado), col(lit), col(esp),
        col(tc_id), col(esp_id)
    ])

buf.seek(0)

cur.copy_expert("""
    COPY dim_cargos (codigo_cargo, codigo_registro, efector, modalidad,
                     estado, sub_estado, literal_puesto, especialidad_cargo,
                     tipo_cargo_id, especialidad_id)
    FROM STDIN WITH (FORMAT csv, DELIMITER E'\\t', NULL '')
""", buf)

conn.commit()

# ── resumen ───────────────────────────────────────────────────────────────────
cur.execute("SELECT COUNT(*) FROM dim_cargos")
total = cur.fetchone()[0]
print(f"\n✓ dim_cargos: {total} registros")
print(f"  Sin efector:      {sin_efector}")
print(f"  Sin tipo_cargo:   {sin_tipo}")
print(f"  Sin especialidad: {sin_esp}")

cur.execute("""
    SELECT REGEXP_REPLACE(codigo_cargo, '-\d+$', '') as p, COUNT(*) as n
    FROM dim_cargos GROUP BY 1 ORDER BY 2 DESC LIMIT 15
""")
print("\nPrefijos:")
for p, n in cur.fetchall():
    print(f"  {p}: {n}")

cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE tipo_cargo_id IS NOT NULL")
print(f"\nCon tipo_cargo_id:  {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE especialidad_id IS NOT NULL")
print(f"Con especialidad_id:{cur.fetchone()[0]}")

cur.close()
conn.close()
