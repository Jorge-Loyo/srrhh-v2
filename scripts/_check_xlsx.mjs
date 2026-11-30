import fs from 'node:fs'
const p = "/mnt/c/Desarrollo/SRH/SRRHH-Legacy/Doc/Referencias/Archivo_de_concursos_15-11 (3).xlsx"
console.log('existe:', fs.existsSync(p))
if (fs.existsSync(p)) console.log('size:', fs.statSync(p).size)
