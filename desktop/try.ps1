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
}
'@ -ReferencedAssemblies System.Drawing, System.Drawing.Primitives
[void][Win]::SystemParametersInfo(0x1043, 0, [IntPtr]1, 0) # animations on, as on an ordinary computer; servers have them off
$exe = Resolve-Path "$PSScriptRoot/out/Nearo.exe"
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
  "[nearo]`r`n$settings" | Out-File -Encoding unicode "$home_\settings.ini"
  $script:p = Start-Process $exe -PassThru; Start-Sleep $seconds
  $a = Use; Start-Sleep 5; $script:p.Refresh(); $b = Use
  Write-Host "RESULT $name memory $($b.mb) MB (program itself $($b.own)) cpu $([Math]::Round(($b.cpu - $a.cpu) / 5 * 100)) percent of one core"
  $h = [Win]::FindWindow('NearoDesk', 'Nearo'); $r = New-Object Win+Rect; [void][Win]::GetWindowRect($h, [ref]$r)
  Write-Host "RESULT $name window $($r.L),$($r.T) to $($r.R),$($r.B)"
  Picture $name
  $script:r = $r; $script:h = $h
}
function Under($x, $y) { [void][Win]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 400; [Win]::WindowFromPoint((New-Object System.Drawing.Point $x, $y)) -eq $script:h }

Try-It 'live' "look=floor`r`nstate=free" 20
$midX = [int](($r.L + $r.R) / 2)
$low = $r.T + [int](($r.B - $r.T) * .75)
Write-Host "RESULT catches the mouse on the room: $(Under $midX $low), in the empty corner: $(Under ($r.L + 6) ($r.T + 6))"
[void](Under $midX $low)
[Win]::mouse_event(2, 0, 0, 0, 0); Start-Sleep -Milliseconds 200; [void][Win]::SetCursorPos($midX - 200, $low - 100); Start-Sleep -Milliseconds 200; [Win]::mouse_event(4, 0, 0, 0, 0); Start-Sleep 1
$n = New-Object Win+Rect; [void][Win]::GetWindowRect($h, [ref]$n)
Write-Host "RESULT dragged by $($n.L - $r.L),$($n.T - $r.T) (asked for -200,-100)"
[Win]::mouse_event(0x800, 0, 0, 120, 0); Start-Sleep 3
[Win]::mouse_event(8, 0, 0, 0, 0); [Win]::mouse_event(16, 0, 0, 0, 0); Start-Sleep 1
Picture 'menu'
[System.Windows.Forms.SendKeys]::SendWait('{ESC}')
Stop-Process $p; Start-Sleep 2
Try-It 'saver' "look=floor`r`nsaver=1`r`nstate=rest`r`nopacity=60" 18 # draws its pictures first
Write-Host "RESULT pictures: $((Get-ChildItem $home_\pictures | ForEach-Object { "$($_.Name) $($_.Length)" }) -join ', ')"
$midX = [int](($r.L + $r.R) / 2); $low = $r.T + [int](($r.B - $r.T) * .75)
Write-Host "RESULT saver catches the mouse on the room: $(Under $midX $low), in the empty corner: $(Under ($r.L + 6) ($r.T + 6))"
[void](Under $midX $low); [Win]::mouse_event(0x800, 0, 0, 360, 0); [Win]::mouse_event(0x800, 0, 0, 120, 0); [Win]::mouse_event(0x800, 0, 0, 120, 0); Start-Sleep 1
Picture 'turned'
Stop-Process $p; Start-Sleep 1
Try-It 'again' "look=floor`r`nsaver=1`r`nstate=rest" 5 # pictures are there: never opens the web part
Stop-Process $p; Start-Sleep 1
Try-It 'duo' "look=duo`r`nstate=mixed" 14
Stop-Process $p
