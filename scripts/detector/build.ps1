$ErrorActionPreference = 'Stop'
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
  throw "C# compiler not found at $csc"
}

New-Item -ItemType Directory -Force -Path 'public' | Out-Null
& $csc /nologo /target:exe /optimize+ /platform:anycpu /reference:System.Management.dll /out:public\SpidySpec-Detector.exe scripts\detector\SpidySpecDetector.cs
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Get-Item public\SpidySpec-Detector.exe | Select-Object Name, Length
