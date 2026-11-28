param([switch]$Apply)
$ErrorActionPreference = 'Stop'
$workspacePath = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$stagePath = [System.IO.Path]::GetFullPath((Join-Path $workspacePath '.work/frontend'))
$frontendPath = [System.IO.Path]::GetFullPath((Join-Path $workspacePath '../hostel-frontend'))
if ($workspacePath -ne 'D:\CHANDRA-BE\hostel\hostel-backend' -or $frontendPath -ne 'D:\CHANDRA-BE\hostel\hostel-frontend') { throw 'Unexpected workspace or frontend target' }
$files = @()
foreach ($folderName in @('src', 'public')) { $files += Get-ChildItem -LiteralPath (Join-Path $stagePath $folderName) -Recurse -File }
foreach ($fileName in @('package.json', 'vite.config.js', 'vercel.json', '.env.example', '.gitignore', 'README.md', 'REVIEW.md', 'RELEASE.md')) {
    $candidatePath = Join-Path $stagePath $fileName
    if (Test-Path -LiteralPath $candidatePath) { $files += Get-Item -LiteralPath $candidatePath }
}
$changedFiles = @()
foreach ($file in $files) {
    $relativePath = $file.FullName.Substring($stagePath.Length + 1)
    $targetPath = [System.IO.Path]::GetFullPath((Join-Path $frontendPath $relativePath))
    if (-not $targetPath.StartsWith($frontendPath + '\', [System.StringComparison]::OrdinalIgnoreCase)) { throw 'File escaped frontend root' }
    if ((Test-Path -LiteralPath $targetPath) -and ((Get-FileHash -LiteralPath $file.FullName).Hash -eq (Get-FileHash -LiteralPath $targetPath).Hash)) { continue }
    $changedFiles += $relativePath
    if ($Apply) {
        if (Test-Path -LiteralPath $targetPath) {
            $backupPath = Join-Path (Join-Path $workspacePath '.work/frontend-before') $relativePath
            if (-not (Test-Path -LiteralPath $backupPath)) {
                New-Item -ItemType Directory -Force -Path (Split-Path $backupPath) | Out-Null
                Copy-Item -LiteralPath $targetPath -Destination $backupPath
            }
        }
        New-Item -ItemType Directory -Force -Path (Split-Path $targetPath) | Out-Null
        Copy-Item -LiteralPath $file.FullName -Destination $targetPath -Force
    }
}
$changedFiles
if ($Apply) { Write-Output "Applied $($changedFiles.Count) frontend files. Existing originals retained under .work/frontend-before." }
else { Write-Output "Dry-run: $($changedFiles.Count) frontend files would change. No files deleted." }
