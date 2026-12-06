<#
.SYNOPSIS
  確定性自我檢查(第四十輪;docs\ops\確定性自我檢查.md):執行 SimCore.Host --self-check,把確定性代碼大大地印出來,並告訴您報告檔在哪裡。
.DESCRIPTION
  在船上筆電與教官筆電各執行一次,比對兩台印出的確定性代碼(XXXX-XXXX-XXXX):相同 = 同一份紀錄在兩台上重新模擬會得到相同的狀態雜湊
  (在這項檢查涵蓋的範圍內);不同也不影響使用。不開任何埠、不連網路,約數秒;模擬器正在執行時也可以做。
  報告檔預設寫到安裝根目錄的 build\records\self-check\self-check-<UTC 時間>.txt(本機資料守則:不寫 C:\ 的使用者資料夾);-Out 可指定。
  安裝根目錄為本檔上兩層(發行版 app\launch\..\..;儲存庫 tools\launch\..\..)。結束碼與 SimCore.Host 相同(0 完成、2 錯誤)。
.PARAMETER Out     報告檔路徑(相對路徑以安裝根目錄為準;不可在系統磁碟,除非已設 SIMOSA_ALLOW_SYSTEM_DRIVE=1)
.PARAMETER NoWait  結束時不停在「按 Enter 關閉」(測試與批次用)
.EXAMPLE
  .\self-check.ps1
  .\self-check.ps1 -Out build\records\self-check\船上筆電.txt
#>
[CmdletBinding()]
param([string]$Out, [switch]$NoWait)
. (Join-Path $PSScriptRoot 'launch-common.ps1')

# 5 列高的方塊字(只需要十六進位數字與連字號)
$script:BigGlyphs = @{
    '0' = @('#####', '#   #', '#   #', '#   #', '#####')
    '1' = @('  #  ', ' ##  ', '  #  ', '  #  ', ' ### ')
    '2' = @('#####', '    #', '#####', '#    ', '#####')
    '3' = @('#####', '    #', ' ####', '    #', '#####')
    '4' = @('#   #', '#   #', '#####', '    #', '    #')
    '5' = @('#####', '#    ', '#####', '    #', '#####')
    '6' = @('#####', '#    ', '#####', '#   #', '#####')
    '7' = @('#####', '    #', '   # ', '  #  ', '  #  ')
    '8' = @('#####', '#   #', '#####', '#   #', '#####')
    '9' = @('#####', '#   #', '#####', '    #', '#####')
    'A' = @('  #  ', ' # # ', '#   #', '#####', '#   #')
    'B' = @('#### ', '#   #', '#### ', '#   #', '#### ')
    'C' = @(' ####', '#    ', '#    ', '#    ', ' ####')
    'D' = @('#### ', '#   #', '#   #', '#   #', '#### ')
    'E' = @('#####', '#    ', '#### ', '#    ', '#####')
    'F' = @('#####', '#    ', '#### ', '#    ', '#    ')
    '-' = @('   ', '   ', '###', '   ', '   ')
}

function Write-BigCode([string]$Code) {
    for ($row = 0; $row -lt 5; $row++) {
        $line = '   '
        foreach ($ch in $Code.ToCharArray()) {
            $g = $script:BigGlyphs[[string]$ch]
            if ($g) { $line += $g[$row] + '  ' }
        }
        Write-Host $line.TrimEnd() -ForegroundColor Cyan
    }
}

function Wait-SelfCheckClose {
    if (-not $NoWait) { [void](Read-Host '按 Enter 關閉') }
}

$exitCode = 2
try {
    $root = Get-LaunchRoot
    Set-Location $root
    $env:SIMOSA_BRM_ROOT = $root
    $env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
    $env:DOTNET_NOLOGO = '1'
    # 快取與暫存留在安裝根目錄內(.cache\、build\tmp;不寫 C:\)
    Set-LaunchProjectEnv $root
    if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) { throw '找不到 dotnet(需安裝 .NET 8 執行階段;docs\ops\安裝與啟動.md)' }
    $hostDll = Find-LaunchDll 'simcore' 'SimCore.Host' 'SimosaBRM.SimCore.Host.dll' $root
    if (-not $hostDll) { throw "找不到 SimosaBRM.SimCore.Host.dll(安裝根目錄 ${root})" }

    Write-Host "Simosa BRM 確定性自我檢查 — 安裝根目錄 ${root}"
    $started = (Get-Date).ToUniversalTime()
    $hostArgs = @($hostDll, '--self-check')
    if ($Out) { $hostArgs += @('--out', $Out) }
    # 直接輸出到主控台(SimCore.Host 以 UTF-8 寫主控台;不擷取,避免 Windows PowerShell 5.1 以主控台字碼頁解讀成亂碼)
    & dotnet @hostArgs
    $exitCode = $LASTEXITCODE

    # 報告檔:-Out 指定的位置,或預設資料夾裡這次寫出的最新一份;以 UTF-8 讀出確定性代碼
    $report = $null
    if ($Out) {
        $report = if ([System.IO.Path]::IsPathRooted($Out)) { $Out } else { Join-Path $root $Out }
    } else {
        $dir = Join-Path (Join-Path (Join-Path $root 'build') 'records') 'self-check'
        if (Test-Path $dir) {
            $report = Get-ChildItem -Path $dir -Filter 'self-check-*.txt' -File |
                Where-Object { $_.LastWriteTimeUtc -ge $started.AddSeconds(-2) } |
                Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1 -ExpandProperty FullName
        }
    }
    $code = $null; $incomplete = $false
    if ($exitCode -eq 0 -and $report -and (Test-Path $report)) {
        foreach ($l in (Get-Content -Path $report -Encoding UTF8)) {
            if ($l -match '^determinism-code ([0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4})( incomplete)?$') { $code = $Matches[1]; $incomplete = [bool]$Matches[2] }
        }
    }
    Write-Host ''
    if ($code) {
        Write-Host '確定性代碼(請抄下來,與另一台筆電比對):'
        Write-Host ''
        Write-BigCode $code
        Write-Host ''
        Write-Host "   ${code}$(if ($incomplete) { '(不完整:缺少情境檔,只能與同樣缺少的電腦比對)' })"
        Write-Host ''
        Write-Host "報告檔:${report}"
        Write-Host '兩台的代碼相同:同一份紀錄在兩台上重新模擬會得到相同的狀態雜湊(在這項檢查涵蓋的範圍內)。'
        Write-Host '不同:照常使用即可,紀錄檔與重播檢視不受影響;請把兩台的報告檔交給開發者。'
    } else {
        Write-Warning "自我檢查沒有完成(結束碼 ${exitCode}):請看上面的訊息;需要協助時把這個視窗的內容交給開發者"
        if ($exitCode -eq 0) { $exitCode = 2 }
    }
} catch {
    Write-Warning "自我檢查失敗:$($_.Exception.Message)"
    $exitCode = 2
}
Wait-SelfCheckClose
exit $exitCode
