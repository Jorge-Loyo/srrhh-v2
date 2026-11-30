import openpyxl
wb = openpyxl.load_workbook('/mnt/c/Desarrollo/SRH/SRRHH-Legacy/Doc/Referencias/Archivo_de_concursos_15-11 (3).xlsx', read_only=True, data_only=True)
print('Hojas:', wb.sheetnames)
for sh in wb.sheetnames:
    ws = wb[sh]
    rows = list(ws.iter_rows(min_row=1, max_row=3, values_only=True))
    print(f'\n--- {sh} ({ws.max_row} filas) ---')
    for r in rows:
        print(r)
