$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$node = Start-Process node "$PSScriptRoot/try-look.mjs" -PassThru -NoNewWindow
for ($i = 0; $i -lt 40; $i++) { try { Invoke-RestMethod http://localhost:3999/up | Out-Null; break } catch { Start-Sleep 1 } }
$home_ = "$env:LOCALAPPDATA\NearoDesk"; New-Item -ItemType Directory -Force $home_ | Out-Null
(New-Object -ComObject Shell.Application).MinimizeAll()
"[nearo]`r`nserver=http://localhost:3997`r`nlook=floor`r`nsaver=0" | Out-File -Encoding unicode "$home_\settings.ini"
$p = Start-Process "$PSScriptRoot/out/Nearo.exe" -PassThru; Start-Sleep 6
[System.Windows.Forms.SendKeys]::SendWait("$((Invoke-RestMethod http://localhost:3999/code).code){ENTER}"); Start-Sleep 12
# 24 pictures, four a second, around a broken connection
$all = New-Object System.Drawing.Bitmap 1856, 1275; $g = [System.Drawing.Graphics]::FromImage($all); $one = New-Object System.Drawing.Bitmap 464, 425; $h = [System.Drawing.Graphics]::FromImage($one)
[void](Invoke-RestMethod 'http://localhost:3999/cut'); $from = Get-Date
for ($i = 0; $i -lt 24; $i++) {
  while (((Get-Date) - $from).TotalMilliseconds -lt $i * 250) { Start-Sleep -Milliseconds 10 }
  $h.CopyFromScreen(548, 290, 0, 0, $one.Size); $g.DrawImage($one, ($i % 8) * 232, [Math]::Floor($i / 8) * 425 / 2 * 2, 232, 212)
}
$all.Save("$PSScriptRoot/out/strip.png")
$text = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$PSScriptRoot/out/strip.png"))
for ($i = 0; $i -lt $text.Length; $i += 20000) { Write-Host "STRIP $($text.Substring($i, [Math]::Min(20000, $text.Length - $i)))" }
Stop-Process $p; Stop-Process $node
