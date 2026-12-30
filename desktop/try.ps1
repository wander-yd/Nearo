# Runs the program on a real Windows desktop: pictures, whether clicks go through, and memory.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Win {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L, T, R, B; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint a, uint b, IntPtr c, uint d);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(System.Drawing.Point p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, int d, IntPtr e);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, IntPtr e);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint w);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool p);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
'@ -ReferencedAssemblies System.Drawing, System.Drawing.Primitives
[void][Win]::SystemParametersInfo(0x1043, 0, [IntPtr]1, 0) # animations on, as on an ordinary computer; servers have them off
$exe = Resolve-Path "$PSScriptRoot/out/Nearo.exe"
$node = Start-Process node "$PSScriptRoot/try-server.mjs" -PassThru -NoNewWindow
for ($i = 0; $i -lt 40; $i++) { try { Invoke-RestMethod http://localhost:3999/up | Out-Null; break } catch { Start-Sleep 1 } }
function Friend($what) { Invoke-RestMethod "http://localhost:3999/$what" }
$home_ = "$env:LOCALAPPDATA\NearoDesk"; New-Item -ItemType Directory -Force $home_ | Out-Null
(New-Object -ComObject Shell.Application).MinimizeAll()

function Picture($name) {
  $s = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object System.Drawing.Bitmap $s.Width, $s.Height
  $g = [System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen(0, 0, 0, 0, $b.Size)
  $m = New-Object System.IO.MemoryStream; $b.Save($m, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  $t = [Convert]::ToBase64String($m.ToArray())
  Write-Host "PICTURE $name start"; for ($i = 0; $i -lt $t.Length; $i += 4000) { Write-Host $t.Substring($i, [Math]::Min(4000, $t.Length - $i)) }; Write-Host "PICTURE $name end"
}
function Use {
  $all = Get-CimInstance Win32_Process; $ids = @($script:p.Id)
  for ($n = 0; $n -lt 4; $n++) { $ids += $all | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object ProcessId }
  $list = Get-Process -Id ($ids | Select-Object -Unique) -ErrorAction SilentlyContinue
  @{ mb = [Math]::Round(($list | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB); own = [Math]::Round($script:p.PrivateMemorySize64 / 1MB); cpu = ($list | Measure-Object CPU -Sum).Sum }
}
function Try-It($name, $settings, $seconds) {
  if ($settings -notmatch 'language=') { $settings = "language=hant`r`n$settings" }
  "[nearo]`r`nserver=http://localhost:3998`r`nstay=1`r`n$settings" | Out-File -Encoding unicode "$home_\settings.ini"
  $script:p = Start-Process $exe -PassThru; Start-Sleep $seconds
  $a = Use; Start-Sleep 5; $script:p.Refresh(); $b = Use
  Write-Host "RESULT $name memory $($b.mb) MB (program itself $($b.own)) cpu $([Math]::Round(($b.cpu - $a.cpu) / 5 * 100)) percent of one core"
  $h = [Win]::FindWindow('NearoDesk', 'Nearo'); $r = New-Object Win+Rect; [void][Win]::GetWindowRect($h, [ref]$r)
  Write-Host "RESULT $name window $($r.L),$($r.T) to $($r.R),$($r.B)"
  Picture $name
  $script:r = $r; $script:h = $h
}
function Under($x, $y) { [void][Win]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 400; [Win]::WindowFromPoint((New-Object System.Drawing.Point $x, $y)) -eq $script:h }
function Click { [Win]::mouse_event(2, 0, 0, 0, 0); Start-Sleep -Milliseconds 80; [Win]::mouse_event(4, 0, 0, 0, 0); Start-Sleep -Milliseconds 700 }
function Room { $script:h = [Win]::FindWindow('NearoDesk', 'Nearo'); $r = New-Object Win+Rect; [void][Win]::GetWindowRect($script:h, [ref]$r); $script:r = $r; $script:midX = [int](($r.L + $r.R) / 2); $script:low = $r.T + [int](($r.B - $r.T) * .75) }
# Opens the strip and goes to a place on it: x from its middle, or from its right end when 'end' is given, y up from its lower edge.
function Card { $c = New-Object Win+Rect; [void][Win]::GetWindowRect([Win]::FindWindow('NearoCard', ''), [ref]$c); $c }
function Hover { Room; [void](Under $midX $low); Start-Sleep -Milliseconds 700; $c = Card; [void][Win]::SetCursorPos($midX, $c.B - 28) }
function On-Card($x, $y, $from) { $c = Card; $to = if ($from -eq 'end') { $c.R - $x } elseif ($from -eq 'start') { $c.L + $x } else { [int](($c.L + $c.R) / 2) + $x }; [void][Win]::SetCursorPos($to, $c.B - $y); Start-Sleep -Milliseconds 250 }
function Bubble { $u = [Win]::FindWindow('NearoCard', 'bubble'); $c = New-Object Win+Rect; [void][Win]::GetWindowRect($u, [ref]$c); $script:u = $c; [Win]::IsWindowVisible($u) }
function Icons { (0, 1 | ForEach-Object { $w = [Win]::FindWindow('NearoNews', "icon $_"); if ($w -ne [IntPtr]::Zero -and [Win]::IsWindowVisible($w)) { $c = New-Object Win+Rect; [void][Win]::GetWindowRect($w, [ref]$c); "$($c.L),$($c.T) $($c.R - $c.L) wide" } else { 'none' } }) -join ' and ' }
function On-Bubble($x, $y) { [void][Win]::SetCursorPos($u.L + $x, $u.T + $y); Start-Sleep -Milliseconds 250 }
# The panel of the right click, and a place on it.
function RightClick { [Win]::mouse_event(8, 0, 0, 0, 0); [Win]::mouse_event(16, 0, 0, 0, 0); Start-Sleep 1 }
function Panel { $script:ph = [Win]::FindWindow('NearoPanel', 'Nearo'); $q = New-Object Win+Rect; [void][Win]::GetWindowRect($ph, [ref]$q); $script:q = $q; [Win]::IsWindowVisible($ph) }
function On-Panel($x, $y) { [void][Win]::SetCursorPos($q.L + $x, $q.T + $y); Start-Sleep -Milliseconds 200 }
function Esc($times = 1) { for ($i = 0; $i -lt $times; $i++) { [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep -Milliseconds 500 } }
# The first page of the panel, from the strip, and where its tiles are: the nth in the first row.
function To-Do { Hover; On-Card 30 28 start; Click; Start-Sleep -Milliseconds 500; [void](Panel) }
function On-Tile($n) { On-Panel (49 + 84 * $n) 162 }
function Roll($steps) { [Win]::mouse_event(0x800, 0, 0, 120 * $steps, 0); Start-Sleep -Milliseconds 500 }
function Settings { (Get-Content $home_\settings.ini | Where-Object { $_ -match '^(front|breaks|small|every|tilt|look|size|opacity|saver|locked|through|hideFull|placed|tuck|tuckSide)=' }) -join ' ' }

# Takes the room by its middle to the edge of the screen (1 right, -1 left), and pushes the mouse that much further.
function Push($side, $further) {
  Room; [void](Under $midX $low); $to = if ($side -gt 0) { [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Right - 1 } else { 0 }
  [Win]::mouse_event(2, 0, 0, 0, 0); for ($i = 1; $i -le 10; $i++) { [void][Win]::SetCursorPos([int]($midX + ($to - $midX) * $i / 10), $low); Start-Sleep -Milliseconds 30 }
  for ($i = 0; $i -lt $further; $i += 20) { [Win]::mouse_event(1, 20 * $side, 0, 0, 0); Start-Sleep -Milliseconds 20 }
  [Win]::mouse_event(4, 0, 0, 0, 0); Start-Sleep 1; Room
}
function Edge { $t = [Win]::FindWindow('NearoTab', 'Nearo'); $c = New-Object Win+Rect; if ($t -ne [IntPtr]::Zero) { [void][Win]::GetWindowRect($t, [ref]$c) }; $script:e = $c; "$($r.L) to $($r.R), room seen $([Win]::IsWindowVisible($h)), tab $($t -ne [IntPtr]::Zero -and [Win]::IsWindowVisible($t)) at $($c.L),$($c.T) to $($c.R),$($c.B), icons $(Icons), $(Settings)" }

# ---- signing in with the 8 digits
Try-It 'ensignin' "language=en`r`nlook=floor" 10
[System.Windows.Forms.SendKeys]::SendWait('12345678{ENTER}'); Start-Sleep 4; Picture 'enwrongcode'; Stop-Process $p; Start-Sleep 1
Try-It 'signin' "look=floor" 14
[System.Windows.Forms.SendKeys]::SendWait('12345678{ENTER}'); Start-Sleep 4; Picture 'wrongcode'
[System.Windows.Forms.SendKeys]::SendWait("$((Friend 'code').code){ENTER}"); Start-Sleep 8
Write-Host "RESULT signed in: $(Friend 'seen' | ConvertTo-Json -Compress)"
Write-Host "RESULT token readable in the file: $([bool](Select-String -Path $home_\account -Pattern (Friend 'token').token -SimpleMatch -Quiet))"
[void](Friend 'say?status=eat'); Start-Sleep 1
Hover; Start-Sleep 1; Picture 'card'

# ---- choosing on the strip: the status, how long, the focus, and the friend
[void][Win]::SetCursorPos(5, 5); for ($i = 0; $i -lt 60 -and -not (Test-Path $home_\acts); $i++) { Start-Sleep 1 }; Write-Host "RESULT the small pictures were there after $i s: $((Get-Item $home_\acts -ErrorAction SilentlyContinue).Length) bytes"
Hover; On-Card 30 28 start; $since = [Diagnostics.Stopwatch]::StartNew(); [Win]::mouse_event(2, 0, 0, 0, 0); [Win]::mouse_event(4, 0, 0, 0, 0)
while (-not ($open = Panel) -and $since.ElapsedMilliseconds -lt 10000) { Start-Sleep -Milliseconds 20 }
Write-Host "RESULT the panel with what you do took $($since.ElapsedMilliseconds) ms, $($q.R - $q.L) by $($q.B - $q.T)"; Start-Sleep 1; [void](Panel); Picture 'statuses'
On-Tile 2; Click; Write-Host "RESULT laptop chosen: $(Friend 'seen' | ConvertTo-Json -Compress), panel open $(Panel)"; Picture 'chosen'
Roll -1; Picture 'rolled'; On-Panel 110 84; Click; Picture 'work'; On-Panel 176 84; Click; Roll -5; Picture 'daily'; On-Panel 308 84; Click; Picture 'own'; $t = $q.T; [void](Panel); Write-Host "RESULT as high under every tab: $($t -eq $q.T)"
On-Panel 84 280; Click; Picture 'lengths'; On-Panel 84 280; Click; On-Panel 318 280; Click; [void](Panel); Picture 'tosettings'; Esc; $still = Panel; Esc; Write-Host "RESULT Esc from the settings goes back, then closes: $still, $(Panel)"; Hover
On-Card 103 28 end; Click; Picture 'times'; On-Card 0 121; Click; On-Card -67 81; Click; Start-Sleep 1; Picture 'fortyfive'
Write-Host "RESULT 50 less 5 minutes: $((Get-Content $home_\settings.ini | Where-Object { $_ -match '^focus=' }))"
On-Card 63 28 end; Click; Start-Sleep 1; $seen = Friend 'seen'
Write-Host "RESULT focus started: $([Math]::Round(($seen.end - [DateTimeOffset]::Now.ToUnixTimeMilliseconds()) / 60000, 1)) minutes, break $($seen.rest / 60000), $($seen | ConvertTo-Json -Compress)"
Hover; Write-Host "RESULT bubble over the friend: $(Bubble) at $($u.L),$($u.T)"; On-Bubble 16 12; Click; [void](Bubble); Picture 'friend'
On-Bubble 63 24; Click; [void](Friend 'say?react=wave'); Start-Sleep 1
Write-Host "RESULT heart or wave sent: $(Friend 'heard' | ConvertTo-Json -Compress)"
Picture 'focus'
Hover; On-Card 63 28 end; Click; Start-Sleep 1; Write-Host "RESULT stopped: $(Friend 'seen' | ConvertTo-Json -Compress)"; Picture 'undo'; On-Card 63 28 end; Click; Start-Sleep 1; $seen = Friend 'seen'
Write-Host "RESULT and undone: $([Math]::Round(($seen.end - [DateTimeOffset]::Now.ToUnixTimeMilliseconds()) / 60000, 1)) minutes left"; To-Do; On-Tile 1; Click; Write-Host "RESULT coding in the focus: $((Friend 'seen').act)"; Picture 'focuspanel'; On-Panel 34 280; Click; Start-Sleep 1; Write-Host "RESULT stopped from the panel: $((Friend 'seen').end)"; Picture 'undopanel'; Esc
[void][Win]::SetCursorPos(5, 5); Start-Sleep 2; Picture 'held' # what waited during the focus
Hover; On-Card 103 28 end; Click; On-Card 60 121; Click; On-Card 63 28 end; Click; Start-Sleep 3; Picture 'countup'
Write-Host "RESULT counting up: $(Friend 'seen' | ConvertTo-Json -Compress)"; On-Card 63 28 end; Click

# ---- clicks, dragging, turning, the menu
Room
Write-Host "RESULT catches the mouse on the room: $(Under $midX $low), in the empty corner: $(Under ($r.L + 6) ($r.T + 6))"
[void](Under $midX $low)
[Win]::mouse_event(2, 0, 0, 0, 0); Start-Sleep -Milliseconds 200; [void][Win]::SetCursorPos($midX - 200, $low + 60); Start-Sleep -Milliseconds 200; [Win]::mouse_event(4, 0, 0, 0, 0); Start-Sleep 1
$n = $r; Room
Write-Host "RESULT dragged by $($r.L - $n.L),$($r.T - $n.T) (asked for -200,60)"
# ---- the taskbar is used, and the room stays before it
$s = [System.Windows.Forms.Screen]::PrimaryScreen
[void][Win]::SetCursorPos(120, $s.Bounds.Bottom - 12); Click; [Win]::mouse_event(8, 0, 0, 0, 0); [Win]::mouse_event(16, 0, 0, 0, 0); Start-Sleep 1; [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1
Write-Host "RESULT before the taskbar at its top edge: $(Under $midX ($s.WorkingArea.Bottom + 6)) (room ends at $($r.B), taskbar starts at $($s.WorkingArea.Bottom))"
Picture 'taskbar'
# ---- the panel: pictures, sliders, switches, and what is behind the dots
[void](Under $midX $low); $since = [Diagnostics.Stopwatch]::StartNew()
[Win]::mouse_event(8, 0, 0, 0, 0); [Win]::mouse_event(16, 0, 0, 0, 0)
while (-not ($open = Panel) -and $since.ElapsedMilliseconds -lt 10000) { Start-Sleep -Milliseconds 20 }
Write-Host "RESULT the first panel took $($since.ElapsedMilliseconds) ms"; Start-Sleep 1; $open = Panel; $was = $q
Write-Host "RESULT panel open $open at $($q.L),$($q.T) to $($q.R),$($q.B), room from $($r.L) to $($r.R)"; Picture 'menu'
On-Panel 105 195; [Win]::mouse_event(2, 0, 0, 0, 0); foreach ($x in 80, 70, 64) { On-Panel $x 195 }; [Win]::mouse_event(4, 0, 0, 0, 0); Start-Sleep 1
$n = $r; Room; $open = Panel
Write-Host "RESULT size dragged to its lowest: room $($n.R - $n.L) wide, now $($r.R - $r.L), panel open $open, moved $($q.L -ne $was.L -or $q.T -ne $was.T), $(Settings)"
On-Panel 167 241; Click; On-Panel 176 103; Click; Start-Sleep 6; On-Panel 100 287; Click; Start-Sleep 2; Picture 'low'; On-Panel 290 287; Click; Start-Sleep 2; $open = Panel
Write-Host "RESULT opacity and the whole cabin: panel open $open, $(Settings)"; Picture 'panelcabin'
On-Panel 135 348; Click; On-Panel 217 348; Click; $open = Panel; Picture 'panelon'
Write-Host "RESULT locked and through: panel open $open, $(Settings)"
[void](Panel); $t = $q.T; On-Panel 318 34; $since = [Diagnostics.Stopwatch]::StartNew(); [Win]::mouse_event(2, 0, 0, 0, 0); [Win]::mouse_event(4, 0, 0, 0, 0)
do { Start-Sleep -Milliseconds 20; [void](Panel) } while ($q.T -eq $t -and $since.ElapsedMilliseconds -lt 10000)
Write-Host "RESULT the page behind the dots took $($since.ElapsedMilliseconds) ms"
Start-Sleep 1; Picture 'panelmore'; On-Panel 100 133; Click; Write-Host "RESULT full screen switch: $(Settings)"; $run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; On-Panel 100 179; Click; $on = (Get-ItemProperty $run).Nearo; Picture 'panelstart'; On-Panel 100 179; Click; Write-Host "RESULT opens with Windows: $on, and off again: $(-not (Get-ItemProperty $run).Nearo)"
[System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1; $still = Panel; [System.Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1; $open = Panel
Write-Host "RESULT Esc goes back, then closes: $still, $open"; Picture 'through'
Room; $plain_ = Under $midX $low; [Win]::keybd_event(17, 0, 0, 0); Start-Sleep -Milliseconds 300; $ctrl = Under $midX $low; RightClick; [Win]::keybd_event(17, 0, 2, 0); $open = Panel
Write-Host "RESULT clicks pass: room catches $plain_, with Ctrl $ctrl, panel opens $open"
[void](Panel); On-Panel 217 348; Click; [void][Win]::SetCursorPos(60, 600); Click; $open = Panel; Room
Write-Host "RESULT passing off again: room catches $(Under $midX $low), panel after a click elsewhere $open, $(Settings)"
[void](Under $midX $low); RightClick; [void](Panel); [System.Windows.Forms.SendKeys]::SendWait('{TAB}{TAB}{TAB}{TAB}{TAB}{TAB}{TAB}{RIGHT}{RIGHT}'); Start-Sleep 1; Write-Host "RESULT keys: $(Settings)"
[void](Panel); On-Panel 53 348; Click; Start-Sleep 14; $open = Panel; $p.Refresh(); Write-Host "RESULT to power saving from the panel: panel open $open, $((Use).mb) MB, $(Settings)"; Picture 'panelsaver'; On-Panel 100 287; Click; Start-Sleep 14; Picture 'saverlow'
$shut = $p; [void](Panel); On-Panel 318 34; Click; [void](Panel); On-Panel 100 463; Click; Start-Sleep 2; Write-Host "RESULT closed from the panel: $($shut.HasExited)"
if (-not $shut.HasExited) { Stop-Process $shut }; Start-Sleep 2

# ---- power saving: still signed in, draws what is true now, and again after a change
Remove-Item $home_\acts -ErrorAction SilentlyContinue; Try-It 'saver' "look=floor`r`nsaver=1" 20
[void][Win]::SetCursorPos(5, 5); for ($i = 0; $i -lt 60 -and -not (Test-Path $home_\acts); $i++) { Start-Sleep 1 }; Start-Sleep 3; $p.Refresh(); Write-Host "RESULT the small pictures in power saving: after $i s, then $((Use).mb) MB"
Write-Host "RESULT saver: $(Friend 'seen' | ConvertTo-Json -Compress) pictures $((Get-ChildItem $home_\pictures | ForEach-Object { "$($_.Name) $($_.Length)" }) -join ', ')"
[void](Friend 'say?status=rest&shirt=2'); Start-Sleep 15; $p.Refresh()
Write-Host "RESULT saver after a change: $((Get-ChildItem $home_\pictures).Count) pictures, $((Use).mb) MB"
[void](Friend 'say?react=heart'); Start-Sleep 1; Picture 'changed'; Start-Sleep 1; Picture 'later'
Hover; Start-Sleep 1; Write-Host "RESULT saver bubble: $(Bubble) at $($u.L),$($u.T)"; On-Bubble 16 12; Click; Picture 'savercard'; Write-Host "RESULT saver with the card: $((Use).mb) MB"
[void][Win]::SetCursorPos(5, 5); Start-Sleep 2; $p.Refresh(); Write-Host "RESULT saver after the card: $((Use).mb) MB"
[void](Friend 'leave'); Start-Sleep 14; Hover; Start-Sleep 1; [void](Bubble); On-Bubble 16 12; Click; Picture 'left'
[void](Friend 'restart'); Start-Sleep 14; [void](Friend 'say?status=here'); Start-Sleep 1
Write-Host "RESULT after the server restarted: $(Friend 'seen' | ConvertTo-Json -Compress)"
$old = $p; $script:p = Start-Process $exe -PassThru; Start-Sleep 4; Write-Host "RESULT a second start takes over: old one closed $($old.HasExited), new one open $(-not $p.HasExited)"
Stop-Process $p; Start-Sleep 1

# ---- the music app in use: the song in the panel, its buttons, and quiet breaks
$player = Start-Process "$PSScriptRoot\out\player.exe" -WorkingDirectory "$PSScriptRoot\out" -PassThru
function Song { Get-Content "$PSScriptRoot\out\player.txt" }
Try-It 'music' "look=floor`r`nsaver=1`r`nbreaks=1" 14
$quiet = Use; Room; [void](Under $midX $low); RightClick; Start-Sleep 2; $open = Panel; Picture 'song'
Write-Host "RESULT panel with a song: open $open, $($q.R - $q.L) by $($q.B - $q.T), memory $($quiet.mb) then $((Use).mb) MB"
$heard = @(Song); foreach ($x in 316, 316, 228, 272) { On-Panel $x 523; Click; Start-Sleep 1; $heard += Song }; Picture 'songpaused'; On-Panel 272 523; Click; Start-Sleep 1; Write-Host "RESULT next, next, back, pause, play: $($heard -join ', '), $(Song)"
On-Panel 318 34; Click; Start-Sleep 1; [void](Panel); On-Panel 100 271; Click; Start-Sleep 1; [void](Panel); On-Panel 304 317; Click; Picture 'songmore'; Write-Host "RESULT short pauses: $(Settings)"
[System.Windows.Forms.SendKeys]::SendWait('{ESC}{ESC}'); [void](Friend 'turn?ago=893'); Start-Sleep 4; $heard = @(Song); Start-Sleep 8; $heard += Song; [void](Friend 'turn?ago=950'); Start-Sleep 14; Write-Host "RESULT a short pause after 15 minutes: $($heard -join ', '), $(Song)"
[void](Friend 'turn?in=8&rest=14'); Start-Sleep 5; [void](Under $midX $low); RightClick; Start-Sleep 1; Picture 'songfocus'; $heard = @(Song); Start-Sleep 6; Picture 'songbreak'; $heard += Song; Start-Sleep 14; Picture 'songafter'; Write-Host "RESULT focus, break, after: $($heard -join ', '), $(Song)"
Stop-Process $player; Start-Sleep 3; [void](Panel); Write-Host "RESULT panel when the app closed: $($q.B - $q.T) high"
Stop-Process $p; Start-Sleep 1
# ---- behind other windows, on the desktop
Start-Process notepad; Start-Sleep 3
[void](Friend 'say?status=guitar'); [void](Friend 'air?weather=snow&time=night'); Try-It 'behind' "look=floor`r`nsaver=1`r`nfront=0" 12
Room; $pad = (Get-Process notepad* | Where-Object MainWindowHandle | Select-Object -First 1).MainWindowHandle
[void][Win]::MoveWindow($pad, $r.L - 40, $r.T - 40, 560, 560, $true); [void][Win]::SetForegroundWindow($pad); Start-Sleep 1
Write-Host "RESULT behind the other window: $(-not (Under $midX $low))"; Picture 'behindpad'; $seen = [Win]::FindWindow('NearoNews', 'weather'); $over = [Win]::GetWindow($pad, 3); while ($over -ne [IntPtr]::Zero -and $over -ne $seen) { $over = [Win]::GetWindow($over, 3) }; Write-Host "RESULT the snow is behind it too: $($seen -ne [IntPtr]::Zero -and $over -ne $seen)"
$seen = [Win]::FindWindow('NearoNews', 'icon 1'); $over = [Win]::GetWindow($pad, 3); while ($over -ne [IntPtr]::Zero -and $over -ne $seen) { $over = [Win]::GetWindow($over, 3) }; Write-Host "RESULT and the icons ($(Icons)): $($seen -ne [IntPtr]::Zero -and $over -ne $seen)"
$shell = New-Object -ComObject Shell.Application; $shell.ToggleDesktop(); Start-Sleep 2; Write-Host "RESULT the desktop was called, it is there: $(Under $midX $low)"; Picture 'behinddesktop'
$shell.ToggleDesktop(); Start-Sleep 2; Write-Host "RESULT the windows are back, it is behind: $(-not (Under $midX $low))"
Start-Process $exe 'nearo:show'; Start-Sleep 2; $lifted = Under $midX $low; Start-Sleep 9; Write-Host "RESULT called from the page: in front $lifted, then behind $(-not (Under $midX $low))"
Get-Process notepad* | Stop-Process; Start-Sleep 1; [void](Under $midX $low); RightClick; Start-Sleep 1; [void](Panel); On-Panel 318 34; Click; [void](Panel); Picture 'front'; On-Panel 100 87; Click; Write-Host "RESULT in front again: $(Settings)"
[System.Windows.Forms.SendKeys]::SendWait('{ESC}{ESC}'); [void][Win]::SetCursorPos(5, 5); [void](Friend 'say?status=gym'); Hover; Start-Sleep 9; Picture 'gymcard'
[void](Friend 'say?status=custom&words=vibe%20coding'); Start-Sleep 9; Picture 'owncard'
[void](Friend 'air?weather=clear'); [void](Friend 'say?act=code'); Start-Sleep 9; Picture 'actcard'; [void](Friend 'say?status=here')
Stop-Process $p; Start-Sleep 1

# ---- Nearo's own sounds: there are no speakers here, so what would be heard goes into a file
Add-Type @'
public static class Heard {
  // The loudest of so many seconds, in parts of a tenth, and the quietest; from the end of the file.
  public static string Last(string path, double seconds) {
    byte[] all; using (var f = new System.IO.FileStream(path, System.IO.FileMode.Open, System.IO.FileAccess.Read, System.IO.FileShare.ReadWrite)) {
      long n = System.Math.Min(f.Length, (long)(seconds * 10) * 17640); f.Seek(-n, System.IO.SeekOrigin.End); all = new byte[n]; f.Read(all, 0, (int)n); }
    double least = 1, most = 0;
    for (int at = 0; at + 17640 <= all.Length; at += 17640) { double sum = 0; for (int i = 0; i < 17640; i += 2) { double v = System.BitConverter.ToInt16(all, at + i) / 32768.0; sum += v * v; } sum = System.Math.Sqrt(sum / 8820); least = System.Math.Min(least, sum); most = System.Math.Max(most, sum); }
    return least.ToString("0.0000") + " to " + most.ToString("0.0000");
  }
}
'@
$heard_ = "$PSScriptRoot\out\heard.pcm"
function Size { if (Test-Path $heard_) { (Get-Item $heard_).Length } else { 0 } }
Try-It 'sounds' "look=floor`r`nsaver=1`r`nbreaks=1`r`nheard=$heard_" 12
$quiet = Use; Room; [void](Under $midX $low); RightClick; Start-Sleep 1; $open = Panel
On-Panel 316 427; Click; Start-Sleep 4; Write-Host "RESULT music: $([Heard]::Last($heard_, 2)), memory $($quiet.mb) then $((Use).mb) MB"; Picture 'soundmusic'
On-Panel 316 473; Click; Start-Sleep 4; Write-Host "RESULT and the fire: $([Heard]::Last($heard_, 2))"
On-Panel 316 473; Click; Start-Sleep 32; Write-Host "RESULT music once around: $([Heard]::Last($heard_, 31))"
$a = Use; Start-Sleep 5; $b = Use; Write-Host "RESULT music cpu $([Math]::Round(($b.cpu - $a.cpu) / 5 * 100)) percent of one core, $($b.mb) MB"
On-Panel 81 427; Click; Start-Sleep 2; Write-Host "RESULT turned down: $([Heard]::Last($heard_, 1)), $((Get-Content $home_\settings.ini | Where-Object { $_ -match '^(music|around)=' }) -join ' ')"; On-Panel 248 427; Click
On-Panel 316 427; Click; Start-Sleep 2; $n = Size; Start-Sleep 2; Write-Host "RESULT paused: nothing more in the file $($n -eq (Size))"
Write-Host "RESULT handed over: $(Friend 'hand?song=radio:https://ice1.somafm.com/groovesalad-128-mp3' | ConvertTo-Json -Compress), $(Get-Content $home_\sounds.json)"
On-Panel 316 427; Click; Start-Sleep 9; [void](Panel); Picture 'soundradio'; Write-Host "RESULT a radio station: $([Heard]::Last($heard_, 2)), panel $($q.B - $q.T) high"
[void](Friend 'hand?song=lofi-b&playing=1'); Start-Sleep 2; $n = Size; Start-Sleep 2; Write-Host "RESULT the page plays, so the desktop stops: $($n -eq (Size))"
[void](Panel); On-Panel 316 473; Click; Start-Sleep 10; Write-Host "RESULT rain and the cat: $([Heard]::Last($heard_, 8))"; On-Panel 316 473; Click
On-Panel 316 427; Click; Start-Sleep 2; [void](Friend 'turn?in=4&rest=10'); Start-Sleep 3; $was = [Heard]::Last($heard_, 1); Start-Sleep 6; $n = Size; Start-Sleep 1; $still = $n -eq (Size); Start-Sleep 10; Write-Host "RESULT before a break $was, in it nothing $still, after it $([Heard]::Last($heard_, 1))"
Stop-Process $p; Start-Sleep 1
[void](Friend 'air?weather=rain'); Try-It 'rainycabin' "look=cabin" 14
Stop-Process $p; Start-Sleep 1
Try-It 'rainyfloor' "look=floor" 14
Room; Write-Host "RESULT the rain lets the mouse through: $(Under $midX $low)"
function Sky { $w = [Win]::FindWindow('NearoNews', 'weather'); $w -ne [IntPtr]::Zero -and [Win]::IsWindowVisible($w) }
$was = Sky; RightClick; Start-Sleep 1; [void](Panel); On-Panel 299 348; Click; Start-Sleep 1; $off = Sky; Picture 'skyoff'; Write-Host "RESULT the weather switched off: before $was, off $off, $(Settings)"
On-Panel 176 103; Click; Start-Sleep 5; [void](Panel); Picture 'skyoffcabin'; On-Panel 299 348; Click; Start-Sleep 5; Picture 'skyoncabin'; On-Panel 60 103; Click; Start-Sleep 5; Write-Host "RESULT and on again: $(Sky)"; [void][Win]::SetCursorPos(60, 600); Click; Start-Sleep 1
[void](Friend 'mine?status=game'); [void](Friend 'say?status=guitar'); [void][Win]::SetCursorPos(5, 5); Start-Sleep 6; Write-Host "RESULT icons over the floor: $(Icons)"; Picture 'iconsfloor'
[void](Friend 'say?status=walk'); Start-Sleep 7; Picture 'iconswalk'; [void](Friend 'say?status=guitar')
Stop-Process $p; Start-Sleep 1; Try-It 'iconscabin' "look=cabin`r`nsaver=1`r`nopacity=70" 20; Write-Host "RESULT icons in power saving: $(Icons), $((Use).mb) MB"; Stop-Process $p; Start-Sleep 1
Try-It 'iconslarge' "look=duo`r`nsize=125`r`nangle-duo=2.9" 14; Write-Host "RESULT icons larger, from the side: $(Icons)"; Stop-Process $p; Start-Sleep 1
Try-It 'duo' "look=duo" 14; Write-Host "RESULT icons over the two: $(Icons)"; $c = New-Object Win+Rect; [void][Win]::GetWindowRect([Win]::FindWindow('NearoNews', 'icon 1'), [ref]$c); [void][Win]::SetCursorPos(($c.L + $c.R) / 2, $c.T + 8); Start-Sleep -Milliseconds 300
Write-Host "RESULT the icons let the mouse through: $([Win]::WindowFromPoint((New-Object System.Drawing.Point (($c.L + $c.R) / 2), ($c.T + 8))) -ne [Win]::FindWindow('NearoNews', 'icon 1'))"
[void](Friend 'mine?status=here'); Start-Sleep 1; Write-Host "RESULT just being here: $(Icons)"; [void](Friend 'mine?status=game')
Room; [void](Under ($r.L + 100) ($r.T + 180)); Start-Sleep 1; Picture 'duocard'
# ---- pushed into the edge of the screen
[void][Win]::SetCursorPos(5, 5); Start-Sleep 1; [void](Friend 'dress'); Start-Sleep 5; Room; Write-Host "RESULT before pushing: $(Edge)"
Push 1 0; [void][Win]::SetCursorPos(500, 300); Start-Sleep 5; Picture 'halfright'; Write-Host "RESULT half in the right edge: $(Edge)"
[void](Friend 'say?status=bath'); Start-Sleep 5; Picture 'halfbath'; Write-Host "RESULT with the friend in the bath: $(Icons)"; [void](Friend 'say?status=laptop'); [void](Friend 'say?react=heart'); Start-Sleep 1; Picture 'halfheart'; Start-Sleep 4
$x = [int](($r.L + 1024) / 2); [void](Under $x $low); Click; Room; Write-Host "RESULT a click brings it back: $(Edge)"
Push -1 0; [void][Win]::SetCursorPos(500, 300); Start-Sleep 5; Picture 'halfleft'; Write-Host "RESULT half in the left edge: $(Edge)"
Room; [void](Under 60 $low); Click; Push 1 200; [void][Win]::SetCursorPos(500, 300); Start-Sleep 1; Room; $a = Use; Start-Sleep 5; $b = Use; Picture 'tab'; Write-Host "RESULT pushed further, only the tab: $(Edge), cpu $([Math]::Round(($b.cpu - $a.cpu) / 5 * 100)) percent of one core"
[void](Friend 'say?react=wave'); Start-Sleep 1; Picture 'tabwave'; Start-Sleep 3
[void][Win]::SetCursorPos($e.L + 14, $e.T + 26); Start-Sleep 1; Room; Picture 'peek'; Write-Host "RESULT the mouse on the tab: $(Edge)"
[void][Win]::SetCursorPos(500, 300); Start-Sleep 2; Room; Write-Host "RESULT and away from it: $(Edge)"
Stop-Process $p; Start-Sleep 1; $kept = (Get-Content $home_\settings.ini | Where-Object { $_ -match '^(tuck|placed|right|bottom)' }) -join "`r`n"
Try-It 'tabagain' "look=duo`r`n$kept" 10; Write-Host "RESULT still there after a restart: $(Edge)"
[void][Win]::SetCursorPos($e.L + 14, $e.T + 26); Start-Sleep -Milliseconds 60; Click; Start-Sleep 1; Room; Picture 'tabback'; Write-Host "RESULT a click on the tab: $(Edge)"
Push -1 200; [void][Win]::SetCursorPos(500, 300); Start-Sleep 1; Picture 'tableft'; Write-Host "RESULT the tab on the left: $(Edge)"
[void][Win]::SetCursorPos($e.L + 14, $e.T + 26); Start-Sleep -Milliseconds 60; [Win]::mouse_event(2, 0, 0, 0, 0); foreach ($x in 60, 160, 300, 420) { Start-Sleep -Milliseconds 60; [void][Win]::SetCursorPos($x, 400) }; Start-Sleep -Milliseconds 200; [Win]::mouse_event(4, 0, 0, 0, 0); Start-Sleep 1; Room; Write-Host "RESULT dragged out of the tab: $(Edge)"
# ---- a status of your own, written in the panel
To-Do; On-Panel 308 84; Click; On-Tile 0; Click; Picture 'writeempty'; [System.Windows.Forms.SendKeys]::SendWait('guitar practice'); Start-Sleep 1; $open = Panel; Picture 'writing'
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 1; Write-Host "RESULT written: panel open $open, then $(Panel), $((Friend 'seen').custom | ConvertTo-Json -Compress)"; Picture 'written'
On-Tile 0; Click; [System.Windows.Forms.SendKeys]::SendWait('在寫程式'); Start-Sleep 1; Picture 'writinghant'; On-Panel 176 200; Roll -5; On-Panel 133 232; Click; Picture 'writingphone'; On-Panel 316 88; Click; Write-Host "RESULT on the phone, whatever the words say: $((Friend 'seen').custom | ConvertTo-Json -Compress)"; Picture 'writtentwo'
On-Tile 0; Click; [System.Windows.Forms.SendKeys]::SendWait('nothing{ESC}'); Start-Sleep 1; $back = Panel; Esc; Write-Host "RESULT Esc goes back to the tiles: $back, then closes: $(Panel)"; Write-Host "RESULT Nearo hears of both when it opens: $(Friend 'written' | ConvertTo-Json -Compress)"
Stop-Process $p; Start-Sleep 1; Try-It 'halfsaver' "look=floor`r`nsaver=1`r`ntuck=1`r`ntuckSide=1`r`ntuckX=1014`r`ntuckY=500" 30; Write-Host "RESULT half in power saving: $(Edge)"
Write-Host "RESULT a version signed by someone else was not kept: $(-not (Test-Path $home_\update.exe))"
Stop-Process $p; Start-Sleep 1

# ---- an older version finds a newer one on the site and puts it in its own place
$place = "$PSScriptRoot\out\place"; New-Item -ItemType Directory -Force $place | Out-Null
Copy-Item "$PSScriptRoot\out\old.exe" "$place\Nearo 2.exe"; [void][Win]::SetCursorPos(5, 5)
"[nearo]`r`nserver=http://localhost:3998`r`nstay=1`r`nlook=floor`r`nsaver=1" | Out-File -Encoding unicode "$home_\settings.ini"
$first = Start-Process "$place\Nearo 2.exe" -PassThru
for ($i = 0; $i -lt 70 -and -not $first.HasExited; $i++) { Start-Sleep 1 }
Start-Sleep 3; $now = @(Get-Process | Where-Object Path -eq "$place\Nearo 2.exe")
Write-Host "RESULT updated after $i s: old closed $($first.HasExited), running $($now.Count), is the new file $((Get-FileHash "$place\Nearo 2.exe").Hash -eq (Get-FileHash "$PSScriptRoot\out\new.exe").Hash)"
Picture 'updated'; Start-Sleep 62
Write-Host "RESULT a minute later: $((Get-ChildItem $place).Name -join ', '), signed in $((Friend 'seen').online), still running $(@(Get-Process | Where-Object Path -eq "$place\Nearo 2.exe").Count)"
$now | Stop-Process; Start-Sleep 1

# ---- like any other program: started from Downloads it moves in, and is found in the Start menu
Remove-Item "$home_\settings.ini"; $from = "$PSScriptRoot\out\downloads"; New-Item -ItemType Directory -Force $from | Out-Null; Copy-Item $exe "$from\Nearo.exe"
"[nearo]`r`nserver=http://localhost:3998`r`nlook=floor" | Out-File -Encoding unicode "$home_\settings.ini"
$own = "$env:LOCALAPPDATA\Programs\Nearo\Nearo.exe"; $first = Start-Process "$from\Nearo.exe" -PassThru; Start-Sleep 14
function Mine { @(Get-Process | Where-Object Path -eq $own) }
$link = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Nearo.lnk"
Write-Host "RESULT moved in: first one closed $($first.HasExited), running $((Mine).Count), shortcut to $((New-Object -ComObject WScript.Shell).CreateShortcut($link).TargetPath), in the settings $((Get-ItemProperty HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Nearo).DisplayName)"; Picture 'home'
$id = (Mine).Id; Start-Process 'nearo:show'; Start-Sleep 2; Write-Host "RESULT a nearo: link reaches the open one: $((Mine).Id -eq $id)"; Picture 'called'
# ---- before Nearo was open here it follows Windows; then it takes the language of the page
function Tongue { (Get-Content $home_\settings.ini | Where-Object { $_ -match '^language=' }) }
Write-Host "RESULT language at first: '$(Tongue)' on Windows in $((Get-UICulture).Name)"
[void](Friend 'say?react=wave'); Start-Sleep 1; To-Do; Picture 'enstatuses'; Esc; Hover; On-Card 103 28 end; Click; Picture 'entimes'
[void](Friend 'lang?is=zh'); Start-Sleep 1; Write-Host "RESULT the page is in Simplified Chinese: '$(Tongue)'"; Picture 'hanstimes'
[void](Friend 'lang?is=en'); Start-Sleep 1; Write-Host "RESULT and in English: '$(Tongue)'"
[void](Under $midX $low); RightClick; Start-Sleep 1; [void](Panel); Picture 'enpanel'; On-Panel 318 34; Click; [void](Panel); Picture 'enmore'
[System.Windows.Forms.SendKeys]::SendWait('{ESC}{ESC}'); Start-Sleep 1; [void][Win]::SetCursorPos(5, 5)
Stop-Process -Id $id; Start-Sleep 1; Start-Process $link; Start-Sleep 8; Write-Host "RESULT started from the Start menu: $((Mine).Count)"
[System.Windows.Forms.SendKeys]::SendWait('^{ESC}'); Start-Sleep 2; [System.Windows.Forms.SendKeys]::SendWait('nearo'); Start-Sleep 6; Picture 'search'; [System.Windows.Forms.SendKeys]::SendWait('{ESC}{ESC}'); Start-Sleep 1

# ---- the friend is away and the animal is a rabbit in a crown; then the site gets another room, and one that doesn't work
[void](Friend 'leave'); [void](Friend 'pet'); Start-Sleep 4; Picture 'pet'; Push 1 0; [void][Win]::SetCursorPos(500, 300); Start-Sleep 4; Picture 'halfpet'; Write-Host "RESULT half with an animal: $(Edge)"; [void](Under ([int](($r.L + 1024) / 2)) $low); Click; [void][Win]::SetCursorPos(5, 5)
$inside = (Get-Content $home_\settings.ini | Where-Object { $_ -match '^room=' }); [void](Friend 'paint?how=blue'); Start-Sleep 25; Picture 'newroom'
$blue = (Get-Content $home_\settings.ini | Where-Object { $_ -match '^room=' }); Write-Host "RESULT another room on the site: '$inside' became '$blue', same program $((Mine).Count)"
[void](Friend 'paint?how=broken'); Start-Sleep 90; Picture 'brokenroom'; Write-Host "RESULT a room that doesn't work: '$((Get-Content $home_\settings.ini | Where-Object { $_ -match '^room=' }))'"
# ---- Nearo in a window of its own
Add-Type -Namespace Try -Name Front -MemberDefinition '[DllImport("user32.dll")] static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint id); public static uint Id() { uint id; GetWindowThreadProcessId(GetForegroundWindow(), out id); return id; }'
function Front { (Get-Process -Id ([Try.Front]::Id())).ProcessName }
$other = Start-Process "$PSScriptRoot\out\player.exe" 'other' -PassThru; Start-Sleep 3
function Open-Nearo { [void][Win]::SetCursorPos(300, 500); Click; $was = Front; Room; [void](Under $midX $low); RightClick; $open = Panel; [void](Panel); On-Panel 274 34; Click; Start-Sleep 12; "panel $open, before $was, now $(Front)" }
Write-Host "RESULT opened from the panel over another program with Nearo in its title: $(Open-Nearo)"; Picture 'site'
Start-Process msedge 'about:blank'; Start-Sleep 5; [void](New-Object -ComObject WScript.Shell).AppActivate($other.Id); Start-Sleep 1
Write-Host "RESULT and the open one comes back: $(Open-Nearo)"; Picture 'sitefront'; Stop-Process $other; Start-Sleep 1
Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(msedge|chrome|firefox)\.exe' } | ForEach-Object { Write-Host "BROWSER $($_.Name) $($_.CommandLine)" }
Write-Host "RESULT opens links: $((Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice' -ErrorAction SilentlyContinue).ProgId)"
Write-Host "RESULT windows of the browser: $((Get-Process msedge, chrome -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | ForEach-Object { $_.ProcessName + ': ' + $_.MainWindowTitle }) -join ', ')"
Hover; On-Card 24 28 end; Click; Start-Sleep 4; Picture 'siteagain'
# ---- removing it, as from Windows' settings
Start-Process $own '--remove'; Start-Sleep 2; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 9
Write-Host "RESULT removed: program $(-not (Test-Path $own)), shortcut $(-not (Test-Path $link)), its folder $(-not (Test-Path $home_)), links $(-not (Test-Path HKCU:\Software\Classes\nearo))"
Stop-Process $node
