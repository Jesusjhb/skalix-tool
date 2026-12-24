# Deja la clave de Fish Audio en un archivo temporal para que Claude la suba a Vercel (y lo borre).
# La clave no se muestra en pantalla ni en el chat.
#   powershell -ExecutionPolicy Bypass -File "C:\Users\JEX\Claude\Jex Studio\04_Dev\skalix-web\configurar-fish.ps1"
$seg = Read-Host "Pega la clave de Fish Audio (no se ve al escribir)" -AsSecureString
$b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seg)
try { $clave = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
if ($clave.Length -lt 20) { Write-Host "Esa clave parece muy corta. No guarde nada." -ForegroundColor Red; Read-Host "Enter para cerrar"; exit 1 }
$arch = "C:\Users\JEX\AppData\Local\skalix-fish-clave.txt"
[IO.File]::WriteAllText($arch, $clave, (New-Object Text.UTF8Encoding($false)))
$clave = $null
if (Test-Path -LiteralPath $arch) { Write-Host "Listo. Avisale a Claude: la sube a Vercel y borra el archivo." -ForegroundColor Green }
else { Write-Host "No se pudo guardar. Mandale a Claude una captura." -ForegroundColor Red }
Write-Host ("(diagnostico: APPDATA=" + $env:APPDATA + " · vercel.cmd existe: " + (Test-Path "C:\Users\JEX\AppData\Roaming\npm\vercel.cmd") + ")") -ForegroundColor DarkGray
Read-Host "Enter para cerrar"
