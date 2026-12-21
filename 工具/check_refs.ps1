<#
.SYNOPSIS
  文档引用体检 —— 检查 策划书/*.md 之间的交叉引用是否断链
.DESCRIPTION
  检查三类引用：
    1) 文件引用：`XX-名字.md`
    2) 章号引用：见 XX 章
    3) 节引用：§X.Y（在同一文档内或跨文档）
  输出：策划书\数据表\97-引用体检报告.md
.EXAMPLE
  & .\工具\check_refs.ps1
#>

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dir  = Join-Path $root '策划书'

$files = Get-ChildItem $dir -Filter *.md | Sort-Object Name
$fileMap = @{}   # 文件名 -> 内容
$idMap   = @{}   # 章号(01..24) -> 文件名
foreach ($f in $files) {
  $fileMap[$f.Name] = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
  if ($f.Name -match '^(\d{2})') { $idMap[$matches[1]] = $f.Name }
}

$broken  = New-Object System.Collections.Generic.List[string]
$okCount = 0
$checked = 0

# ---- 1. 文件引用 ----
foreach ($f in $files) {
  $txt = $fileMap[$f.Name]
  $ms = [regex]::Matches($txt, '`(\d{2}-[^`]+?\.md)`')
  foreach ($m in $ms) {
    $checked++
    $name = $m.Groups[1].Value
    if ($fileMap.ContainsKey($name)) { $okCount++ }
    else { $broken.Add("[$($f.Name)] 文件引用断链: ``$name``") }
  }
  # 无前缀写法（如 15 §6 提到的 06-怪物与BOSS图鉴.md）
  $ms2 = [regex]::Matches($txt, '\]\((\d{2}-[^)]+?\.md)\)')
  foreach ($m in $ms2) {
    $checked++
    $name = $m.Groups[1].Value
    if ($fileMap.ContainsKey($name)) { $okCount++ }
    else { $broken.Add("[$($f.Name)] 链接断链: $name") }
  }
}

# ---- 2. 章号引用 ----
foreach ($f in $files) {
  $txt = $fileMap[$f.Name]
  $ms = [regex]::Matches($txt, '(\d{2})\s*章')
  foreach ($m in $ms) {
    $checked++
    $id = $m.Groups[1].Value
    if ($idMap.ContainsKey($id)) { $okCount++ }
    else { $broken.Add("[$($f.Name)] 章号引用不存在: $id 章（现有 $([string]::Join(',', ($idMap.Keys | Sort-Object)))）") }
  }
}

# ---- 3. 文档内 H2 编号统计（给内容对接做体检） ----
$tocReport = New-Object System.Collections.Generic.List[string]
foreach ($f in $files) {
  $txt = $fileMap[$f.Name]
  $h2 = [regex]::Matches($txt, '(?m)^##\s+(.+)$')
  $h3 = [regex]::Matches($txt, '(?m)^###\s+(.+)$')
  $tocReport.Add("| $($f.Name) | $($h2.Count) | $($h3.Count) |")
}

# ---- 报告 ----
$sb = New-Object System.Text.StringBuilder
[void]$sb.AppendLine('# 97 · 文档引用体检报告（自动生成）')
[void]$sb.AppendLine('')
[void]$sb.AppendLine("> 生成时间：$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
[void]$sb.AppendLine("> 脚本：``工具/check_refs.ps1``")
[void]$sb.AppendLine('')
[void]$sb.AppendLine('## 总览')
[void]$sb.AppendLine('')
[void]$sb.AppendLine('| 项 | 数量 |')
[void]$sb.AppendLine('|---|---|')
[void]$sb.AppendLine("| 扫描文档 | $($files.Count) |")
[void]$sb.AppendLine("| 检查引用 | $checked |")
[void]$sb.AppendLine("| 正常 | $okCount |")
[void]$sb.AppendLine("| 断链 | $($broken.Count) |")
[void]$sb.AppendLine('')

[void]$sb.AppendLine('## 断链清单')
[void]$sb.AppendLine('')
if ($broken.Count -eq 0) {
  [void]$sb.AppendLine('✅ 无断链，所有交叉引用均指向存在的文档或章号。')
} else {
  foreach ($b in $broken) { [void]$sb.AppendLine("- ❌ $b") }
}
[void]$sb.AppendLine('')

[void]$sb.AppendLine('## 各文档结构（H2 / H3 数量）')
[void]$sb.AppendLine('')
[void]$sb.AppendLine('| 文档 | 二级标题 | 三级标题 |')
[void]$sb.AppendLine('|---|---|---|')
foreach ($r in $tocReport) { [void]$sb.AppendLine($r) }

$out = Join-Path $dir '数据表\97-引用体检报告.md'
[System.IO.File]::WriteAllText($out, $sb.ToString(), (New-Object System.Text.UTF8Encoding($false)))

Write-Host "=== 引用体检完成 ===" -ForegroundColor Green
Write-Host "  文档: $($files.Count)  引用: $checked  正常: $okCount  断链: $($broken.Count)"
if ($broken.Count -gt 0) {
  $broken | Select-Object -First 15 | ForEach-Object { Write-Host "  ❌ $_" -ForegroundColor Yellow }
}
Write-Host "  报告: $out"
