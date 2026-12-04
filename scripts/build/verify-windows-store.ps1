param(
    [Parameter(Mandatory = $true)][string]$Config,
    [Parameter(Mandatory = $true)][string]$Artifact
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Find-SdkTool([string]$Name) {
    $command = Get-Command $Name -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    $kitRoot = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
    $tool = Get-ChildItem -LiteralPath $kitRoot -Directory |
        Sort-Object Name -Descending |
        ForEach-Object { Join-Path $_.FullName "x64\$Name" } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
        Select-Object -First 1
    if (!$tool) { throw "Windows SDK tool $Name was not found. Use Developer PowerShell with Windows SDK installed." }
    return $tool
}

function Run-Native([string]$Tool, [string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Package verification tool failed: $(Split-Path -Leaf $Tool)" }
}

function Require-File([string]$File) {
    if (!(Test-Path -LiteralPath $File -PathType Leaf) -or (Get-Item -LiteralPath $File).Length -eq 0) {
        throw "Package is missing a required nonempty file: $File"
    }
}

$settings = Get-Content -LiteralPath $Config -Raw | ConvertFrom-Json
$makeappx = Find-SdkTool 'makeappx.exe'
$signtool = if ($settings.localTest) { Find-SdkTool 'signtool.exe' } else { $null }
$dumpbin = (Get-Command dumpbin.exe -ErrorAction Stop).Source
$work = Join-Path (Split-Path -Parent $Config) 'verified-package'
if (Test-Path -LiteralPath $work) { throw 'Verification directory already exists; use a fresh build run.' }
[void](New-Item -ItemType Directory -Path $work)

$bundle = $Artifact
if ([IO.Path]::GetExtension($Artifact) -in @('.msixupload', '.appxupload')) {
    $uploadDir = Join-Path $work 'upload'
    [IO.Compression.ZipFile]::ExtractToDirectory($Artifact, $uploadDir)
    $bundles = @(Get-ChildItem -LiteralPath $uploadDir -File |
        Where-Object { $_.Extension -in @('.msixbundle', '.appxbundle') })
    if ($bundles.Count -ne 1) { throw 'Store upload must contain exactly one application bundle.' }
    $bundle = $bundles[0].FullName
}
if ($settings.localTest) {
    Run-Native $signtool @('verify', '/pa', '/all', $bundle)
    $signature = Get-AuthenticodeSignature -LiteralPath $bundle
    if (!$signature.SignerCertificate -or $signature.SignerCertificate.Thumbprint -ne $settings.thumbprint) {
        throw 'Local bundle was not signed by the configured test certificate.'
    }
}
$bundleDir = Join-Path $work 'bundle'
Run-Native $makeappx @('unbundle', '/p', $bundle, '/d', $bundleDir)
[xml]$bundleManifest = Get-Content -LiteralPath (Join-Path $bundleDir 'AppxMetadata\AppxBundleManifest.xml') -Raw
foreach ($key in @('Name', 'Publisher', 'Version')) {
    $expected = if ($key -eq 'Version') { $settings.version } else { $settings.identity.($key.ToLowerInvariant()) }
    if ($bundleManifest.Bundle.Identity.GetAttribute($key) -cne $expected) {
        throw "Bundle $key does not match the build configuration."
    }
}
$packages = @($bundleManifest.Bundle.Packages.Package | Where-Object { $_.Type -eq 'application' })
$actualArchs = @($packages | ForEach-Object { $_.Architecture.ToLowerInvariant() } | Sort-Object)
$expectedArchs = @($settings.archs | ForEach-Object { $_.ToLowerInvariant() } | Sort-Object)
if (($actualArchs -join ',') -cne ($expectedArchs -join ',')) {
    throw 'Bundle architectures do not match WINDOWS_ARCH.'
}
foreach ($package in $packages) {
    $packageFile = Join-Path $bundleDir $package.FileName
    $packageDir = Join-Path $work $package.Architecture
    Run-Native $makeappx @('unpack', '/p', $packageFile, '/d', $packageDir)
    [xml]$manifest = Get-Content -LiteralPath (Join-Path $packageDir 'AppxManifest.xml') -Raw
    foreach ($key in @('Name', 'Publisher', 'Version')) {
        $expected = if ($key -eq 'Version') { $settings.version } else { $settings.identity.($key.ToLowerInvariant()) }
        if ($manifest.Package.Identity.GetAttribute($key) -cne $expected) {
            throw "Application package $key does not match the build configuration."
        }
    }
    if ($manifest.Package.Properties.PublisherDisplayName -cne $settings.identity.publisherDisplayName -or
        $manifest.Package.Properties.DisplayName -cne $settings.identity.displayName) {
        throw 'Packaged display names do not match the configured Store identity.'
    }
    $families = @($manifest.Package.Dependencies.TargetDeviceFamily)
    if ($families.Count -ne 1 -or $families[0].Name -ne 'Windows.Desktop') {
        throw 'Store package must target Windows.Desktop only.'
    }
    $capabilities = @($manifest.Package.Capabilities.SelectNodes('*') | ForEach-Object { $_.GetAttribute('Name') })
    if ('runFullTrust' -notin $capabilities -or 'internetClient' -notin $capabilities) {
        throw 'Required desktop/network capabilities are missing.'
    }
    $applications = @($manifest.Package.Applications.Application)
    if ($applications.Count -ne 1) { throw 'Expected exactly one desktop application.' }
    $exe = Join-Path $packageDir $applications[0].Executable
    Require-File $exe
    $visualElements = $applications[0].SelectSingleNode("*[local-name()='VisualElements']")
    if (!$visualElements -or $visualElements.GetAttribute('DisplayName') -cne $settings.identity.displayName) {
        throw 'Application visual display name does not match the configured identity.'
    }
    $logos = @($visualElements.GetAttribute('Square150x150Logo'),
        $visualElements.GetAttribute('Square44x44Logo'), [string]$manifest.Package.Properties.Logo)
    foreach ($logo in $logos) {
        if (!$logo) { throw 'Package logo declaration is empty.' }
        $logoPath = Join-Path $packageDir $logo
        $logoDirectory = Split-Path -Parent $logoPath
        $stem = [IO.Path]::GetFileNameWithoutExtension($logoPath)
        $logoFiles = @(Get-ChildItem -LiteralPath $logoDirectory -File | Where-Object {
            $_.Extension -eq '.png' -and ($_.BaseName -eq $stem -or $_.BaseName.StartsWith("$stem."))
        })
        if ($logoFiles.Count -eq 0) { throw "Package logo resource is missing: $logo" }
        foreach ($match in $logoFiles) {
            $bytes = [IO.File]::ReadAllBytes($match.FullName)
            if ($bytes.Length -lt 8 -or [BitConverter]::ToString($bytes, 0, 8) -ne '89-50-4E-47-0D-0A-1A-0A') {
                throw 'Package logo is not a valid PNG file.'
            }
        }
    }
    $appDir = Split-Path -Parent $exe
    $required = @('Bundle\index.windows.bundle', 'RNSVG.dll', 'ReactNativeAsyncStorage.dll',
        'ReactNativeTurboSqlite.dll', 'Microsoft.ReactNative.dll', 'onnxruntime.dll',
        'Microsoft.WindowsAppRuntime.Bootstrap.dll') + @($settings.requiredAssets)
    foreach ($relative in $required) { Require-File (Join-Path $appDir $relative) }
    $runtime = @($manifest.Package.Dependencies.PackageDependency | Where-Object { $_.Name -like 'Microsoft.WindowsAppRuntime.*' })
    if ($runtime.Count -eq 0) { throw 'Windows App SDK framework dependency is missing from the manifest.' }
    $vclibs = @($manifest.Package.Dependencies.PackageDependency | Where-Object { $_.Name -like 'Microsoft.VCLibs.*' })
    if ($vclibs.Count -eq 0) { throw 'Visual C++ framework dependency is missing from the manifest.' }
    $files = @(Get-ChildItem -LiteralPath $packageDir -File -Recurse)
    foreach ($file in $files) {
        if ($file.Name -match '(?i)winsparkle|appcast') { throw 'Direct updater payload remains in the Store package.' }
        if ($file.Extension -in @('.exe', '.dll')) {
            $imports = & $dumpbin '/imports' $file.FullName 2>&1
            if ($LASTEXITCODE -ne 0) { throw "Cannot inspect PE imports: $($file.Name)" }
            if (($imports -join "`n") -match '(?i)winsparkle') { throw 'Store package still imports WinSparkle.' }
        }
    }
    Write-Output "Verified $($package.Architecture): identity, resources, runtime declarations and updater exclusion."
}
Write-Output 'Artifact inspection passed. This does not replace installation, functional testing or Store certification.'
