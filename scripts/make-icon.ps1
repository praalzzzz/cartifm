# Builds the CARTIFM app icon PNG set from scripts/icon-source.png for the PWA,
# the website and the iOS app icon set. Run from the project root:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/make-icon.ps1
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root "scripts/icon-source.png"
$targets = @(
  @{ Path = "public/icon-512.png"; Size = 512 },
  @{ Path = "public/icon-192.png"; Size = 192 },
  @{ Path = "public/apple-touch-icon.png"; Size = 180 },
  @{ Path = "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"; Size = 1024 }
)

$src = [System.Drawing.Image]::FromFile($source)
try {
  foreach ($t in $targets) {
    $bmp = New-Object System.Drawing.Bitmap $t.Size, $t.Size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.DrawImage($src, 0, 0, $t.Size, $t.Size)
    $g.Dispose()
    $full = Join-Path $root $t.Path
    $dir = Split-Path -Parent $full
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $bmp.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Host "wrote $($t.Path) ($($t.Size) x $($t.Size))"
  }
} finally {
  $src.Dispose()
}
