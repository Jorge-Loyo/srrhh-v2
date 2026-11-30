"""
Borra y recarga dim_concurso desde Archivo_de_concursos_22-11.xlsx
Hojas CPH:    CPH POF, CPH POU, CPH JEFES       → tipo=cph
Hojas CEETPS: ENFERMERIA, TECNICOS, CAP ANEXO 2  → tipo=ceetps
codigo_cargo resuelto cruzando cargo_sial con Seguimiento_Cargos_MSGC_22-11-26.xlsx
"""
import re, uuid, unicodedata
from datetime import datetime, date
import openpyxl, psycopg2

DB     = "postgresql://neondb_owner:npg_Sse7auT1knHB@ep-crimson-band-ae8ruvia-pooler.c-2.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
XLSX   = r"C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Archivo_de_concursos_22-11.xlsx"
SEGUM  = r"C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx"

# ── helpers ───────────────────────────────────────────────────────────────────

def norm(v):
    if v is None: return None
    s = str(v).strip()
    return s if s and s not in ('-', '--', '---', 'None', 'nan') else None

def norm_sigla(v):
    s = norm(v)
    return s.upper() if s else None

def norm_cuil(v):
    if not v: return None
    c = re.sub(r'\D', '', str(v).strip())
    return c if len(c) == 11 else None

def norm_cc(v):
    s = norm(v)
    return s[:30] if s else None

def normalizar(v):
    if not v: return None
    s = unicodedata.normalize('NFD', str(v).strip().lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'\s+', ' ', s).strip() or None

def to_date(v):
    if v is None: return None
    if isinstance(v, datetime): return v.date()
    if isinstance(v, date): return v
    s = str(v).strip()
    for fmt in ('%d/%m/%Y', '%Y-%m-%d', '%d-%m-%Y', '%m/%d/%Y'):
        try: return datetime.strptime(s, fmt).date()
        except: pass
    return None

def to_bool(v):
    if v is None: return False
    return str(v).strip().upper() in ('TRUE', 'SI', 'SÍ', '1', 'X', 'VERDADERO')

def map_estado(v):
    s = normalizar(v) or ''
    if any(x in s for x in ('finalizado', 'designado', 'cerrado')): return 'finalizado'
    if any(x in s for x in ('suspendido', 'desierto')):             return 'suspendido'
    if any(x in s for x in ('activo', 'dispo', 'inscripcion', 'examen',
                              'orden', 'insal', 'ifacs', 'designacion',
                              'ite', 'reso', 'resolucion', 'caratulado',
                              'sorteo', 'apto', 'concurso')):        return 'activo'
    if 'autorizado' in s:                                            return 'autorizado'
    return 'no_iniciado'

ESCALAFON_CR = {'POF': '37', 'POU': '37', 'CAPE': '87', 'CEETPS': '85', 'CAP': '83'}

# Correcciones literal_puesto del Excel de concursos → nombre en dim_tipos_cargos
LIT_MAP = {
    'enfermeria':                       'enfermero profesional',
    'enfermero':                        'enfermero profesional',
    'enfermero/a':                      'enfermero profesional',
    'jefatura seccion ca':              'jefe seccion (06)',
    'jefatura div ca':                  'jefe division (04)',
    'jefatura dept ca':                 'jefe departamento (02)',
    'jefatura unid ca':                 'jefe unidad (05)',
    'jefatura seccion':                 'jefe seccion (06)',
    'jefatura div':                     'jefe division (04)',
    'jefatura dept':                    'jefe departamento (02)',
    'jefatura unid':                    'jefe unidad (05)',
    'jefatura sdhos':                   'sub-director (03)',
    'tecnico/a de la salud de guardia': 'tecnico en radiologia',
    'tecnico de la salud':              'tecnico en radiologia',
    'tecnico':                          'tecnico en radiologia',
    'chofer de ambulancias':            'chofer de ambulancia',
}

# ── caches ────────────────────────────────────────────────────────────────────

