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
    format = ""
}

function Append-Error([string]$msg) {
    if ([string]::IsNullOrEmpty($result.error)) {
        $result.error = $msg
    } else {
        $result.error = $result.error + " | " + $msg
    }
}

function Collect-SlideImages([string]$rootDir, [string]$ext) {
    $filter = "*.$ext"
    return @(Get-ChildItem -Path $rootDir -Recurse -File -Filter $filter |
        Where-Object { $_.FullName -notmatch '[\\/]unpacked[\\/]' } |
        Sort-Object {
            if ($_.BaseName -match '(\d+)$') { [int]$Matches[1] } else { 0 }
        }, Name)
}

function Clear-SlideImages([string]$rootDir) {
    Get-ChildItem -Path $rootDir -Recurse -File -Include *.png,*.jpg,*.jpeg |
        Where-Object { $_.FullName -notmatch '[\\/]unpacked[\\/]' } |
        Remove-Item -Force -ErrorAction SilentlyContinue
}

try {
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

    # 2. PowerPoint COM — prefer per-slide Export (true PNG), then JPEG fallback.
    # Note: SaveAs(..., 17) is ppSaveAsJPG, not PNG. Prefer Slide.Export / format 18.
    $ppt = $null
    $presentation = $null
    try {
        $ppt = New-Object -ComObject PowerPoint.Application -ErrorAction Stop
        # Open(FileName, ReadOnly, Untitled, WithWindow)
        $presentation = $ppt.Presentations.Open($PptxPath, 1, 0, 0)

        $slidesDir = Join-Path -Path $OutputDir -ChildPath "com_slides"
        if (-not (Test-Path -Path $slidesDir)) {
            New-Item -ItemType Directory -Path $slidesDir -Force | Out-Null
        }

        $exportedPng = 0
        $slideIndex = 0
        foreach ($slide in $presentation.Slides) {
            $slideIndex++
            $outPath = Join-Path -Path $slidesDir -ChildPath ("Slide{0}.png" -f $slideIndex)
            try {
                # Export(FileName, FilterName, [ScaleWidth], [ScaleHeight])
                $slide.Export($outPath, "PNG")
                if (Test-Path -Path $outPath) { $exportedPng++ }
            } catch {
                Append-Error ("Slide.Export PNG #${slideIndex}: " + $_.Exception.Message)
            }
        }

        $pngFiles = @(Collect-SlideImages $OutputDir "png")
        if ($pngFiles.Count -eq 0 -and $exportedPng -eq 0) {
            # Fallback: SaveAs as PNG (ppSaveAsPNG = 18)
            try {
                Clear-SlideImages $OutputDir
                $presentation.SaveAs($OutputDir, 18)
                $pngFiles = @(Collect-SlideImages $OutputDir "png")
            } catch {
                Append-Error ("SaveAs PNG(18): " + $_.Exception.Message)
            }
        } else {
            $pngFiles = @(Collect-SlideImages $OutputDir "png")
        }

        if ($pngFiles.Count -gt 0) {
            $result.slideCount = $pngFiles.Count
            $result.images = @($pngFiles | ForEach-Object { $_.FullName })
            $result.format = "png"
            $result.success = $true
        } else {
            # JPEG fallback via per-slide Export, then SaveAs JPG (ppSaveAsJPG = 17)
            Append-Error "PowerPoint COM produced no PNG files; trying JPEG"
            Clear-SlideImages $OutputDir

            $slideIndex = 0
            foreach ($slide in $presentation.Slides) {
                $slideIndex++
                $outPath = Join-Path -Path $slidesDir -ChildPath ("Slide{0}.jpg" -f $slideIndex)
                try {
                    $slide.Export($outPath, "JPG")
                } catch {
                    try { $slide.Export($outPath, "JPEG") } catch {
                        Append-Error ("Slide.Export JPG #${slideIndex}: " + $_.Exception.Message)
                    }
                }
            }

            $jpgFiles = @((Collect-SlideImages $OutputDir "jpg") + (Collect-SlideImages $OutputDir "jpeg"))
            if ($jpgFiles.Count -eq 0) {
                try {
                    $presentation.SaveAs($OutputDir, 17)
                    $jpgFiles = @((Collect-SlideImages $OutputDir "jpg") + (Collect-SlideImages $OutputDir "jpeg"))
                } catch {
                    Append-Error ("SaveAs JPG(17): " + $_.Exception.Message)
                }
            }

            if ($jpgFiles.Count -gt 0) {
                $result.slideCount = $jpgFiles.Count
                $result.images = @($jpgFiles | ForEach-Object { $_.FullName })
                $result.format = "jpg"
                $result.success = $true
            } else {
                Append-Error "PowerPoint COM produced no PNG or JPEG slide images"
            }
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
