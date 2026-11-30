"""
1. Corrige codigo_cargo en dim_concurso: id_sial_rol → codigo MSGC del Excel
2. Pobla etapa desde sub_estado de dim_concurso_cph/ceetps
3. Pobla fecha_inicio desde fecha_baja de los hijos
"""
import sys, psycopg2, openpyxl, re
sys.stdout.reconfigure(encoding='utf-8')

DB   = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
SEGUM = r"C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx"

conn = psycopg2.connect(DB)
cur  = conn.cursor()

# ── 1. Cargar mapa id_sial → codigo_cargo del Excel ──────────────────────────
print("Cargando mapa id_sial → codigo_cargo...")
wb = openpyxl.load_workbook(SEGUM, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']
sial_cc = {}
for r in ws.iter_rows(min_row=3, values_only=True):
    if r[0] and r[13]:
        sial_cc[str(r[13]).strip()] = str(r[0]).strip()
print(f"  {len(sial_cc)} entradas")

# ── 2. Corregir codigo_cargo que son id_sial_rol ──────────────────────────────
print("\nCorrigiendo codigo_cargo id_sial en dim_concurso...")
cur.execute("""
    SELECT id, codigo_cargo FROM dim_concurso
    WHERE codigo_cargo ~ '^[0-9]'
       OR (codigo_cargo IS NOT NULL
           AND codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos))
""")
a_corregir = cur.fetchall()
print(f"  A corregir: {len(a_corregir)}")

# Limpiar punto y coma del codigo_cargo
ok = sin_match = 0
for cid, cc in a_corregir:
    cc_limpio = cc.replace(';', '').strip() if cc else None
    codigo_nuevo = sial_cc.get(cc_limpio) if cc_limpio else None
    if codigo_nuevo:
        cur.execute("UPDATE dim_concurso SET codigo_cargo = %s WHERE id = %s", (codigo_nuevo, cid))
        ok += 1
    else:
        sin_match += 1

conn.commit()
print(f"  Corregidos: {ok}, sin match en Excel: {sin_match}")

# ── 3. Poblar etapa desde sub_estado ─────────────────────────────────────────
print("\nPoblando etapa...")

# CPH: etapas según sub_estado
cur.execute("""
    UPDATE dim_concurso dc
    SET etapa = CASE
        WHEN cph.sub_estado IN ('vacante', 'a-caratulado', 'a-autzn') OR cph.sub_estado IS NULL
            THEN 1
        WHEN cph.sub_estado IN ('b-sorteo jur', 'c-dispo de llamado')
            THEN 2
        WHEN cph.sub_estado IN ('inscripcion', 'examen', 'om')
            THEN 3
        WHEN cph.sub_estado IN ('ifacs', 'insal')
            THEN 4
        WHEN cph.sub_estado IN ('designacion', 'desierto')
            THEN 5
        ELSE 1
    END
    FROM dim_concurso_cph cph
    WHERE cph.concurso_id = dc.id
      AND dc.tipo = 'cph'
""")
print(f"  CPH etapa: {cur.rowcount}")

# CEETPS: etapas según sub_estado
cur.execute("""
    UPDATE dim_concurso dc
    SET etapa = CASE
        WHEN ceetps.sub_estado IS NULL OR ceetps.sub_estado = 'sin autorizar'
            THEN 1
        WHEN ceetps.sub_estado ILIKE '%autoriz%'
            THEN 2
        WHEN ceetps.sub_estado ILIKE '%inscripcion%'
          OR ceetps.sub_estado ILIKE '%examen%'
          OR ceetps.sub_estado ILIKE '%llamado%'
            THEN 3
        WHEN ceetps.sub_estado ILIKE '%ifacs%'
          OR ceetps.sub_estado ILIKE '%insal%'
            THEN 4
        WHEN ceetps.sub_estado ILIKE '%designa%'
          OR ceetps.sub_estado ILIKE '%desierto%'
            THEN 5
        ELSE 1
    END
    FROM dim_concurso_ceetps ceetps
    WHERE ceetps.concurso_id = dc.id
      AND dc.tipo = 'ceetps'
""")
print(f"  CEETPS etapa: {cur.rowcount}")

conn.commit()

# ── 4. Poblar fecha_inicio desde fecha_baja ───────────────────────────────────
print("\nPoblando fecha_inicio...")
cur.execute("""
    UPDATE dim_concurso dc
    SET fecha_inicio = cph.fecha_baja
    FROM dim_concurso_cph cph
    WHERE cph.concurso_id = dc.id
      AND dc.fecha_inicio IS NULL
      AND cph.fecha_baja IS NOT NULL
""")
print(f"  CPH fecha_inicio: {cur.rowcount}")

cur.execute("""
    UPDATE dim_concurso dc
    SET fecha_inicio = ceetps.fecha_baja
    FROM dim_concurso_ceetps ceetps
    WHERE ceetps.concurso_id = dc.id
      AND dc.fecha_inicio IS NULL
      AND ceetps.fecha_baja IS NOT NULL
""")
print(f"  CEETPS fecha_inicio: {cur.rowcount}")

conn.commit()

# ── 5. Completar tipo_cargo_id / especialidad_id faltantes ───────────────────
print("\nCompletando tipo_cargo_id faltantes...")
cur.execute("""
    UPDATE dim_concurso dc
    SET tipo_cargo_id = c.tipo_cargo_id
    FROM dim_cargos c
    WHERE dc.codigo_cargo = c.codigo_cargo
      AND dc.tipo_cargo_id IS NULL
      AND c.tipo_cargo_id IS NOT NULL
""")
print(f"  tipo_cargo_id desde dim_cargos: {cur.rowcount}")

cur.execute("""
    UPDATE dim_concurso dc
    SET especialidad_id = c.especialidad_id
    FROM dim_cargos c
    WHERE dc.codigo_cargo = c.codigo_cargo
      AND dc.especialidad_id IS NULL
      AND c.especialidad_id IS NOT NULL
""")
print(f"  especialidad_id desde dim_cargos: {cur.rowcount}")

conn.commit()

# ── Resumen ───────────────────────────────────────────────────────────────────
print("\nResumen final dim_concurso:")
for col, label in [
    ('tipo_cargo_id',  'tipo_cargo_id'),
    ('especialidad_id','especialidad_id'),
    ('codigo_cargo',   'codigo_cargo'),
    ('etapa',          'etapa'),
    ('fecha_inicio',   'fecha_inicio'),
]:
    cur.execute(f"SELECT COUNT(*) FROM dim_concurso WHERE {col} IS NOT NULL")
    ok = cur.fetchone()[0]
    cur.execute(f"SELECT COUNT(*) FROM dim_concurso WHERE {col} IS NULL")
    null = cur.fetchone()[0]
    print(f"  {label}: {ok} ok / {null} null")

cur.execute("""
    SELECT COUNT(*) FROM dim_concurso dc
    JOIN dim_cargos c ON c.codigo_cargo = dc.codigo_cargo
""")
print(f"\n  codigo_cargo matchea dim_cargos: {cur.fetchone()[0]}")

cur.close()
conn.close()
print("\n✓ Listo")
