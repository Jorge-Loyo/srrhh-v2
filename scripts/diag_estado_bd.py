import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"

conn = psycopg2.connect(DB)
cur  = conn.cursor()

for tabla, col in [
    ('dim_cargos',          'codigo_cargo'),
    ('dim_concurso',        'codigo_cargo'),
    ('dim_actividad_hechos','codigo_cargo'),
    ('dim_tipos_cargos',    'id'),
    ('dim_especialidades',  'id'),
    ('dim_carreras',        'codigo_registro'),
    ('dim_efectores',       'sigla'),
    ('personas',            'id'),
]:
    cur.execute(f"SELECT COUNT(*) FROM {tabla}")
    n = cur.fetchone()[0]
    print(f"{tabla}: {n}")

print()

# Estructura de dim_cargos
cur.execute("""
    SELECT column_name, data_type, character_maximum_length, is_nullable
    FROM information_schema.columns
    WHERE table_name = 'dim_cargos'
    ORDER BY ordinal_position
""")
print("Columnas dim_cargos:")
for r in cur.fetchall():
    print(f"  {r[0]}: {r[1]}({r[2]}) nullable={r[3]}")

cur.close()
conn.close()
