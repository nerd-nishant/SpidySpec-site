<#
.SYNOPSIS
  SpidySpec Local Hardware Scanner (Read-Only, Loopback-Only)
  Reads CPU, GPU(s), RAM, Free Disk, and Windows version via CIM/WMI so SpidySpec
  can detect exact PC/laptop specs even when browser privacy shields mask WebGL/CPU.
  Binds ONLY to 127.0.0.1:47821 and auto-exits after 5 minutes.
#>
param(
  [int]$Port = 47821,
  [int]$TimeoutSeconds = 300
)

$ErrorActionPreference = 'Stop'

function Get-SpidySpecHardware {
  $cpuObj = Get-CimInstance -ClassName Win32_Processor
  $cpuName = (($cpuObj | Select-Object -First 1 -ExpandProperty Name) -replace '\s+', ' ').Trim()
  $threads = [int](($cpuObj | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum)
  if ($threads -lt 1) { $threads = [Environment]::ProcessorCount }

  $gpus = @(
    Get-CimInstance -ClassName Win32_VideoController |
      ForEach-Object { if ($_.Name) { ($_.Name -replace '\s+', ' ').Trim() } } |
      Where-Object { $_ }
  )

  $totalBytes = (Get-CimInstance -ClassName Win32_ComputerSystem | Select-Object -First 1 -ExpandProperty TotalPhysicalMemory)
  $ramGB = [int][Math]::Max(2, [Math]::Round($totalBytes / 1GB))

  $sysDrive = if ($env:SystemDrive) { $env:SystemDrive.TrimEnd(':') } else { 'C' }
  $driveInfo = Get-PSDrive -Name $sysDrive -ErrorAction SilentlyContinue
  $freeStorageGB = if ($driveInfo -and $null -ne $driveInfo.Free) {
    [int][Math]::Max(1, [Math]::Round($driveInfo.Free / 1GB))
  } else {
    $null
  }

  $build = [Environment]::OSVersion.Version.Build
  $ver = [Environment]::OSVersion.Version
  $osLabel = if ($build -ge 22000) {
    'Windows 11'
  } elseif ($ver.Major -eq 10) {
    'Windows 10'
  } elseif ($ver.Major -eq 6 -and $ver.Minor -eq 3) {
    'Windows 8.1'
  } elseif ($ver.Major -eq 6 -and $ver.Minor -eq 1) {
    'Windows 7'
  } else {
    'Windows 10'
  }

  return [ordered]@{
    cpuRaw        = $cpuName
    gpusRaw       = @($gpus)
    threads       = $threads
    ramGB         = $ramGB
    freeStorageGB = $freeStorageGB
    os            = $osLabel
  }
}

$hw = Get-SpidySpecHardware
$jsonPayload = $hw | ConvertTo-Json -Compress

Write-Host ''
Write-Host '=== SPIDYSPEC LOCAL HARDWARE SCANNER ===' -ForegroundColor Cyan
Write-Host ("CPU     : {0} ({1} threads)" -f $hw.cpuRaw, $hw.threads)
Write-Host ("GPU(s)  : {0}" -f ($hw.gpusRaw -join ', '))
Write-Host ("Memory  : {0} GB RAM | Free Disk: {1} GB | OS: {2}" -f $hw.ramGB, $hw.freeStorageGB, $hw.os)
Write-Host ''
Write-Host ("Listening on http://127.0.0.1:{0}/hardware (loopback-only, auto-closes in {1}s)..." -f $Port, $TimeoutSeconds) -ForegroundColor Green
Write-Host 'Go back to SpidySpec in your browser and click "Auto-Detect GPU" / "Scan Local Helper".' -ForegroundColor Yellow
Write-Host ''
Write-Host 'If your browser blocks localhost access, copy this line and paste it into "Paste Scan JSON" in Set Up My Device:' -ForegroundColor Gray
Write-Host $jsonPayload -ForegroundColor White
Write-Host ''

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
try {
  $listener.Start()
} catch {
  Write-Host ("Port {0} is already in use. Close any previous scanner window or paste the JSON above directly." -f $Port) -ForegroundColor Red
  exit 1
}

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)

try {
  while ((Get-Date) -lt $deadline) {
    if (-not $listener.Pending()) {
      Start-Sleep -Milliseconds 100
      continue
    }

    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 1500
      $client.SendTimeout = 1500
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)

      $requestLine = $reader.ReadLine()
      if ([string]::IsNullOrWhiteSpace($requestLine)) { continue }

      $parts = $requestLine.Split(' ')
      $method = if ($parts.Length -ge 1) { $parts[0].ToUpperInvariant() } else { '' }
      $reqPath = if ($parts.Length -ge 2) { $parts[1].Split('?')[0] } else { '/' }

      $origin = ''
      while ($true) {
        $headerLine = $reader.ReadLine()
        if ($null -eq $headerLine -or $headerLine -eq '') { break }
        if ($headerLine -match '^(?i)Origin:\s*(.+)$') {
          $origin = $Matches[1].Trim()
        }
      }

      $allowedOrigin = ''
      if ($origin -match '^https://[^\s]+$' -or $origin -match '^http://(localhost|127\.0\.0\.1)(:\d+)?$') {
        $allowedOrigin = $origin
      }

      $corsHeaders = ""
      if ($allowedOrigin) {
        $corsHeaders = "Access-Control-Allow-Origin: $allowedOrigin`r`nVary: Origin`r`nAccess-Control-Allow-Private-Network: true`r`nAccess-Control-Allow-Methods: GET, OPTIONS`r`nAccess-Control-Allow-Headers: Content-Type, Access-Control-Request-Private-Network`r`nAccess-Control-Max-Age: 600`r`n"
      }

      if ($method -eq 'OPTIONS') {
        $resp = "HTTP/1.1 204 No Content`r`n${corsHeaders}Connection: close`r`n`r`n"
        $bytes = [System.Text.Encoding]::ASCII.GetBytes($resp)
        $stream.Write($bytes, 0, $bytes.Length)
      } elseif ($method -eq 'GET' -and ($reqPath -eq '/hardware' -or $reqPath -eq '/')) {
        $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($jsonPayload)
        $respHead = "HTTP/1.1 200 OK`r`nContent-Type: application/json; charset=utf-8`r`nContent-Length: $($bodyBytes.Length)`r`nCache-Control: no-store`r`nX-Content-Type-Options: nosniff`r`n${corsHeaders}Connection: close`r`n`r`n"
        $headBytes = [System.Text.Encoding]::ASCII.GetBytes($respHead)
        $stream.Write($headBytes, 0, $headBytes.Length)
        $stream.Write($bodyBytes, 0, $bodyBytes.Length)
      } else {
        $errBody = '{"error":"Not found"}'
        $errBytes = [System.Text.Encoding]::UTF8.GetBytes($errBody)
        $respHead = "HTTP/1.1 404 Not Found`r`nContent-Type: application/json`r`nContent-Length: $($errBytes.Length)`r`n${corsHeaders}Connection: close`r`n`r`n"
        $headBytes = [System.Text.Encoding]::ASCII.GetBytes($respHead)
        $stream.Write($headBytes, 0, $headBytes.Length)
        $stream.Write($errBytes, 0, $errBytes.Length)
      }
      $stream.Flush()
    } catch {
      # Ignore aborted/speculative client socket
    } finally {
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
