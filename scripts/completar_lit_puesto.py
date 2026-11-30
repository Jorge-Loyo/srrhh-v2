import sys, psycopg2
sys.stdout.reconfigure(encoding='utf-8')

DB = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
conn = psycopg2.connect(DB)
cur  = conn.cursor()

# Mapa acrónimo → literal_puesto canónico (nombres de dim_tipos_cargos)
ACRON_LIT = {
    'CPH-P':      'Médico de Planta',
    'CPH-G':      'Profesional Guardia Médico',
    'CPH-J-POF':  'Jefe Sección (06)',
    'CPH-J-POU':  'Jefe Sección (06)',
    'CPH-D':      'Director (01)',
    'CPH-SD':     'Sub-Director (03)',
    'ENF':        'Enfermero Profesional',
    'ENF-J':      'Jefe Sección (06)',
    'ENF-ATP':    'Enfermero Profes. ATP',
    'TEC':        'Técnico en Radiología',
    'TEC-J':      'Jefe Sección (06)',
    'SGAII':      'Auxiliar Administrativo',
    'SGAII-J':    'Jefe Sección (06)',
    'EG':         'Analista Administrativo General',
    'EG-J':       'Jefe Sección (06)',
}

# Obtener nombres reales desde dim_tipos_cargos para usar los exactos
cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre ILIKE 'medico de planta' LIMIT 1")
r = cur.fetchone()
print(f"Nombre real 'medico de planta': {r[0] if r else 'NO ENCONTRADO'}")

# Usar los nombres normalizados que ya están en dim_tipos_cargos
cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre = 'medico de planta'")
r = cur.fetchone(); medico_planta = r[0] if r else 'medico de planta'

cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre = 'profesional guardia medico'")
r = cur.fetchone(); guardia_medico = r[0] if r else 'profesional guardia medico'

cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre = 'jefe seccion (06)'")
r = cur.fetchone(); jefe_seccion = r[0] if r else 'jefe seccion (06)'

cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre = 'director (01)'")
r = cur.fetchone(); director = r[0] if r else 'director (01)'

cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre = 'sub-director (03)'")
r = cur.fetchone(); subdirector = r[0] if r else 'sub-director (03)'

cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre = 'enfermero profesional'")
r = cur.fetchone(); enf_prof = r[0] if r else 'enfermero profesional'

cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre = 'enfermero profes. atp'")
r = cur.fetchone(); enf_atp = r[0] if r else 'enfermero profes. atp'

cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre = 'tecnico en radiologia'")
r = cur.fetchone(); tec_rad = r[0] if r else 'tecnico en radiologia'

cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre = 'auxiliar administrativo'")
r = cur.fetchone(); aux_adm = r[0] if r else 'auxiliar administrativo'

cur.execute("SELECT nombre FROM dim_tipos_cargos WHERE nombre = 'analista administrativo general'")
r = cur.fetchone(); anal_adm = r[0] if r else 'analista administrativo general'

updates = [
    ("CPH-P-%",     medico_planta),
    ("CPH-G-%",     guardia_medico),
    ("CPH-J-POF-%", jefe_seccion),
    ("CPH-J-POU-%", jefe_seccion),
    ("CPH-D-%",     director),
    ("CPH-SD-%",    subdirector),
    ("ENF-ATP-%",   enf_atp),
    ("ENF-J-%",     jefe_seccion),
    ("ENF-%",       enf_prof),
    ("TEC-J-%",     jefe_seccion),
    ("TEC-%",       tec_rad),
    ("SGAII-J-%",   jefe_seccion),
    ("SGAII-%",     aux_adm),
    ("EG-J-%",      jefe_seccion),
    ("EG-%",        anal_adm),
]

total = 0
for patron, lit in updates:
    cur.execute("""
        UPDATE dim_cargos SET literal_puesto = %s
        WHERE literal_puesto IS NULL AND codigo_cargo LIKE %s
    """, (lit, patron))
    if cur.rowcount:
        print(f"  {patron}: {cur.rowcount} → '{lit}'")
        total += cur.rowcount

conn.commit()
print(f"\nTotal actualizados: {total}")

cur.execute("SELECT COUNT(*) FROM dim_cargos WHERE literal_puesto IS NULL")
print(f"Sin literal_puesto restantes: {cur.fetchone()[0]}")

cur.close()
conn.close()