_tipos    = {}   # (codigo_registro, nombre_norm) → id
_tipos_x  = {}   # nombre_norm → id  (fallback sin CR)
_esps     = {}   # (tipo_cargo_id, nombre_norm)   → id
_esps_x   = {}   # nombre_norm → id  (fallback sin tc_id)
_personas = {}   # cuil → id
_sial_cc  = {}   # id_sial_rol → codigo_cargo

def cargar_caches(cur):
    cur.execute("SELECT id, codigo_registro, nombre FROM dim_tipos_cargos")
    for tid, cr, nombre in cur.fetchall():
        _tipos[(cr, nombre)] = tid
        _tipos_x.setdefault(nombre, tid)

    cur.execute("SELECT id, tipo_cargo_id, nombre FROM dim_especialidades")
    for eid, tcid, nombre in cur.fetchall():
        _esps[(tcid, nombre)] = eid
        _esps_x.setdefault(nombre, eid)

    cur.execute("SELECT id, cuil FROM personas WHERE cuil IS NOT NULL")
    for pid, cuil in cur.fetchall():
        _personas[cuil] = pid

    print("  Cargando mapa id_sial → codigo_cargo del seguimiento...")
    wb = openpyxl.load_workbook(SEGUM, read_only=True, data_only=True)
    ws = wb['NOMINAL DE CARGOS']
    for r in ws.iter_rows(min_row=3, values_only=True):
        if r[0] and r[13]:
            _sial_cc[str(r[13]).strip()] = str(r[0]).strip()
    print(f"  sial_to_codigo: {len(_sial_cc)}")

def resolver_tipo_cargo_id(cr, nombre_raw):
    nombre = normalizar(nombre_raw)
    if not nombre or not cr: return None
    nombre = LIT_MAP.get(nombre, nombre)
    return _tipos.get((cr, nombre)) or _tipos_x.get(nombre)

def resolver_especialidad_id(tc_id, nombre_raw):
    nombre = normalizar(nombre_raw)
    if not nombre or not tc_id: return None
    return _esps.get((tc_id, nombre)) or _esps_x.get(nombre)

def resolver_persona_id(cuil_raw):
    cuil = re.sub(r'\D', '', str(cuil_raw or '').strip())
    return _personas.get(cuil) if len(cuil) == 11 else None

def resolver_codigo_cargo(cargo_sial_raw):
    """Busca el codigo_cargo en el Excel de seguimiento por id_sial_rol."""
    s = norm(cargo_sial_raw)
    return _sial_cc.get(s) if s else None

# ── lector de hoja ────────────────────────────────────────────────────────────

def leer_hoja(ws, marcas):
    rows = list(ws.iter_rows(min_row=1, values_only=True))
    header_idx = 0
    for i, r in enumerate(rows):
        vals = [str(c).strip().upper() for c in r if c]
        if any(m.upper() in vals for m in marcas):
            header_idx = i; break
    headers = [str(c).strip().upper().replace('\n', ' ') if c else '' for c in rows[header_idx]]
    return headers, rows[header_idx + 1:]

def col(row, headers, *names):
    for name in names:
        n = name.upper().replace(' ', '').replace('\n', '')
        for i, h in enumerate(headers):
            if h.replace(' ', '').replace('\n', '') == n:
                return row[i] if i < len(row) else None
    return None

# ── insertar padre ────────────────────────────────────────────────────────────

def insertar_concurso(cur, tipo, motivo, efector, cr,
                      tc_id, esp_id, codigo_cargo, estado, ee_baja, ee_concurso):
    cid = str(uuid.uuid4())
    cur.execute("""
        INSERT INTO dim_concurso
          (id, tipo, motivo_origen, efector, codigo_registro,
           tipo_cargo_id, especialidad_id, codigo_cargo,
           estado, ee_baja, ee_concurso, created_at, updated_at)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW(),NOW())
        RETURNING id
    """, (cid, tipo, motivo or 'baja', efector or 'GCABA',
          cr, tc_id, esp_id, codigo_cargo, estado, ee_baja, ee_concurso))
    return cur.fetchone()[0]

