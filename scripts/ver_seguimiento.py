import openpyxl
from collections import Counter

wb = openpyxl.load_workbook('/mnt/c/Desarrollo/SRH/SRRHH-Legacy/Doc/Referencias/Seguimiento_Cargos_MSGC_22-11-26.xlsx', read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']
rows = list(ws.iter_rows(min_row=2, values_only=True))
headers = [str(c).strip() if c else '' for c in rows[0]]
print("Headers:", headers[:10])

# Contar por prefijo de código de cargo y carrera
prefijos = Counter()
cr_por_prefijo = {}
sgaii_puestos = set()

for r in rows[1:]:
    if not any(r): continue
    codigo = str(r[0]).strip() if r[0] else ''
    cr     = str(r[1]).strip() if r[1] else ''
    carrera= str(r[2]).strip() if r[2] else ''
    puesto = str(r[4]).strip() if r[4] else ''
    
    prefijo = '-'.join(codigo.split('-')[:-1]) if '-' in codigo else codigo[:6]
    prefijos[prefijo] += 1
    cr_por_prefijo[prefijo] = (cr, carrera)
    
    if 'SGAII' in codigo:
        sgaii_puestos.add(puesto[:50])

print("\nPrefijos y carreras:")
for p, cnt in sorted(prefijos.items(), key=lambda x: -x[1]):
    cr, car = cr_por_prefijo.get(p, ('',''))
    print(f"  {p:<15} CR={cr:<5} {car:<35} n={cnt}")

print("\nPuestos SGAII (muestra):")
for p in sorted(sgaii_puestos)[:20]:
    print(f"  {p}")
