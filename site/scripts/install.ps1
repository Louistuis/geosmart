# GeoSmart setup for Windows: adds AI (Claude, ChatGPT or Gemini) to your installed GeoGebra Classic 6.
#
#   Install:    irm https://gs.lou15.com | iex
#   Uninstall:  irm https://gs.lou15.com/uninstall | iex
#
# Downloads one pinned release from github.com/Louistuis/geosmart, checks its
# sha256, then runs its patch.ps1. No admin rights needed for the usual
# per-user GeoGebra install. gs.lou15.com fills in the version and checksum
# when it serves this script. Everything sits inside one script block so a
# partly downloaded script never runs.

& {
    $Mode = 'install'
    $Version = '@GEOSMART_VERSION@'
    $Sha256 = '@GEOSMART_SHA256_WINDOWS@'
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $Zip = 'https://github.com/Louistuis/geosmart/releases/download/v' + $Version + '/GeoSmart-Windows.zip'

    function Step($t) { Write-Host '* ' -ForegroundColor Magenta -NoNewline; Write-Host $t }
    function Fail($t) { Write-Host ('x ' + $t) -ForegroundColor Red; throw 'GeoSmart setup stopped.' }

    Write-Host ''
    Write-Host 'GeoSmart' -NoNewline; Write-Host '  AI inside GeoGebra' -ForegroundColor DarkGray
    Write-Host ''

    if ($Version -notmatch '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$' -or $Sha256 -notmatch '^[0-9a-f]{64}$') {
        Fail 'This copy of the setup script has no pinned release. Run:  irm https://gs.lou15.com | iex'
    }

    if (Get-Process -Name 'GeoGebra' -ErrorAction SilentlyContinue) {
        Step 'GeoGebra is open and has to close first. If it has unsaved work it will ask you to save.'
        Read-Host '  Press Enter to close it, or Ctrl+C to stop' | Out-Null
        Get-Process -Name 'GeoGebra' -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.CloseMainWindow() }
        for ($i = 0; $i -lt 180 -and (Get-Process -Name 'GeoGebra' -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Seconds 1 }
        if (Get-Process -Name 'GeoGebra' -ErrorAction SilentlyContinue) { Fail 'GeoGebra is still open. Close it, then run this again.' }
    }

    $Tmp = Join-Path ([IO.Path]::GetTempPath()) ('geosmart-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $Tmp | Out-Null
    try {
        Step ('Downloading GeoSmart ' + $Version)
        $File = Join-Path $Tmp 'geosmart.zip'
        try { Invoke-WebRequest -Uri $Zip -OutFile $File -UseBasicParsing }
        catch { Fail 'Download failed. Check your connection and try again.' }
        $Got = (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($Got -ne $Sha256) { Fail ('The download is not the GeoSmart ' + $Version + ' release (sha256 ' + $Got + '). Nothing was changed. Try again later.') }
        Expand-Archive -LiteralPath $File -DestinationPath $Tmp -Force
        $Dir = Join-Path $Tmp 'GeoSmart'
        $Inside = ''
        try { $Inside = (Get-Content -LiteralPath (Join-Path $Dir 'VERSION') -Raw).Trim() } catch { }
        if ($Inside -ne $Version) { Fail ('The download is not the GeoSmart ' + $Version + ' release. Nothing was changed.') }
        Step ('Version ' + $Version)
        $PatchArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $Dir 'patch.ps1'))
        if ($Mode -eq 'uninstall') { $PatchArgs += '-Restore' }
        & powershell.exe @PatchArgs
        if ($LASTEXITCODE -ne 0) { Fail 'The patch did not finish. See the message above.' }
        Write-Host ''
        if ($Mode -eq 'uninstall') {
            Write-Host 'GeoSmart removed. GeoGebra is back to its original files.' -ForegroundColor Green
        } else {
            Write-Host 'GeoSmart is installed.' -ForegroundColor Green
            Write-Host '  Open GeoGebra and press Ctrl+, to continue with ChatGPT or add a Claude, OpenAI or Gemini key.'
            Write-Host '  After GeoGebra updates itself, run this again.' -ForegroundColor DarkGray
        }
        Write-Host ''
    } finally {
        Remove-Item -LiteralPath $Tmp -Recurse -Force -ErrorAction SilentlyContinue
    }
}
