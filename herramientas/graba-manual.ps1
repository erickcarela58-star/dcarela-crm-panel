# Graba la voz del manual con una voz en español ya instalada en Windows. No usa internet.
# Uso: powershell -File herramientas/graba-manual.ps1 -Textos textos.json -Salida carpeta [-Voz Laura] [-Ritmo 1.05]
param([Parameter(Mandatory)][string]$Textos, [Parameter(Mandatory)][string]$Salida, [string]$Voz = 'Laura', [double]$Ritmo = 1.05)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-Operacion($op, [Type]$tipo) { $t = $asTask.MakeGenericMethod($tipo).Invoke($null, @($op)); $t.Wait(); $t.Result }
$s = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$elegida = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Language -like 'es*' -and $_.DisplayName -like "*$Voz*" } | Select-Object -First 1
if (-not $elegida) { throw "No esta instalada la voz $Voz en espanol." }
$s.Voice = $elegida; $s.Options.SpeakingRate = $Ritmo; $s.Options.AppendedSilence = 'Min'
New-Item -ItemType Directory -Force $Salida | Out-Null
foreach ($p in (Get-Content -Raw -Encoding UTF8 $Textos | ConvertFrom-Json)) {
  $st = Wait-Operacion ($s.SynthesizeTextToStreamAsync($p.texto)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $r = New-Object Windows.Storage.Streams.DataReader($st.GetInputStreamAt(0))
  [void](Wait-Operacion ($r.LoadAsync([uint32]$st.Size)) ([uint32]))
  $b = New-Object byte[] $st.Size; $r.ReadBytes($b)
  [IO.File]::WriteAllBytes((Join-Path (Resolve-Path $Salida) ($p.id + '.wav')), $b)
}
