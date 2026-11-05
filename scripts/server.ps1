param([ValidateRange(1024,65535)][int]$Port = 8765, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$rootPath = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\public'))
$listener = New-Object System.Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $Port)
$utf8 = New-Object System.Text.UTF8Encoding($false)
$mimeTypes = @{'.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.mjs'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.svg'='image/svg+xml'; '.txt'='text/plain; charset=utf-8'; '.json'='application/json; charset=utf-8'}
try {
    $listener.Start()
    Write-Host "DevBench is ready: http://127.0.0.1:$Port" -ForegroundColor Green
    Write-Host 'Keep this window open. Press Ctrl+C to stop.'
    if (-not $NoBrowser) { Start-Process "http://127.0.0.1:$Port" }
    while ($true) {
        if (-not $listener.Pending()) { Start-Sleep -Milliseconds 80; continue }
        $client = $listener.AcceptTcpClient()
        $stream = $null
        try {
            $client.ReceiveTimeout = 3000
            $client.SendTimeout = 5000
            $stream = $client.GetStream()
            $reader = New-Object IO.StreamReader($stream, [Text.Encoding]::ASCII, $false, 1024, $true)
            $line = $reader.ReadLine()
            if ([string]::IsNullOrWhiteSpace($line)) { continue }
            $parts = $line.Split(' ')
            $headerBytes = $line.Length
            do {
                $header = $reader.ReadLine()
                if ($null -eq $header) { throw 'Incomplete request' }
                $headerBytes += $header.Length
                if ($headerBytes -gt 16384) { throw 'Headers too large' }
            } while ($header.Length -gt 0)
            $status = '200 OK'
            $type = 'text/plain; charset=utf-8'
            $body = $utf8.GetBytes('Not found')
            if ($parts.Length -ne 3 -or $parts[0] -notin @('GET','HEAD')) {
                $status = '405 Method Not Allowed'
                $body = $utf8.GetBytes('Only GET and HEAD are supported')
            } else {
                $requestPath = [Uri]::UnescapeDataString(($parts[1] -split '\?')[0])
                if ($requestPath -eq '/') { $requestPath = '/index.html' }
                $relativePath = $requestPath.TrimStart('/').Replace('/', [IO.Path]::DirectorySeparatorChar)
                $fullPath = [IO.Path]::GetFullPath((Join-Path $rootPath $relativePath))
                if (-not $fullPath.StartsWith($rootPath + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
                    $status = '403 Forbidden'; $body = $utf8.GetBytes('Forbidden')
                } elseif (-not [IO.File]::Exists($fullPath)) {
                    $status = '404 Not Found'
                } else {
                    $body = [IO.File]::ReadAllBytes($fullPath)
                    $ext = [IO.Path]::GetExtension($fullPath).ToLowerInvariant()
                    $type = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
                }
            }
            $headers = "HTTP/1.1 $status`r`nContent-Type: $type`r`nContent-Length: $($body.Length)`r`nConnection: close`r`nCache-Control: no-store`r`nX-Content-Type-Options: nosniff`r`nContent-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`r`n`r`n"
            $head = [Text.Encoding]::ASCII.GetBytes($headers)
            $stream.Write($head, 0, $head.Length)
            if ($parts[0] -ne 'HEAD') { $stream.Write($body, 0, $body.Length) }
            $stream.Flush()
        } catch { Write-Verbose $_.Exception.Message }
        finally {
            if ($null -ne $stream) { $stream.Dispose() }
            $client.Close()
        }
    }
} catch {
    Write-Host "Cannot start DevBench on port ${Port}: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host 'Try: start-windows.bat -Port 8766'
    exit 1
} finally { $listener.Stop() }
