param (
    [Parameter(Mandatory=$true)][string]$PptxPath,
    [Parameter(Mandatory=$true)][string]$OutputDir
)

$ErrorActionPreference = "Continue"
Add-Type -AssemblyName System.IO.Compression.FileSystem

$result = @{
    success = $false
    slideCount = 0
    images = @()
    unpackedDir = ""
    error = ""
}

function Append-Error([string]$msg) {
    if ([string]::IsNullOrEmpty($result.error)) {
        $result.error = $msg
    } else {
        $result.error = $result.error + " | " + $msg
    }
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

    # 1. Unzip .pptx for XML text extraction.
    # Expand-Archive rejects .pptx on modern Windows — copy to .zip first, then extract.
    try {
        if (Test-Path -Path $unpackedDir) {
            Remove-Item -Path $unpackedDir -Recurse -Force -ErrorAction SilentlyContinue
        }
        New-Item -ItemType Directory -Path $unpackedDir -Force | Out-Null

        $tempZip = Join-Path -Path $OutputDir -ChildPath ("_pptx_extract_" + [Guid]::NewGuid().ToString("N") + ".zip")
        Copy-Item -Path $PptxPath -Destination $tempZip -Force
        try {
            [System.IO.Compression.ZipFile]::ExtractToDirectory($tempZip, $unpackedDir)
        } finally {
            Remove-Item -Path $tempZip -Force -ErrorAction SilentlyContinue
        }
    } catch {
        Append-Error ("Unzip: " + $_.Exception.Message)
    }

    # 2. PowerShell COM Interop for pixel-perfect slide PNG export
    $ppt = $null
    $presentation = $null
    try {
        $ppt = New-Object -ComObject PowerPoint.Application -ErrorAction Stop
        # Open(FileName, ReadOnly, Untitled, WithWindow)
        $presentation = $ppt.Presentations.Open($PptxPath, 1, 0, 0)

        # SaveAs format 17 is ppSaveAsPNG (often writes into OutputDir or a subfolder)
        $presentation.SaveAs($OutputDir, 17)

        # Collect PNGs recursively (PowerPoint may nest under a deck-named folder)
        $pngFiles = @(Get-ChildItem -Path $OutputDir -Recurse -File -Filter *.png |
            Where-Object { $_.FullName -notmatch '[\\/]unpacked[\\/]' } |
            Sort-Object {
                if ($_.BaseName -match '(\d+)$') { [int]$Matches[1] } else { 0 }
            }, Name)

        $result.slideCount = $pngFiles.Count
        $result.images = @($pngFiles | ForEach-Object { $_.FullName })
        if ($pngFiles.Count -gt 0) {
            $result.success = $true
        } else {
            Append-Error "PowerPoint COM SaveAsPNG produced no PNG files under output dir"
        }
    } catch {
        Append-Error ("PowerPoint COM Error: " + $_.Exception.Message)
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
    Append-Error $_.Exception.Message
}

$result | ConvertTo-Json -Depth 5
