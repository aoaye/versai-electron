param (
    [Parameter(Mandatory=$true)][string]$PptxPath,
    [Parameter(Mandatory=$true)][string]$OutputDir
)

$ErrorActionPreference = "Continue"

$result = @{
    success = $false
    slideCount = 0
    images = @()
    unpackedDir = ""
    error = ""
}

try {
    # Resolve absolute paths
    $PptxPath = (Resolve-Path -Path $PptxPath).Path
    if (-not (Test-Path -Path $OutputDir)) {
        New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
    }
    $OutputDir = (Resolve-Path -Path $OutputDir).Path

    $unpackedDir = Join-Path -Path $OutputDir -ChildPath "unpacked"
    $result.unpackedDir = $unpackedDir

    # 1. Unzip .pptx archive for XML extraction
    try {
        if (-not (Test-Path -Path $unpackedDir)) {
            New-Item -ItemType Directory -Path $unpackedDir -Force | Out-Null
        }
        Expand-Archive -Path $PptxPath -DestinationPath $unpackedDir -Force
    } catch {
        $result.error = "Expand-Archive: " + $_.Exception.Message
    }

    # 2. PowerShell COM Interop for pixel-perfect slide PNG export
    $ppt = $null
    $presentation = $null
    try {
        $ppt = New-Object -ComObject PowerPoint.Application -ErrorAction Stop
        # Open(FileName, ReadOnly, Untitled, WithWindow)
        $presentation = $ppt.Presentations.Open($PptxPath, 1, 0, 0)
        
        # SaveAs format 17 is ppSaveAsPNG
        $presentation.SaveAs($OutputDir, 17)

        # Retrieve generated PNG files
        $pngFiles = Get-ChildItem -Path $OutputDir -File -Filter "*.PNG" | Sort-Object Name
        if ($pngFiles.Count -eq 0) {
            $pngFiles = Get-ChildItem -Path $OutputDir -File -Filter "*.png" | Sort-Object Name
        }

        $result.slideCount = $pngFiles.Count
        $result.images = @($pngFiles.FullName)
        $result.success = $true
    } catch {
        if ([string]::IsNullOrEmpty($result.error)) {
            $result.error = "PowerPoint COM Error: " + $_.Exception.Message
        }
    } finally {
        if ($presentation -ne $null) {
            try { $presentation.Close() } catch {}
        }
        if ($ppt -ne $null) {
            try { $ppt.Quit() } catch {}
            try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt) | Out-Null } catch {}
        }
        [System.GC]::Collect()
        [System.GC]::WaitForPendingFinalizers()
    }
} catch {
    $result.error = $_.Exception.Message
}

$result | ConvertTo-Json -Depth 5
