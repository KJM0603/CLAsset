param(
    [ValidateSet('run', 'serve', 'test')][string]$Command = 'run',
    [string]$StartDate = '2026-07-30',
    [string]$EndDate = '2026-07-31',
    [string]$NewsTimestamp = '',
    [ValidateRange(1,50)][int]$ArticleLimit = 5,
    [int]$Port = 8090,
    [switch]$CollectOnly
)
$ErrorActionPreference = 'Stop'
$aiRoot = Split-Path $PSScriptRoot -Parent
$pythonPath = Join-Path $aiRoot '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $pythonPath)) {
    throw '먼저 README의 Python 환경 설치 절차를 실행하세요.'
}
$previousPath = $env:PYTHONPATH
try {
    $env:PYTHONPATH = "$PSScriptRoot;$aiRoot/news-pipeline"
    if ($Command -eq 'test') {
        & $pythonPath -m unittest discover -s "$PSScriptRoot/tests" -v
    } elseif ($Command -eq 'serve') {
        & $pythonPath -m classet_data serve --port $Port
    } else {
        $runArguments = @('-m', 'classet_data', 'run', '--start-date', $StartDate, '--end-date', $EndDate, '--article-limit', $ArticleLimit)
        if ($NewsTimestamp) { $runArguments += @('--news-timestamp', $NewsTimestamp) }
        if ($CollectOnly) { $runArguments += '--collect-only' }
        & $pythonPath @runArguments
    }
    $pipelineExitCode = $LASTEXITCODE
} finally {
    $env:PYTHONPATH = $previousPath
}
exit $pipelineExitCode
