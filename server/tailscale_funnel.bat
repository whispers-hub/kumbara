@echo off
chcp 65001 >nul
rem Esitleme sunucusunu Tailscale Funnel ile https adresinden disariya acar. Bir kez calistirmak yeter; Tailscale acildikca devam eder.
rem Once https://tailscale.com/download adresinden Tailscale'i kurup oturum ac.
set "TS=tailscale"
where tailscale >nul 2>nul || set "TS=%ProgramFiles%\Tailscale\tailscale.exe"
"%TS%" version >nul 2>nul || (echo Tailscale bulunamadi. Once https://tailscale.com/download adresinden kur ve oturum ac. & pause & exit /b 1)
"%TS%" funnel --bg 8795
echo.
echo Asagidaki https adresini telefonda Kumbara ^> Diger ^> Ortak kullanim bolumune "Sunucu adresi" olarak yaz:
"%TS%" funnel status
echo.
echo Ilk seferde Funnel izni istenirse yukarida cikan baglantiyi tarayicida acip onayla, sonra bu dosyayi yeniden calistir.
echo Kapatmak icin: tailscale funnel --https=443 off
pause
