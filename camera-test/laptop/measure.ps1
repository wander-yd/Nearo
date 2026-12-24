# Opens the test page in its own Edge window and writes down what it costs, until the page says it is done.
# Uses a separate, temporary Edge profile, so nothing of your own browser is touched or read.
param([switch]$Fast)
$here = $PSScriptRoot
$profileDir = Join-Path $env:TEMP ('nearo-camera-test-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { Write-Host 'Microsoft Edge was not found.'; exit 1 }
$page = ([uri](Join-Path $here 'page.html')).AbsoluteUri
if ($Fast) { $page += '?fast' }
$options = @("--user-data-dir=`"$profileDir`"", '--no-first-run', '--no-default-browser-check', '--disable-sync', '--window-size=1100,720', "--app=`"$page`"")
if ($Fast) { $options += '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream' } # only for the automatic check
$result = Join-Path $here ('result-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.txt')
$cores = [Environment]::ProcessorCount
"cores $cores, free memory before MB " + [math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1024) | Set-Content $result -Encoding UTF8
'time;part;edge memory MB;cpu % of whole laptop;battery use mW;battery %;free memory MB' | Add-Content $result -Encoding UTF8
Start-Process $edge -ArgumentList $options
$step = if ($Fast) { 3 } else { 10 }
$usedBefore = @{}; $clock = [Diagnostics.Stopwatch]::StartNew(); $title = ''; $seen = $false
while ($clock.Elapsed.TotalMinutes -lt 40) {
  $from = $clock.Elapsed.TotalSeconds
  Start-Sleep -Seconds $step
  $ids = @(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*$(Split-Path $profileDir -Leaf)*" } | ForEach-Object ProcessId)
  if (-not $ids.Count) { if ($seen -or $clock.Elapsed.TotalSeconds -gt 60) { 'The window was closed.' | Add-Content $result -Encoding UTF8; break } else { continue } }
  $seen = $true
  $all = @(Get-Process -Id $ids -ErrorAction SilentlyContinue)
  $used = 0.0; $now = @{}
  foreach ($one in $all) { $spent = $one.TotalProcessorTime.TotalSeconds; $now[$one.Id] = $spent; if ($usedBefore.ContainsKey($one.Id)) { $used += $spent - $usedBefore[$one.Id] } else { $used += $spent } }
  $usedBefore = $now
  $cpu = 100 * $used / ($clock.Elapsed.TotalSeconds - $from) / $cores
  $memory = ($all | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB
  $title = @($all | Where-Object { $_.MainWindowTitle -like '*Nearo test*' } | ForEach-Object MainWindowTitle)[0]
  $power = (Get-CimInstance -Namespace root/wmi -ClassName BatteryStatus -ErrorAction SilentlyContinue | Measure-Object DischargeRate -Sum).Sum
  $charge = (Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1).EstimatedChargeRemaining
  $free = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1024
  $part = if ($title) { ($title -split '\|')[1] } else { '' }
  ('{0};{1};{2:0};{3:0.0};{4};{5};{6:0}' -f (Get-Date -Format 'HH:mm:ss'), $part, $memory, $cpu, $power, $charge, $free) | Add-Content $result -Encoding UTF8
  if ($part -eq 'done') { $title | Add-Content $result -Encoding UTF8; break }
}
Write-Host ''
Write-Host 'Done. The result is saved in this folder. You can close both windows.'
if (-not $Fast) { Read-Host 'Press Enter to close' }
