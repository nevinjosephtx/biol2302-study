@echo off
setlocal
title BIOL 2302 Study App
set "BIOL2302_LAUNCHER=%~f0"
powershell.exe -NoLogo -NoProfile -NonInteractive -Command "$source = [IO.File]::ReadAllText($env:BIOL2302_LAUNCHER); $marker = '# POWERSHELL ' + 'START'; & ([ScriptBlock]::Create($source.Substring($source.IndexOf($marker))))"
if errorlevel 1 pause
exit /b
# POWERSHELL START
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetDirectoryName($env:BIOL2302_LAUNCHER)
$address = 'http://127.0.0.1:4173'
$health = 'biol2302-study'

function Open-StudyBrowser {
    $paths = @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    )
    $chrome = $paths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if ($chrome) {
        Start-Process -FilePath $chrome -ArgumentList $address
    } else {
        Start-Process -FilePath $address
    }
}

function Test-StudyServer {
    try {
        $client = New-Object Net.WebClient
        $client.Proxy = $null
        try { return ($client.DownloadString("$address/health") -eq $health) }
        finally { $client.Dispose() }
    } catch {
        return $false
    }
}

function Read-StudyBank {
    $path = Join-Path $root 'BIOL2302_Questions.json.gz'
    $file = [IO.File]::OpenRead($path)
    $gzip = New-Object IO.Compression.GZipStream($file, [IO.Compression.CompressionMode]::Decompress)
    $memory = New-Object IO.MemoryStream
    try {
        $gzip.CopyTo($memory)
        return ,$memory.ToArray()
    } finally {
        $memory.Dispose()
        $gzip.Dispose()
        $file.Dispose()
    }
}

function Send-StudyResponse($stream, $code, $mime, [byte[]]$body, $headOnly, $path) {
    $ident = switch ($code) {
        200 { 'OK' }
        400 { 'Bad Request' }
        404 { 'Not Found' }
        405 { 'Method Not Allowed' }
    }
    $framing = if ($path -eq '/video.html') { "'self'" } else { "'none'" }
    $policy = "default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com; style-src 'self'; img-src 'self' data:; frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com; object-src 'none'; base-uri 'none'; frame-ancestors $framing"
    $headers = @(
        "HTTP/1.1 $code $ident",
        "Content-Type: $mime",
        "Content-Length: $($body.Length)",
        'Connection: close',
        'Cache-Control: no-cache',
        'X-Content-Type-Options: nosniff',
        'Referrer-Policy: strict-origin-when-cross-origin',
        "Content-Security-Policy: $policy",
        '',
        ''
    )
    $data = [Text.Encoding]::ASCII.GetBytes(($headers -join "`r`n"))
    $stream.Write($data, 0, $data.Length)
    if (-not $headOnly -and $body.Length) { $stream.Write($body, 0, $body.Length) }
}

function Invoke-StudyRequest($stream, $routes) {
    $reader = New-Object IO.StreamReader($stream, [Text.Encoding]::ASCII, $false, 1024, $true)
    try {
        $request = $reader.ReadLine()
        if (-not $request -or $request.Length -gt 8192 -or $request -notmatch '^(\S+) (/\S*) HTTP/1\.[01]$') { return }
        $method = $Matches[1]
        $path = ($Matches[2] -split '\?', 2)[0]
        $requestHost = ''
        for ($lineIndex = 0; $lineIndex -lt 100; $lineIndex++) {
            $line = $reader.ReadLine()
            if (-not $line) { break }
            if ($line.Length -gt 8192) { return }
            if ($line -match '^Host:\s*(\S+)\s*$') { $requestHost = $Matches[1] }
        }
        if ($lineIndex -eq 100) { return }
        $headOnly = $method -eq 'HEAD'
        if ($requestHost -notin @('127.0.0.1:4173', 'localhost:4173')) {
            Send-StudyResponse $stream 400 'text/plain' @() $headOnly $path
        } elseif ($method -notin @('GET', 'HEAD')) {
            Send-StudyResponse $stream 405 'text/plain' @() $headOnly $path
        } elseif (-not $routes.ContainsKey($path)) {
            Send-StudyResponse $stream 404 'text/plain' @() $headOnly $path
        } else {
            $route = $routes[$path]
            Send-StudyResponse $stream 200 $route.Mime $route.Body $headOnly $path
        }
    } finally {
        $reader.Dispose()
    }
}

try {
    if (Test-StudyServer) {
        Open-StudyBrowser
        exit 0
    }
    $scriptType = 'text/javascript; charset=utf-8'
    $htmlType = 'text/html; charset=utf-8'
    $manifest = @{
        '/' = @('index.html', $htmlType)
        '/styles.css' = @('styles.css', 'text/css; charset=utf-8')
        '/app.mjs' = @('app.mjs', $scriptType)
        '/study.mjs' = @('study.mjs', $scriptType)
        '/player.mjs' = @('player.mjs', $scriptType)
        '/youtube.mjs' = @('youtube.mjs', $scriptType)
        '/video.html' = @('video.html', $htmlType)
        '/video.mjs' = @('video.mjs', $scriptType)
    }
    $routes = @{}
    foreach ($url in $manifest.Keys) {
        $path, $mime = $manifest[$url]
        $routes[$url] = @{Body = [IO.File]::ReadAllBytes((Join-Path $root $path)); Mime = $mime}
    }
    $routes['/health'] = @{Body = [Text.Encoding]::ASCII.GetBytes($health); Mime = 'text/plain'}
    $routes['/questions.json'] = @{Body = (Read-StudyBank); Mime = 'application/json; charset=utf-8'}
    $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 4173)
    $listener.Start()
    Write-Host "BIOL 2302 Study App is running at $address"
    Write-Host 'Keep this window open while studying. Close it to stop the app.'
    Open-StudyBrowser
    try {
        while ($true) {
            $connection = $listener.AcceptTcpClient()
            try {
                $connection.ReceiveTimeout = 900
                $connection.SendTimeout = 5000
                Invoke-StudyRequest ($connection.GetStream()) $routes
            } catch [IO.IOException] {
                # A browser can disconnect or abandon a preconnected socket.
            } finally {
                $connection.Close()
            }
        }
    } finally {
        $listener.Stop()
    }
} catch {
    Write-Host ''
    Write-Host 'The Study App could not start. Extract the full ZIP first and make sure port 4173 is available.'
    Write-Host $_.Exception.Message
    exit 1
}
