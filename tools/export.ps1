# Export every slide of the 5 A&P II decks to PNG and dump slide text (read-only, no changes to the decks).
$ErrorActionPreference = 'Stop'
$decks = [ordered]@{
  'IM' = 'C:\Users\nevin\Downloads\AP II Immune System (1).pptx'
  'RS' = 'C:\Users\nevin\Downloads\AP II Respiratory system 1 and 2.pptx'
  'DG' = 'C:\Users\nevin\Downloads\AP II Digestive system-1.pptx'
  'UR' = 'C:\Users\nevin\Downloads\AP II Urinary system.pptx'
  'RP' = 'C:\Users\nevin\Downloads\AP II Reproductive system intro.pptx'
}
$out = 'C:\Users\nevin\projects\biol2302-work\png'
$ppt = New-Object -ComObject PowerPoint.Application
try {
  foreach ($k in $decks.Keys) {
    $dir = Join-Path $out $k
    New-Item -ItemType Directory -Force $dir | Out-Null
    $pres = $ppt.Presentations.Open($decks[$k], $true, $false, $false)   # ReadOnly, Untitled=false, WithWindow=false
    $sw = $pres.PageSetup.SlideWidth; $sh0 = $pres.PageSetup.SlideHeight
    $PW = 1280; $PH = [int]([math]::Round(1280 * $sh0 / $sw))
    $texts = @()
    foreach ($s in $pres.Slides) {
      $n = $s.SlideIndex
      $s.Export((Join-Path $dir ("{0:D3}.png" -f $n)), "PNG", $PW, $PH)
      $parts = @()
      foreach ($sh in $s.Shapes) {
        try { if ($sh.HasTextFrame -and $sh.TextFrame.HasText) { $parts += $sh.TextFrame.TextRange.Text } } catch {}
        try { if ($sh.HasTable) { foreach ($r in $sh.Table.Rows) { foreach ($c in $r.Cells) { $parts += $c.Shape.TextFrame.TextRange.Text } } } } catch {}
      }
      $notes = ''
      try { $notes = $s.NotesPage.Shapes.Placeholders(2).TextFrame.TextRange.Text } catch {}
      $texts += [pscustomobject]@{ n = $n; text = ($parts -join ' | '); notes = $notes; hidden = [bool]$s.SlideShowTransition.Hidden }
    }
    $texts | ConvertTo-Json -Depth 3 | Out-File -Encoding utf8 (Join-Path $out "$k.json")
    "$k : $($pres.Slides.Count) slides  ${PW}x${PH}"
    $pres.Close()
  }
} finally { $ppt.Quit() }
