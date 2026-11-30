import sys
import openpyxl
import re

sys.stdout.reconfigure(encoding='utf-8')

XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']

prefijos_interes = {'CPH-P', 'CPH-G', 'CPH-J-POF', 'CPH-J-POU', 'ENF', 'TEC', 'SGAII'}
ejemplos = {p: [] for p in prefijos_interes}

for r in ws.iter_rows(min_row=3, values_only=True):
    if not r[0]: continue
    codigo = str(r[0]).strip()
    m = re.match(r'^(.+?)-(\d+)$', codigo)
    if not m: continue
    prefix, num = m.group(1), m.group(2)
    if prefix in prefijos_interes and len(ejemplos[prefix]) < 3:
        ejemplos[prefix].append((codigo, len(num), str(r[13]).strip() if r[13] else None))

for p, rows in sorted(ejemplos.items()):
    for codigo, ndigits, sial in rows:
        print(f"  {p}: '{codigo}' ({ndigits} dígitos) | id_sial={sial}")
