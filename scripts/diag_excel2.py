import sys, openpyxl
sys.stdout.reconfigure(encoding='utf-8')

XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'
wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']

rows = [r for r in ws.iter_rows(min_row=3, values_only=True) if r[0]]
print(f"Total filas: {len(rows)}")

# Muestra directa
print("\nFila 1:")
r = rows[0]
cols = {0:'codigo',1:'cr',2:'carrera',3:'sigla',4:'nombre',5:'tipo',6:'planta_guardia',
        7:'estado',8:'situacion',9:'lit_puesto',13:'id_sial',16:'acronimo',18:'especialidad_cargo'}
for i, label in cols.items():
    print(f"  {label}: {r[i]}")

print("\nFila 2:")
r = rows[1]
for i, label in cols.items():
    print(f"  {label}: {r[i]}")

# Valores únicos
for col_i, label in [(5,'Tipo'),(6,'Planta/Guardia'),(7,'Estado'),(8,'Situacion'),(16,'Acronimo')]:
    vals = sorted(set(str(r[col_i]).strip() for r in rows if r[col_i] is not None))
    print(f"\n{label} ({len(vals)} únicos): {vals[:20]}")
