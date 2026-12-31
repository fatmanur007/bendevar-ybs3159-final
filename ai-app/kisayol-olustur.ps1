# Masaustune "BendeVar Asistan" kisayolu koyar (kendi simgesiyle). Kaldirmak icin kisayolu silmek yeterli.
# Calistirma: powershell -ExecutionPolicy Bypass -File ai-app\kisayol-olustur.ps1 [-Klasor YOL]
param([string]$Klasor = [Environment]::GetFolderPath('Desktop'))
$kok = $PSScriptRoot
$adaylar = @((Join-Path $kok '.venv\Scripts\pythonw.exe'), (Join-Path (Split-Path (Split-Path $kok)) 'BendeVar_ai\.venv\Scripts\pythonw.exe'))
$python = $adaylar | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $python) { Write-Error 'PySide6 kurulu Python ortami bulunamadi. ai-app\README.md icindeki kurulum adimlarina bakin.'; exit 1 }
$yol = Join-Path $Klasor 'BendeVar Asistan.lnk'
$k = (New-Object -ComObject WScript.Shell).CreateShortcut($yol)
$k.TargetPath = $python
$k.Arguments = '"' + (Join-Path $kok 'src\masaustu.py') + '"'
$k.WorkingDirectory = $kok
$k.IconLocation = (Join-Path $kok 'assets\bendevar.ico') + ',0'
$k.Description = 'BendeVar Asistan'
$k.Save()
Write-Output "Kisayol hazir: $yol"
