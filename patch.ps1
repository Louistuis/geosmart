# GeoSmart for Windows: add AI to your installed GeoGebra Classic 6.
#
#   .\patch.ps1                      patch every GeoGebra Classic 6 found for this user
#   .\patch.ps1 -Restore             put the original files back
#   .\patch.ps1 -Path "D:\GeoGebra"  patch a portable or custom install (folder with GeoGebra.exe)
#
# Safe to re-run, e.g. after GeoGebra updated itself (each update is a new app-x.y.z folder).
param(
    [string]$Path,
    [switch]$Restore
)
$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$StoreNote = 'The Microsoft Store version of GeoGebra cannot be patched: Windows locks the files of Store apps. Install GeoGebra Classic 6 from https://www.geogebra.org/download instead, then run this again.'

function Find-GeoGebra {
    $found = @()
    if ($Path) {
        if ($Path -match '\\WindowsApps(\\|$)') { Write-Host $StoreNote; exit 1 }
        $p = (Resolve-Path -LiteralPath $Path).Path
        if (Test-Path -LiteralPath (Join-Path $p 'GeoGebra.exe')) { $found += $p }
        elseif (Test-Path -LiteralPath (Join-Path $p 'resources\app\main.js')) { $found += $p }
        else { throw "No GeoGebra.exe in $p" }
        return $found
    }
    $roots = @()
    if ($env:LOCALAPPDATA) { $roots += (Join-Path $env:LOCALAPPDATA 'GeoGebra_6') }
    if ($env:ProgramFiles) { $roots += (Join-Path $env:ProgramFiles 'GeoGebra Classic 6') }
    if (${env:ProgramFiles(x86)}) { $roots += (Join-Path ${env:ProgramFiles(x86)} 'GeoGebra Classic 6') }
    foreach ($r in $roots) {
        if (-not (Test-Path -LiteralPath $r)) { continue }
        if (Test-Path -LiteralPath (Join-Path $r 'GeoGebra.exe')) { $found += $r }
        Get-ChildItem -LiteralPath $r -Directory -Filter 'app-*' -ErrorAction SilentlyContinue |
            Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'GeoGebra.exe') } |
            ForEach-Object { $found += $_.FullName }
    }
    return $found
}

function Test-StoreGeoGebra {
    try { return @(Get-AppxPackage -Name '*GeoGebra*' -ErrorAction Stop).Count -gt 0 } catch { return $false }
}