# ── CPH ───────────────────────────────────────────────────────────────────────

def procesar_cph(ws, motivo, conn):
    cur = conn.cursor()
    headers, rows = leer_hoja(ws, ['SIGLA', 'PUESTO- 1', 'PUESTO-1'])
    ok = err = 0

    for row in rows:
        if not any(row): continue
        sigla = norm_sigla(col(row, headers, 'SIGLA'))
        if not sigla: continue

        esc1 = norm(col(row, headers, 'ESCALAFON - 1', 'ESCALAFON-1'))
        esc2 = norm(col(row, headers, 'ESCALAFON - 2', 'ESCALAFON-2'))
        cr   = ESCALAFON_CR.get((esc2 or esc1 or '').upper(), '37')

        p1  = norm(col(row, headers, 'PUESTO- 1', 'PUESTO-1'))
        p2  = norm(col(row, headers, 'PUESTO- 2', 'PUESTO-2'))
        e1  = norm(col(row, headers, 'ESPECIALIDAD BAJA'))
        e2  = norm(col(row, headers, 'ESPECIALIDAD SOLICITADA -2'))
        tc_id  = resolver_tipo_cargo_id(cr, p2 or p1)
        esp_id = resolver_especialidad_id(tc_id, e2 or e1)

        cargo_sial = norm(col(row, headers, 'CARGO SIAL'))
        cc         = resolver_codigo_cargo(cargo_sial) or norm_cc(col(row, headers, 'CÓDIGO DE CARGO (SEGUIMIENTO)', 'CODIGODECARGO(SEGUIMIENTO)'))
        ee_baja    = norm(col(row, headers, 'EE BAJA/ AMPLIACION', 'EEBAJA/AMPLIACION'))
        ee_conc    = norm(col(row, headers, 'EE CONCURSO'))
        estado     = map_estado(col(row, headers, 'ESTADO'))
        sub        = normalizar(col(row, headers, 'SUB ESTADO', 'SUBESTADO'))
        suspendido = estado == 'suspendido'

        f_baja   = to_date(col(row, headers, 'FECHA BAJA'))
        sorteo   = to_date(col(row, headers, 'SORTEO DE JURADO'))
        dispo    = norm(col(row, headers, 'DISPO'))
        fi_desde = to_date(col(row, headers, 'FECHA INSC. DESDE', 'FECHAINSC.DESDE'))
        fi_hasta = to_date(col(row, headers, 'FECHA INSC. HASTA', 'FECHAINSC.HASTA'))
        f_exam   = to_date(col(row, headers, 'EXAMEN PUBLICADO'))
        f_om     = to_date(col(row, headers, 'ORDEN DE MERITO'))
        insal    = norm(col(row, headers, 'INSAL'))
        ee_desig = norm(col(row, headers, 'EE DESIGNACION'))
        nom_des  = norm(col(row, headers, 'NOMBRE DESIGNACION'))
        cuil_des = norm_cuil(col(row, headers, 'CUIL'))
        persona_id  = resolver_persona_id(cuil_des)
        carga_doc   = to_bool(col(row, headers, 'CARGA DE DOCUMENTACION'))
        f_apto   = to_date(col(row, headers, 'FECHA APTO MEDICO'))
        f_ite    = to_date(col(row, headers, 'FECHA ITE'))
        reso_f   = to_bool(col(row, headers, 'RESO A LA FIRMA'))
        resol    = norm(col(row, headers, 'RESOLUCIÓN DE DESIGNACIÓN', 'RESOLUCION DE DESIGNACION'))
        f_resol  = to_date(col(row, headers, 'FECHA RESOLUCIÓN', 'FECHA RESOLUCION'))
        d_des    = norm(col(row, headers, 'DISPO DESIERTA'))
        f_d_des  = to_date(col(row, headers, 'FECHA DISPO DESIERTA'))
        cambio_esp = to_bool(col(row, headers, 'CAMBIO ESPECIALIDAD'))

        try:
            cid = insertar_concurso(cur, 'cph', motivo, sigla, cr,
                                    tc_id, esp_id, cc, estado, ee_baja, ee_conc)
            cur.execute("""
                INSERT INTO dim_concurso_cph
                  (id, concurso_id, sub_estado, suspendido, cambio_especialidad,
                   fecha_baja, sorteo_jurado, disposicion,
                   fecha_insc_desde, fecha_insc_hasta,
                   fecha_examen, fecha_orden_merito,
                   insal, ee_designacion,
                   designado_ref_nombre, designado_ref_cuil, persona_designada_id,
                   carga_documentacion, fecha_apto_medico, fecha_ite,
                   reso_a_la_firma, resolucion_designacion, fecha_resolucion,
                   cargo_sial, dispo_desierta, fecha_dispo_desierta,
                   created_at, updated_at)
                VALUES (gen_random_uuid(),%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW(),NOW())
            """, (cid, sub, suspendido, cambio_esp,
                  f_baja, sorteo, dispo,
                  fi_desde, fi_hasta, f_exam, f_om,
                  insal, ee_desig,
                  nom_des, cuil_des, persona_id,
                  carga_doc, f_apto, f_ite,
                  reso_f, resol, f_resol,
                  cargo_sial, d_des, f_d_des))
            ok += 1
        except Exception as e:
            print(f"  ERR CPH {sigla}: {e}")
            conn.rollback(); cur = conn.cursor()
            err += 1

    conn.commit(); cur.close()
    print(f"  → {ok} ok, {err} errores")

