import sys, re, psycopg2

sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"

conn = psycopg2.connect(DB)
cur  = conn.cursor()

# Estado actual
cur.execute("SELECT codigo_cargo FROM dim_cargos WHERE codigo_cargo !~ '^[0-9]' ORDER BY codigo_cargo LIMIT 10")
print("dim_cargos normalizados (primeros 10):")
for (cc,) in cur.fetchall():
    print(f"  '{cc}'")

cur.execute("SELECT codigo_cargo FROM dim_concurso WHERE codigo_cargo IS NOT NULL ORDER BY codigo_cargo LIMIT 10")
print("\ndim_concurso (primeros 10):")
for (cc,) in cur.fetchall():
    print(f"  '{cc}'")

# Contar dígitos en la parte numérica final
cur.execute("SELECT codigo_cargo FROM dim_cargos WHERE codigo_cargo !~ '^[0-9]'")
cargos_norm = [r[0] for r in cur.fetchall()]

digitos = {}
for cc in cargos_norm:
    m = re.search(r'-(\d+)$', cc)
    if m:
        n = len(m.group(1))
        digitos[n] = digitos.get(n, 0) + 1
print(f"\nDistribución de dígitos en dim_cargos normalizados: {digitos}")

cur.execute("SELECT codigo_cargo FROM dim_concurso WHERE codigo_cargo IS NOT NULL AND codigo_cargo !~ '^[0-9]'")
conc_norm = [r[0] for r in cur.fetchall()]
digitos_c = {}
for cc in conc_norm:
    m = re.search(r'-(\d+)$', cc)
    if m:
        n = len(m.group(1))
        digitos_c[n] = digitos_c.get(n, 0) + 1
print(f"Distribución de dígitos en dim_concurso: {digitos_c}")

cur.close()
conn.close()
