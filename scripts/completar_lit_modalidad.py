import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# 1. literal_puesto desde dim_tipos_cargos (para los que tienen tipo_cargo_id)
cur.execute("""
    UPDATE dim_cargos dc
    SET literal_puesto = tc.nombre
    FROM dim_tipos_cargos tc
    WHERE dc.tipo_cargo_id = tc.id
      AND dc.literal_puesto IS NULL
""")
print(f"literal_puesto desde tipos_cargos: {cur.rowcount}")

# 2. modalidad desde acrónimo del codigo_cargo
cur.execute("""
    UPDATE dim_cargos SET modalidad = 'POU'
    WHERE modalidad IS NULL AND (
        codigo_cargo LIKE 'CPH-G-%'
     OR codigo_cargo LIKE 'CPH-J-POU-%'
     OR codigo_cargo LIKE 'ENF-ATP-%'
     OR codigo_cargo LIKE 'TEC-J-%'
     OR codigo_cargo LIKE 'SGAII-J-%'
     OR codigo_cargo LIKE 'R-CPH-G-%'
    )
""")
print(f"modalidad POU inferida: {cur.rowcount}")

cur.execute("""
    UPDATE dim_cargos SET modalidad = 'POF'
    WHERE modalidad IS NULL AND (
        codigo_cargo LIKE 'CPH-P-%'
     OR codigo_cargo LIKE 'CPH-J-POF-%'
     OR codigo_cargo LIKE 'CPH-D-%'
     OR codigo_cargo LIKE 'CPH-SD-%'
     OR codigo_cargo LIKE 'ENF-J-%'
     OR codigo_cargo LIKE 'TEC-%'
     OR codigo_cargo LIKE 'SGAII-%'
     OR codigo_cargo LIKE 'ENF-%'
     OR codigo_cargo LIKE 'AS-%'
     OR codigo_cargo LIKE 'EG-%'
     OR codigo_cargo LIKE 'SG-%'
     OR codigo_cargo LIKE 'RB-%'
     OR codigo_cargo LIKE 'DOC-%'
     OR codigo_cargo LIKE 'GER-%'
     OR codigo_cargo LIKE 'RES-J-%'
     OR codigo_cargo LIKE 'RPB-%'
     OR codigo_cargo LIKE 'PEP-%'
     OR codigo_cargo LIKE 'PGAB-%'
     OR codigo_cargo LIKE 'RM-%'
    )
""")
print(f"modalidad POF inferida: {cur.rowcount}")

conn.commit()

# Resumen
cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE literal_puesto IS NULL")
print(f"\nSin literal_puesto: {cur.fetchone()[0]}")
cur.execute("SELECT modalidad, COUNT(*) FROM dim_cargos GROUP BY 1 ORDER BY 2 DESC")
print("Modalidad:")
for r in cur.fetchall():
    print(f"  {r[0]}: {r[1]}")

cur.close()
conn.close()