# ── CEETPS ────────────────────────────────────────────────────────────────────

def procesar_ceetps(ws, motivo, conn):
    cur = conn.cursor()
    headers, rows = leer_hoja(ws, ['SIGLA', 'CODIGO DE REGISTRO'])
    ok = err = 0

    for row in rows:
        if not any(row): continue
        sigla = norm_sigla(col(row, headers, 'SIGLA', 'SIGLA EFECTOR'))
        if not sigla: continue

        cr  = norm(col(row, headers, 'CODIGO DE REGISTRO')) or '87'
        esc = norm(col(row, headers, 'ESCALAFON'))
        if not cr and esc: cr = ESCALAFON_CR.get(esc.upper(), '87')

        p_b = norm(col(row, headers, 'PUESTO BAJA'))
        p_s = norm(col(row, headers, 'PUESTO SOLICITADO'))
        e_b = norm(col(row, headers, 'ESPECIALIDAD BAJA'))
        e_s = norm(col(row, headers, 'ESPECIALIDAD SOLICITADA'))
        tc_id  = resolver_tipo_cargo_id(cr, p_s or p_b)
        esp_id = resolver_especialidad_id(tc_id, e_s or e_b)

        cargo_sial = norm(col(row, headers, 'CARGO SIAL'))
        cc         = resolver_codigo_cargo(cargo_sial) or norm_cc(col(row, headers, 'CARGO', 'CÓDIGO DE CARGO (SEGUIMIENTO)'))
        ee_baja    = norm(col(row, headers, 'EX BAJA/AMPLIACION', 'EXBAJA/AMPLIACION'))
        ee_conc    = norm(col(row, headers, 'EXPEDIENTE CONCURSO'))
        if_aut     = norm(col(row, headers, 'IF AUTORIZACION'))
        f_aut      = to_date(col(row, headers, 'FECHA AUTORIZACION'))
        estado_raw = norm(col(row, headers, 'ESTADO CONCURSO'))
        estado     = map_estado(estado_raw)
        sub        = normalizar(estado_raw)
        suspendido = estado == 'suspendido'
        ee_desig   = norm(col(row, headers, 'EXPEDIENTE DE DESIGNACION'))
        resol      = norm(col(row, headers, 'RESOLUCIÓN DE DESIGNACIÓN', 'RESOLUCION DE DESIGNACION'))
        nom_des    = norm(col(row, headers, 'NOMBRE Y APELLIDO'))
        cuil_des   = norm_cuil(col(row, headers, 'CUIL'))
        persona_id = resolver_persona_id(cuil_des)
        obs        = norm(col(row, headers, 'OBSERVACIONES'))

        try:
            cid = insertar_concurso(cur, 'ceetps', motivo, sigla, cr,
                                    tc_id, esp_id, cc, estado, ee_baja, ee_conc)
            cur.execute("""
                INSERT INTO dim_concurso_ceetps
                  (id, concurso_id, sub_estado, suspendido,
                   if_autorizacion, fecha_autorizacion,
                   expediente_designacion, resolucion_designacion,
                   designado_ref_nombre, designado_ref_cuil, persona_designada_id,
                   observaciones, created_at, updated_at)
                VALUES (gen_random_uuid(),%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW(),NOW())
            """, (cid, sub, suspendido, if_aut, f_aut,
                  ee_desig, resol, nom_des, cuil_des, persona_id, obs))
            ok += 1
        except Exception as e:
            print(f"  ERR CEETPS {sigla}: {e}")
            conn.rollback(); cur = conn.cursor()
            err += 1

    conn.commit(); cur.close()
    print(f"  → {ok} ok, {err} errores")

