# Builds the CARTIFM app icon (the same mark as /icon.svg) as PNG files for the
# PWA, the website and the iOS app icon set. Run from the project root:
#   powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/make-icon.ps1
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$targets = @(
  @{ Path = "public/icon-512.png"; Size = 512 },
  @{ Path = "public/icon-192.png"; Size = 192 },
  @{ Path = "public/apple-touch-icon.png"; Size = 180 },
  @{ Path = "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"; Size = 1024 }
)

function New-CartiIcon([int]$size, [string]$outPath) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

  $rect = New-Object System.Drawing.Rectangle 0, 0, $size, $size
  $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, ([System.Drawing.Color]::FromArgb(255, 26, 26, 32)), ([System.Drawing.Color]::FromArgb(255, 8, 8, 10)), 50
  $g.FillRectangle($bg, $rect)

  $scale = $size / 64.0
  $g.ScaleTransform([single]$scale, [single]$scale)

  # Soft red glow behind the mark.
  $glow = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(70, 232, 69, 44))
  $g.FillEllipse($glow, -14, -14, 58, 58)
  $glow2 = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(32, 200, 162, 90))
  $g.FillEllipse($glow2, 34, 36, 42, 42)

  # The CARTIFM mark: an angular N with a red bar under it (same as icon.svg).
  $points = [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF 18, 44),
    (New-Object System.Drawing.PointF 18, 20),
    (New-Object System.Drawing.PointF 24, 20),
    (New-Object System.Drawing.PointF 40, 35),
    (New-Object System.Drawing.PointF 40, 20),
    (New-Object System.Drawing.PointF 46, 20),
    (New-Object System.Drawing.PointF 46, 44),
    (New-Object System.Drawing.PointF 40, 44),
    (New-Object System.Drawing.PointF 24, 29),
    (New-Object System.Drawing.PointF 24, 44)
  )
  $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 236, 235, 230))
  $g.FillPolygon($white, $points)
  $red = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 232, 69, 44))
  $g.FillRectangle($red, [single]18, [single]47, [single]28, [single]3)

  $g.Dispose()
  $full = Join-Path $root $outPath
  $dir = Split-Path -Parent $full
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $bmp.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Host "wrote $outPath ($size x $size)"
}

foreach ($t in $targets) { New-CartiIcon -size $t.Size -outPath $t.Path }
