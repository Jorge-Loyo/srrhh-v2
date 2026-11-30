import sys
import openpyxl

sys.stdout.reconfigure(encoding='utf-8')

wb = openpyxl.load_workbook(
    r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx',
    read_only=True, data_only=True
)
ws = wb['NOMINAL DE CARGOS']
rows = [r for r in ws.iter_rows(min_row=3, values_only=True) if r[0]]
print(f'Total filas: {len(rows)}')

# Columnas: 0=codigo_cargo, 1=cr, 2=carrera, 3=sigla, 4=nombre, 5=tipo, 13=id_sial
prefijos = {}
for r in rows:
    p = str(r[0]).split('-')[0]
    prefijos[p] = prefijos.get(p, 0) + 1

print('\nPrefijos:')
for k, v in sorted(prefijos.items()):
    print(f'  {k}: {v}')

print('\nEjemplos:')
for r in rows[:5]:
    print(f'  {r[0]} | CR={r[1]} | id_sial={r[13]}')
