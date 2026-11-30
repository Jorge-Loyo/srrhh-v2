import sys, openpyxl
sys.stdout.reconfigure(encoding='utf-8')

XLSX = r'C:\Desarrollo\SRH\SRRHH-Legacy\Doc\Referencias\Seguimiento_Cargos_MSGC_22-11-26.xlsx'

wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
ws = wb['NOMINAL DE CARGOS']

# Headers fila 2
headers = [str(c).strip() if c else '' for c in list(ws.iter_rows(min_row=2, max_row=2, values_only=True))[0]]
print("Columnas Excel (índice: nombre):")
for i, h in enumerate(headers):
    if h:
        print(f"  {i}: {h}")

# Muestra de 5 filas
print("\nMuestra 5 filas:")
rows = [r for r in ws.iter_rows(min_row=3, values_only=True) if r[0]]
for r in rows[:5]:
    for i, h in enumerate(headers):
        if h and i < len(r) and r[i] is not None:
            print(f"  [{i}] {h}: {r[i]}")
    print()

# Valores únicos de columnas clave
print("Valores únicos 'Tipo' (col 5):")
tipos = set(str(r[5]).strip() for r in rows if r[5])
for t in sorted(tipos): print(f"  {t}")

print("\nValores únicos 'Planta / Guardia (CPH)' (col 6):")
plantas = set(str(r[6]).strip() for r in rows if r[6])
for p in sorted(plantas): print(f"  {p}")

print("\nValores únicos 'Estado' (col 7):")
estados = set(str(r[7]).strip() for r in rows if r[7])
for e in sorted(estados): print(f"  {e}")

print("\nValores únicos 'Situación' (col 8):")
sits = set(str(r[8]).strip() for r in rows if r[8])
for s in sorted(sits): print(f"  {s}")

print("\nValores únicos 'Acrónimo' (col 16):")
acrs = set(str(r[16]).strip() for r in rows if r[16])
for a in sorted(acrs): print(f"  {a}")
