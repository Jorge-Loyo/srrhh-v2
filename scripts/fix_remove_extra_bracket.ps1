$file = 'C:\Desarrollo\SRH\SRRHH-Legacy\apps\api\src\modules\padron\padron.service.ts'
$content = [System.IO.File]::ReadAllText($file, [System.Text.UTF8Encoding]::new($false))

# El archivo termina con "}\r\n}\r\n\r\n" - el ultimo } es el extra que agregamos
# Debe terminar con "}\r\n\r\n" (solo el cierre de rechazarSnapshotService)
$old = "}`r`n}`r`n"
$new = "}`r`n"

# Reemplazar solo la ULTIMA ocurrencia
$lastIdx = $content.LastIndexOf($old)
if ($lastIdx -ge 0 -and $lastIdx -gt ($content.Length - 20)) {
    $content = $content.Substring(0, $lastIdx) + $new
    [System.IO.File]::WriteAllText($file, $content, [System.Text.UTF8Encoding]::new($false))
    Write-Host "OK: } extra eliminado"
} else {
    Write-Host "Patron no encontrado en el final"
    Write-Host ("Ultimos 50 chars: [" + $content.Substring($content.Length - 50) + "]")
}

# Verificar balance final
$opens = ([regex]::Matches($content, '\{')).Count
$closes = ([regex]::Matches($content, '\}')).Count
Write-Host ("Balance: opens=" + $opens + " closes=" + $closes + " diff=" + ($opens - $closes))
