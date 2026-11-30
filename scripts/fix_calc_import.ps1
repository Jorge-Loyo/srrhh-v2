$file = 'C:\Desarrollo\SRH\SRRHH-Legacy\apps\api\src\modules\padron\padron.service.ts'
$content = [System.IO.File]::ReadAllText($file, [System.Text.UTF8Encoding]::new($false))

$content = $content.Replace('calcConcursoCph,', 'calcDimConcursoCph,')
$content = $content.Replace('calcConcursoCph(', 'calcDimConcursoCph(')
$content = $content.Replace('type ConcursoCphCalcInput,', 'type DimConcursoCphCalcInput,')
$content = $content.Replace('): ConcursoCphCalcInput {', '): DimConcursoCphCalcInput {')

[System.IO.File]::WriteAllText($file, $content, [System.Text.UTF8Encoding]::new($false))
Write-Host "OK"
