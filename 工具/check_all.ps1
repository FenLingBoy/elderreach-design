<#
.SYNOPSIS
  发布门禁：一次跑完三套校验（数据 / 引用 / 数值），任一失败 exit 1。
.DESCRIPTION
  validate_all.ps1  → 数据校验（98 报告）
  check_refs.ps1    → 引用体检（97 报告）
  balance_check.ps1 → 数值校验（99 报告）
.EXAMPLE
  pwsh -File 工具/check_all.ps1
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dt   = Join-Path $root '策划书\数据表'

& (Join-Path $PSScriptRoot 'validate_all.ps1') | Out-Host
& (Join-Path $PSScriptRoot 'check_refs.ps1')    | Out-Host
& (Join-Path $PSScriptRoot 'balance_check.ps1') | Out-Host

$fail = New-Object System.Collections.Generic.List[string]

$r98 = [System.IO.File]::ReadAllText((Join-Path $dt '98-数据校验报告.md'), [System.Text.Encoding]::UTF8)
$m = [regex]::Match($r98, '\| 预期表 \| (\d+) \|[\s\S]*?\| 已存在 \| (\d+) \|[\s\S]*?\| 致命问题 \| (\d+) \|[\s\S]*?\| 警告 \| (\d+) \|')
if (-not $m.Success) { $fail.Add('98 报告：无法解析总览') }
else {
  $exp=[int]$m.Groups[1].Value; $got=[int]$m.Groups[2].Value; $fatal=[int]$m.Groups[3].Value; $warn=[int]$m.Groups[4].Value
  if ($exp -ne $got) { $fail.Add("98 报告：表数量 $got/$exp") }
  if ($fatal -ne 0) { $fail.Add("98 报告：致命 $fatal") }
  if ($warn  -ne 0) { $fail.Add("98 报告：警告 $warn") }
}

$r97 = [System.IO.File]::ReadAllText((Join-Path $dt '97-引用体检报告.md'), [System.Text.Encoding]::UTF8)
$m = [regex]::Match($r97, '\| 断链 \| (\d+) \|')
if (-not $m.Success) { $fail.Add('97 报告：无法解析断链路数') }
elseif ([int]$m.Groups[1].Value -ne 0) { $fail.Add("97 报告：断链 $($m.Groups[1].Value)") }

$r99 = [System.IO.File]::ReadAllText((Join-Path $dt '99-数值校验报告.md'), [System.Text.Encoding]::UTF8)
if ($r99 -notmatch 'TTK 越界：\*\*0\*\*') { $fail.Add('99 报告：TTK 越界 ≠ 0') }
if ($r99 -notmatch '经验曲线：\*\*通过\*\*') { $fail.Add('99 报告：经验曲线未通过') }
if ($r99 -notmatch '装备成长：\*\*通过\*\*') { $fail.Add('99 报告：装备成长未通过') }

if ($fail.Count -gt 0) {
  Write-Host ''
  Write-Host '=== check_all: FAIL ===' -ForegroundColor Red
  $fail | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
  exit 1
}
Write-Host ''
Write-Host '=== check_all: PASS（数据 / 引用 / 数值 三套校验通过）===' -ForegroundColor Green
exit 0
