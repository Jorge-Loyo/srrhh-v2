$file = 'C:\Desarrollo\SRH\SRRHH-Legacy\apps\api\src\modules\padron\padron.service.ts'
$content = [System.IO.File]::ReadAllText($file, [System.Text.UTF8Encoding]::new($false))

# El for loop cierra el if con '    }' pero le falta el '  }' del for antes de 'const resultado'
# Buscamos el patron: '    }\n\n  const resultado' y lo reemplazamos con '    }\n  }\n\n  const resultado'
$old = "    }`n`n  const resultado"
$new = "    }`n  }`n`n  const resultado"

if ($content.Contains($old)) {
    $content = $content.Replace($old, $new)
    [System.IO.File]::WriteAllText($file, $content, [System.Text.UTF8Encoding]::new($false))
    Write-Host "OK: } insertado"
} else {
    # Intentar con \r\n
    $old2 = "    }`r`n`r`n  const resultado"
    $new2 = "    }`r`n  }`r`n`r`n  const resultado"
    if ($content.Contains($old2)) {
        $content = $content.Replace($old2, $new2)
        [System.IO.File]::WriteAllText($file, $content, [System.Text.UTF8Encoding]::new($false))
        Write-Host "OK: } insertado (CRLF)"
    } else {
        Write-Host "PATRON NO ENCONTRADO"
        # Mostrar contexto
        $idx = $content.IndexOf("const resultado = parsed.map")
        Write-Host ("Indice: " + $idx)
        if ($idx -gt 0) {
            Write-Host ("Contexto antes: [" + $content.Substring([Math]::Max(0,$idx-100), 100) + "]")
        }
    }
}