# ── CAP ANEXO 2 ───────────────────────────────────────────────────────────────

def procesar_cap(ws, conn):
    cur = conn.cursor()
    headers, rows = leer_hoja(ws, ['SIGLA EFECTOR', 'PUESTO SOLICITADO'])
    ok = err = 0

    for row in rows:
        if not any(row): continue
        sigla = norm_sigla(col(row, headers, 'SIGLA EFECTOR', 'SIGLA'))
        if not sigla: continue

        cr  = '83'
        p_s = norm(col(row, headers, 'PUESTO SOLICITADO'))
        p_b = norm(col(row, headers, 'PUESTO BAJA'))
        e_b = norm(col(row, headers, 'ESPECIALIDAD BAJA'))
        tc_id  = resolver_tipo_cargo_id(cr, p_s or p_b)
        esp_id = resolver_especialidad_id(tc_id, e_b)

        cargo_sial = norm(col(row, headers, 'CARGO SIAL'))
        cc         = resolver_codigo_cargo(cargo_sial) or norm_cc(col(row, headers, 'CARGO', 'CÓDIGO DE CARGO (SEGUIMIENTO)'))
        ee_baja    = norm(col(row, headers, 'EX BAJA/AMPLIACION'))
        ee_conc    = norm(col(row, headers, 'EXPEDIENTE CONCURSO'))
        f_aut      = to_date(col(row, headers, 'FECHA AUTORIZACION'))
        f_carat    = to_date(col(row, headers, 'FECHA CARATULACIÓN EE CONCURSO', 'FECHACARATULACIONEECONCURSO'))
        estado_raw = norm(col(row, headers, 'ESTADO CONCURSO'))
        estado     = map_estado(estado_raw)
        sub        = normalizar(estado_raw)
        suspendido = estado == 'suspendido'
        dispo_ll   = norm(col(row, headers, 'DISPOSICION DE LLAMADO A CONCURSO'))
        f_ifacs    = to_date(col(row, headers, 'FECHA IFACS'))
        f_insal    = to_date(col(row, headers, 'FECHA INSAL'))
        ee_desig   = norm(col(row, headers, 'EXPEDIENTE DE DESIGNACION'))
        p_des      = norm(col(row, headers, 'PUESTO DESIGNADO'))
        cuil_des   = norm_cuil(col(row, headers, 'CUIL DESIGNADO'))
        nom_des    = norm(col(row, headers, 'NOMBRE Y APELLIDO'))
        persona_id = resolver_persona_id(cuil_des)
        est_apto   = norm(col(row, headers, 'ESTADO APTO'))
        nro_apto   = norm(col(row, headers, 'N° APTO MEDICO'))
        f_proy     = to_date(col(row, headers, 'FECHA PROYECTO DISPO'))
        dispo_des  = norm(col(row, headers, 'DISPO DESIGNACIÓN', 'DISPODISIGNACION'))
        resol      = norm(col(row, headers, 'RESOLUCIÓN DE DESIGNACIÓN', 'RESOLUCION DE DESIGNACION'))
        alta_sial  = to_bool(col(row, headers, 'ALTA SIAL'))

        try:
            cid = insertar_concurso(cur, 'ceetps', 'baja', sigla, cr,
                                    tc_id, esp_id, cc, estado, ee_baja, ee_conc)
            cur.execute("""
                INSERT INTO dim_concurso_ceetps
                  (id, concurso_id, sub_estado, suspendido,
                   fecha_autorizacion, fecha_caratulacion, dispo_llamado,
                   fecha_ifacs, fecha_insal,
                   expediente_designacion, puesto_designado,
                   designado_ref_cuil, designado_ref_nombre, persona_designada_id,
                   estado_apto, numero_apto_medico, fecha_proyecto_dispo,
                   dispo_designacion, resolucion_designacion, alta_sial,
                   created_at, updated_at)
                VALUES (gen_random_uuid(),%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW(),NOW())
            """, (cid, sub, suspendido,
                  f_aut, f_carat, dispo_ll, f_ifacs, f_insal,
                  ee_desig, p_des, cuil_des, nom_des, persona_id,
                  est_apto, nro_apto, f_proy, dispo_des, resol, alta_sial))
            ok += 1
        except Exception as e:
            print(f"  ERR CAP {sigla}: {e}")
            conn.rollback(); cur = conn.cursor()
            err += 1

    conn.commit(); cur.close()
    print(f"  → {ok} ok, {err} errores")

