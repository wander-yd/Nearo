$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$node = Start-Process node "$PSScriptRoot/try-look.mjs" -PassThru -NoNewWindow
for ($i = 0; $i -lt 40; $i++) { try { Invoke-RestMethod http://localhost:3999/up | Out-Null; break } catch { Start-Sleep 1 } }
$home_ = "$env:LOCALAPPDATA\NearoDesk"; New-Item -ItemType Directory -Force $home_ | Out-Null
(New-Object -ComObject Shell.Application).MinimizeAll()
"[nearo]`r`nserver=http://localhost:3997`r`nlook=floor`r`nsaver=1" | Out-File -Encoding unicode "$home_\settings.ini"
$p = Start-Process "$PSScriptRoot/out/Nearo.exe" -PassThru; Start-Sleep 6
[System.Windows.Forms.SendKeys]::SendWait("$((Invoke-RestMethod http://localhost:3999/code).code){ENTER}")
$b = New-Object System.Drawing.Bitmap 464, 425; $g = [System.Drawing.Graphics]::FromImage($b); $last = ''; $n = 0
function Look { # which picture is on screen
  $g.CopyFromScreen(548, 290, 0, 0, $b.Size); $m = New-Object System.IO.MemoryStream; $b.Save($m, [System.Drawing.Imaging.ImageFormat]::Bmp)
  $now = [Convert]::ToHexString([System.Security.Cryptography.SHA1]::HashData($m.ToArray())).Substring(0, 6)
  if ($now -ne $script:last) { $script:last = $now; $script:n++; [void](Invoke-RestMethod "http://localhost:3999/note?text=screen+shows+$now") }
}
function Watch($seconds) { $end = (Get-Date).AddSeconds($seconds); while ((Get-Date) -lt $end) { Look; Start-Sleep -Milliseconds 150 } }
Watch 45
for ($k = 0; $k -lt 4; $k++) { [void](Invoke-RestMethod 'http://localhost:3999/cut'); Watch 20 }
[void](Invoke-RestMethod 'http://localhost:3999/leave'); Watch 5; [void](Invoke-RestMethod 'http://localhost:3999/cut'); Watch 15
Get-ChildItem $home_\pictures | ForEach-Object { Write-Host "LOOK picture $($_.Name)" }
Stop-Process $p; Stop-Process $node
