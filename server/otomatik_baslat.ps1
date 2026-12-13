# Kumbara esitleme sunucusunu Windows acilisinda (kimse oturum acmasa da) baslatir; kapanir ya da cokerse yeniden acar.
# otomatik_baslat.bat uzerinden "Yonetici olarak calistir" ile acilir. Kaldirmak icin: otomatik_baslat.bat kaldir
param([string]$Islem = '')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$name = 'Kumbara Esitleme'
$port = 8795

function Bekle { Read-Host 'Kapatmak icin Enter' | Out-Null }

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { Write-Host 'Bu dosyayi sag tik > Yonetici olarak calistir ile ac.' -ForegroundColor Red; Bekle; exit 1 }

if ($Islem -eq 'kaldir') {
    if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) {
        Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $name -Confirm:$false
        Write-Host "$name gorevi kaldirildi."
    } else {
        Write-Host "$name gorevi zaten yok."
    }
    Bekle; exit 0
}

$py = (Get-Command python.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $py -or $py -like '*WindowsApps*') {
    Write-Host 'python.exe bulunamadi (ya da Microsoft Store kisayolu). python.org kurulumunu "Add python.exe to PATH" ile kur.' -ForegroundColor Red
    Bekle; exit 1
}
Write-Host "Python: $py"

$arg = '-u "' + (Join-Path $here 'kumbara_sync.py') + '" --keep-alive --log'
$action = New-ScheduledTaskAction -Execute $py -Argument $arg -WorkingDirectory $here
$trigger = New-ScheduledTaskTrigger -AtStartup
$trigger.Delay = 'PT30S'
# Varsayilan "3 gunden uzun surerse durdur" sinirini kaldirir; gorev bir sekilde biterse 1 dk sonra yeniden baslar.
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
    -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "$name gorevi kuruldu: Windows acilinca 30 sn sonra baslar, kapanirsa yeniden acilir." -ForegroundColor Green
Write-Host 'Sunucu bu gorevle ekransiz calisir; ciktisi bu klasordeki kumbara_sync.log dosyasina yazilir.'
Write-Host "Sunucu yalnizca bu bilgisayardan (127.0.0.1:$port) dinler; telefonlar Tailscale Funnel uzerinden ulasir (tailscale_funnel.bat)."

Write-Host ''
Write-Host 'Su an acik bir sunucu penceresi (baslat.bat) varsa once onu kapat; ayni portu ikisi birden kullanamaz.'
if ((Read-Host 'Gorev simdi baslatilsin mi? (E/H)') -match '^[eEyY]') {
    Start-ScheduledTask -TaskName $name
    Start-Sleep -Seconds 4
    $kod = Join-Path $here 'data\erisim_kodu.txt'
    if (Test-Path $kod) { Write-Host ''; Write-Host ('Erisim kodu: ' + (Get-Content $kod -Encoding UTF8 | Select-Object -First 1)) -ForegroundColor Yellow }
    Write-Host 'Baslatildi.'
}
Bekle
