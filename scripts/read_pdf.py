from pdfminer.high_level import extract_text
text = extract_text('/mnt/c/Desarrollo/SRH/SRRHH-Legacy/Doc/Referencias/Mapeo de cargos MSGC respuestas para el desarrollo del sistema.pdf')
print(text)
