"""
Completa fecha_inicio en dim_concurso cruzando codigo_cargo con CARGO del CSV de bajas.
"""
import csv, re, psycopg2
from datetime import datetime

DB  = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
CSV = "/mnt/c/Desarrollo/SRH/SRRHH-Legacy/Doc/Referencias/Bajas_salud_20261115.csv"

def parse_date(v):
    if not v: return None
    s = str(v).strip()
    for fmt in ('%d/%m/%Y %H:%M:%S', '%d/%m/%Y', '%Y-%m-%d'):
        try: return datetime.strptime(s, fmt).date()
        except: pass
    return None

# Cargar CSV: CARGO → CARGO_HASTA (la más reciente si hay duplicados)
print("Cargando CSV...")
cargo_fecha = {}
with open(CSV, encoding='utf-8-sig') as f:
    reader = csv.DictReader(f)
    for row in reader:
        cargo = row.get('CARGO', '').strip()
        fecha = parse_date(row.get('CARGO_HASTA', ''))
        if cargo and fecha:
            # Si hay duplicados quedarse con la más reciente
            if cargo not in cargo_fecha or fecha > cargo_fecha[cargo]:
                cargo_fecha[cargo] = fecha

print(f"  {len(cargo_fecha)} cargos con fecha en CSV")

conn = psycopg2.connect(DB)
cur  = conn.cursor()

# Traer concursos sin fecha_inicio que tienen codigo_cargo
cur.execute("""
    SELECT id, codigo_cargo FROM dim_concurso
    WHERE fecha_inicio IS NULL AND codigo_cargo IS NOT NULL
""")
pendientes = cur.fetchall()
print(f"  {len(pendientes)} concursos sin fecha_inicio con codigo_cargo")

ok = 0
for cid, cc in pendientes:
    fecha = cargo_fecha.get(cc)
    if fecha:
        cur.execute("UPDATE dim_concurso SET fecha_inicio = %s WHERE id = %s", (fecha, cid))
        # También actualizar fecha_baja en el hijo si está vacía
        cur.execute("""
            UPDATE dim_concurso_cph SET fecha_baja = %s
            WHERE concurso_id = %s AND fecha_baja IS NULL
        """, (fecha, cid))
        cur.execute("""
            UPDATE dim_concurso_ceetps SET fecha_baja = %s
            WHERE concurso_id = %s AND fecha_baja IS NULL
        """, (fecha, cid))
        ok += 1

conn.commit()
print(f"  {ok} concursos actualizados")

# Resumen final
cur.execute("""
    SELECT tipo, COUNT(*) AS total, COUNT(fecha_inicio) AS con_fecha,
           COUNT(*) - COUNT(fecha_inicio) AS sin_fecha
    FROM dim_concurso GROUP BY tipo ORDER BY tipo
""")
print(f"\n{'tipo':<8} {'total':>6} {'con_fecha':>10} {'sin_fecha':>10}")
for r in cur.fetchall():
    print(f"{r[0]:<8} {r[1]:>6} {r[2]:>10} {r[3]:>10}")

cur.close(); conn.close()
