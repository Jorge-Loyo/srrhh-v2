import openpyxl
wb = openpyxl.load_workbook('/mnt/c/Desarrollo/SRH/SRRHH-Legacy/Doc/Referencias/Archivo_de_concursos_22-11.xlsx', read_only=True, data_only=True)
print("Hojas:", wb.sheetnames)
for sheet in wb.sheetnames:
    ws = wb[sheet]
    rows = list(ws.iter_rows(min_row=1, max_row=6, values_only=True))
    for i, r in enumerate(rows):
        if any(r):
            vals = [str(c).strip().upper() for c in r if c]
            if any(x in ' '.join(vals) for x in ['SIGLA','PUESTO','ESTADO','EE','CUIL']):
                print(f'=== {sheet} (fila {i+1}) ===')
                for j,v in enumerate(r):
                    if v: print(f'  [{j:02d}] {v}')
                break
