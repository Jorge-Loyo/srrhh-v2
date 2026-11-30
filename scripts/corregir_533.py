"""
Corrige los 533 codigo_cargo en dim_concurso que no matchean dim_cargos:
1. DOTACION/AMPLIACION → NULL
2. Punto y coma → limpiar y buscar en dim_cargos
3. id_sial sin match → insertar en dim_cargos con código MSGC nuevo
"""
import sys, re, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# ── 1. Nullear DOTACION / AMPLIACION ─────────────────────────────────────────
cur.execute("""
    UPDATE dim_concurso
    SET codigo_cargo = NULL
    WHERE codigo_cargo IN ('DOTACION', 'AMPLIACION')
""")
print(f"1. DOTACION/AMPLIACION → NULL: {cur.rowcount}")
conn.commit()

# ── 2. Limpiar punto y coma ───────────────────────────────────────────────────
cur.execute("""
    UPDATE dim_concurso
    SET codigo_cargo = REPLACE(codigo_cargo, ';', '')
    WHERE codigo_cargo LIKE '%;%'
""")
print(f"2. Punto y coma limpiados: {cur.rowcount}")
conn.commit()

# ── 3. id_sial sin match → insertar en dim_cargos ────────────────────────────
# Obtener los que siguen sin match y son id_sial
cur.execute("""
    SELECT DISTINCT dc.codigo_cargo, dc.codigo_registro, dc.efector,
                    dc.tipo_cargo_id, dc.especialidad_id
    FROM dim_concurso dc
    WHERE dc.codigo_cargo ~ '^[0-9]'
      AND dc.codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos)
""")
sin_match = cur.fetchall()
print(f"\n3. id_sial sin match en dim_cargos: {len(sin_match)}")

# Obtener máximo secuencial por prefijo para generar códigos nuevos
# Prefijo según CR: 87→ENF, 85→TEC, 83→SGAII
def prefijo_por_cr(cr):
    return {'87': 'ENF', '85': 'TEC', '83': 'SGAII'}.get(str(cr), 'ENF')

# Obtener máximos actuales
cur.execute("""
    SELECT codigo_cargo FROM dim_cargos
    WHERE codigo_cargo ~ '^(ENF|TEC|SGAII)-\d+$'
""")
maximos = {'ENF': 0, 'TEC': 0, 'SGAII': 0}
for (cc,) in cur.fetchall():
    m = re.match(r'^(ENF|TEC|SGAII)-(\d+)$', cc)
    if m:
        p, n = m.group(1), int(m.group(2))
        if n > maximos[p]: maximos[p] = n

print(f"  Máximos actuales: {maximos}")

# Insertar en dim_cargos con código nuevo
insertados = 0
for (cc, cr, ef, tc_id, esp_id) in sin_match:
    prefijo = prefijo_por_cr(cr)
    maximos[prefijo] += 1
    nuevo_codigo = f"{prefijo}-{str(maximos[prefijo]).zfill(5)}"

    cur.execute("""
        INSERT INTO dim_cargos
          (codigo_cargo, codigo_registro, efector, tipo_cargo_id, especialidad_id,
           modalidad, estado, sub_estado)
        VALUES (%s, %s, %s, %s, %s, 'POF', 'Vigente', 'Vacante')
        ON CONFLICT (codigo_cargo) DO NOTHING
    """, (nuevo_codigo, cr, ef if ef else None, tc_id, esp_id))

    # Actualizar dim_concurso con el nuevo código
    cur.execute("""
        UPDATE dim_concurso SET codigo_cargo = %s
        WHERE codigo_cargo = %s
    """, (nuevo_codigo, cc))
    insertados += 1

conn.commit()
print(f"  Insertados en dim_cargos y actualizados en dim_concurso: {insertados}")

# ── Resumen ───────────────────────────────────────────────────────────────────
print("\nResumen final:")
cur.execute("SELECT COUNT(*) FROM dim_concurso WHERE codigo_cargo IS NOT NULL AND codigo_cargo NOT IN (SELECT codigo_cargo FROM dim_cargos)")
print(f"  dim_concurso con codigo_cargo sin match: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_concurso WHERE codigo_cargo IS NULL")
print(f"  dim_concurso sin codigo_cargo: {cur.fetchone()[0]}")
cur.execute("SELECT COUNT(*) FROM dim_cargos")
print(f"  dim_cargos total: {cur.fetchone()[0]}")

cur.close()
conn.close()
print("\n✓ Listo")