function Test-Admin {
    try {
        $id = [Security.Principal.WindowsIdentity]::GetCurrent()
        return ([Security.Principal.WindowsPrincipal]$id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    } catch { return $false }
}

# The patcher needs to write into resources\app. A machine-wide install under
# Program Files only allows that to administrators.
function Test-Writable($dir) {
    $probe = Join-Path $dir ('.geosmart-write-test-' + [guid]::NewGuid().ToString('N'))
    try {
        [IO.File]::WriteAllText($probe, 'x')
        Remove-Item -LiteralPath $probe -Force
        return $true
    } catch { return $false }
}

# GeoGebra's own Electron runs the patcher as Node (ELECTRON_RUN_AS_NODE=1).
# A build with Electron's RunAsNode fuse turned off would open GeoGebra
# instead. Fuse wire format: a fixed sentinel, the wire version (1), the fuse
# count, then one byte per fuse; RunAsNode comes first: '1' on, '0' off,
# 'r' removed. Returns $false only when the fuse is definitely off.
function Test-RunAsNode($exe) {
    $latin = [Text.Encoding]::GetEncoding(28591)
    $needle = 'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'
    $chunk = 16MB
    $keep = 64
    $buf = New-Object byte[] ($chunk + $keep)
    $carry = 0
    $fs = [IO.File]::OpenRead($exe)
    try {
        while ($true) {
            $n = $fs.Read($buf, $carry, $chunk)
            if ($n -le 0) { break }
            $len = $carry + $n
            $text = $latin.GetString($buf, 0, $len)
            $i = $text.IndexOf($needle, [StringComparison]::Ordinal)
            while ($i -ge 0) {
                # A match too close to the end is in the kept tail and is read again next round.
                if ($i + 34 -lt $len -and $buf[$i + 32] -eq 1 -and $buf[$i + 34] -ne 49) { return $false }
                $i = $text.IndexOf($needle, $i + 1, [StringComparison]::Ordinal)
            }
            $carry = [Math]::Min($keep, $len)
            [Array]::Copy($buf, $len - $carry, $buf, 0, $carry)
        }
    } finally { $fs.Dispose() }
    return $true
}

$targets = @(Find-GeoGebra)
if ($targets.Count -eq 0) {
    if (Test-StoreGeoGebra) { Write-Host $StoreNote; exit 1 }
    Write-Host "GeoGebra Classic 6 was not found. Install it from https://www.geogebra.org/download, or pass -Path <folder with GeoGebra.exe>."
    Write-Host "(The Microsoft Store version cannot be patched.)"
    exit 1
}
if (Get-Process -Name 'GeoGebra' -ErrorAction SilentlyContinue) {
    Write-Host "Close GeoGebra first, then run this again."
    exit 1
}

$failed = 0
$needAdmin = $false
foreach ($dir in $targets) {
    $exe = Join-Path $dir 'GeoGebra.exe'
    $app = Join-Path $dir 'resources\app'
    if ((Test-Path -LiteralPath $app) -and -not (Test-Writable $app)) {
        if (Test-Admin) { Write-Host "Failed: Windows did not allow changes to $dir, even as administrator. Check that no other program (for example antivirus) blocks it." }
        else { Write-Host "Skipped: $dir is installed for all users, so changing it needs administrator rights."; $needAdmin = $true }
        $failed++
        continue
    }
    $fuseOn = $true
    try { $fuseOn = Test-RunAsNode $exe } catch { $fuseOn = $true }  # unreadable: let the patcher try
    if (-not $fuseOn) {
        Write-Host "Failed: this GeoGebra version does not allow GeoSmart's patcher to run (Electron's RunAsNode fuse is off) in $dir. Nothing was changed. Look for a newer GeoSmart at https://gs.lou15.com"
        $failed++
        continue
    }
    $result = Join-Path $env:TEMP ("geosmart-" + [guid]::NewGuid().ToString() + ".json")
    $patcher = Join-Path $Here 'patcher\patch.js'
    if ($Restore) { $argList = "`"$patcher`" restore `"$app`" `"$result`"" }
    else { $argList = "`"$patcher`" apply `"$app`" `"$Here`" `"$result`"" }

    # GeoGebra's own Electron runs the patcher as Node. It is a GUI program,
    # so wait for it and read the result file instead of console output.
    $env:ELECTRON_RUN_AS_NODE = '1'
    try {
        $p = Start-Process -FilePath $exe -ArgumentList $argList -Wait -PassThru -WindowStyle Hidden
    } finally {
        Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
    }
    if (Test-Path -LiteralPath $result) {
        $r = Get-Content -LiteralPath $result -Raw | ConvertFrom-Json
        Remove-Item -LiteralPath $result -ErrorAction SilentlyContinue
        if ($r.ok) { Write-Host $r.message } else { Write-Host ("Failed: " + $r.message); $failed++ }
    } else {
        Write-Host "Failed: the patcher did not run for $dir (exit code $($p.ExitCode))."
        $failed++
    }
}

if ($needAdmin) {
    Write-Host ""
    Write-Host "To change a GeoGebra installed for all users, run GeoSmart as administrator:"
    Write-Host "  - From the download: right-click Install GeoSmart.cmd (or Uninstall GeoSmart.cmd) and choose Run as administrator."
    Write-Host "  - With the one-line setup: right-click Start, open Terminal (Admin) or Windows PowerShell (Admin), and run the same command again."
}
if ($failed -eq 0 -and -not $Restore) {
    Write-Host ""
    Write-Host "Done. Open GeoGebra and press Ctrl+, to continue with ChatGPT or add an API key."
    Write-Host "When GeoGebra updates itself, run this again."
    if (Test-StoreGeoGebra) { Write-Host "(A Microsoft Store copy of GeoGebra on this PC was left as it is: it cannot be patched.)" }
}
exit $failed