# ── main ──────────────────────────────────────────────────────────────────────

def main():
    conn = psycopg2.connect(DB)
    cur  = conn.cursor()

    print("Cargando caches...")
    cargar_caches(cur)
    print(f"  tipos={len(_tipos)}, especialidades={len(_esps)}, personas={len(_personas)}")
    cur.close()

    print("Borrando dim_concurso...")
    cur2 = conn.cursor()
    cur2.execute("DELETE FROM dim_concurso")
    conn.commit(); cur2.close()
    print("  OK")

    wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)

    print("CPH POF..."); procesar_cph(wb['CPH POF'], 'baja', conn)
    print("CPH POU..."); procesar_cph(wb['CPH POU'], 'baja', conn)
    print("CPH JEFES..."); procesar_cph(wb['CPH JEFES'], 'baja', conn)
    print("ENFERMERIA..."); procesar_ceetps(wb['ENFERMERIA'], 'baja', conn)
    print("TECNICOS..."); procesar_ceetps(wb['TECNICOS'], 'baja', conn)
    print("CAP ANEXO 2..."); procesar_cap(wb['CAP ANEXO 2'], conn)

    conn.close()

    conn2 = psycopg2.connect(DB)
    cur2  = conn2.cursor()
    cur2.execute("""
        SELECT tipo, estado,
               COUNT(*) AS total,
               COUNT(tipo_cargo_id) AS con_tipo,
               COUNT(especialidad_id) AS con_esp,
               COUNT(codigo_cargo) AS con_codigo
        FROM dim_concurso
        GROUP BY tipo, estado ORDER BY tipo, estado
    """)
    print(f"\n{'tipo':<8} {'estado':<15} {'total':>6} {'tipo':>6} {'esp':>6} {'codigo':>7}")
    for r in cur2.fetchall():
        print(f"  {r[0]:<8} {r[1]:<15} {r[2]:>6} {r[3]:>6} {r[4]:>6} {r[5]:>7}")
    cur2.close(); conn2.close()

if __name__ == '__main__':
    main()
