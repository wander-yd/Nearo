$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$node = Start-Process node "$PSScriptRoot/try-look.mjs" -PassThru -NoNewWindow
for ($i = 0; $i -lt 40; $i++) { try { Invoke-RestMethod http://localhost:3999/up | Out-Null; break } catch { Start-Sleep 1 } }
$home_ = "$env:LOCALAPPDATA\NearoDesk"; New-Item -ItemType Directory -Force $home_ | Out-Null
(New-Object -ComObject Shell.Application).MinimizeAll()
$b = New-Object System.Drawing.Bitmap 464, 425; $g = [System.Drawing.Graphics]::FromImage($b)
$tiny = New-Object System.Drawing.Bitmap 4, 2; $t = [System.Drawing.Graphics]::FromImage($tiny); $t.InterpolationMode = 'HighQualityBilinear'
$script:last = @(0) * 24
function Look { # say when the picture changes clearly
  $g.CopyFromScreen(548, 290, 0, 0, $b.Size); $t.DrawImage($b, 0, 0, 4, 2)
  $now = foreach ($y in 0..1) { foreach ($x in 0..3) { $c = $tiny.GetPixel($x, $y); $c.R; $c.G; $c.B } }
  $d = 0; for ($i = 0; $i -lt 24; $i++) { $d = [Math]::Max($d, [Math]::Abs($now[$i] - $script:last[$i])) }
  if ($d -ge 3) { $script:last = $now; [void](Invoke-RestMethod "http://localhost:3999/note?text=picture+changed+by+$d,+$($now[0..11] -join '.')") }
}
function Watch($seconds) { $end = (Get-Date).AddSeconds($seconds); while ((Get-Date) -lt $end) { Look; Start-Sleep -Milliseconds 100 } }
foreach ($saver in 0, 1) {
  "[nearo]`r`nserver=http://localhost:3997`r`nlook=floor`r`nsaver=$saver" | Out-File -Encoding unicode "$home_\settings.ini"
  [void](Invoke-RestMethod "http://localhost:3999/note?text=saver+$saver")
  $p = Start-Process "$PSScriptRoot/out/Nearo.exe" -PassThru; Start-Sleep 6
  if (!$saver) { [System.Windows.Forms.SendKeys]::SendWait("$((Invoke-RestMethod http://localhost:3999/code).code){ENTER}") }
  Watch 25
  for ($k = 0; $k -lt 3; $k++) { [void](Invoke-RestMethod 'http://localhost:3999/cut'); Watch 14 }
  Stop-Process $p; Start-Sleep 1
}
Stop-Process $node
