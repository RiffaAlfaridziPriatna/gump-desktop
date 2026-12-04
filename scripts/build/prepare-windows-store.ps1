param(
    [Parameter(Mandatory = $true)][string]$Config,
    [Parameter(Mandatory = $true)][string]$Repository
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$settings = Get-Content -LiteralPath $Config -Raw | ConvertFrom-Json
$tools = @('dumpbin.exe', 'makeappx.exe')
if ($settings.localTest) { $tools += 'signtool.exe' }
foreach ($tool in $tools) {
    if (!(Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "$tool is missing. Run in Developer PowerShell with C++ tools and Windows SDK installed."
    }
}
if ($settings.localTest) {
    $cert = Get-Item -LiteralPath "Cert:\CurrentUser\My\$($settings.thumbprint)"
    if (!$cert.HasPrivateKey -or $cert.NotAfter -le (Get-Date) -or $cert.NotBefore -gt (Get-Date)) {
        throw 'The local signing certificate needs a private key and a current validity period.'
    }
    if ($cert.Subject -cne $settings.identity.publisher) {
        throw 'The local certificate Subject must match the manifest publisher exactly.'
    }
    if ($cert.Subject -ceq $cert.Issuer -and
        !(Test-Path -LiteralPath "Cert:\LocalMachine\TrustedPeople\$($settings.thumbprint)")) {
        throw 'Trust the public local test certificate in LocalMachine\TrustedPeople before building. See the README; the build does not change trust.'
    }
    $codeSigningUsage = @($cert.Extensions |
        Where-Object { $_ -is [Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension] } |
        ForEach-Object { $_.EnhancedKeyUsages } |
        Where-Object { $_.Value -eq '1.3.6.1.5.5.7.3.3' })
    if ($codeSigningUsage.Count -eq 0) {
        throw 'The local certificate must allow Code Signing.'
    }
}

$sourceManifest = Join-Path $Repository 'windows\GumpDesktop.Package\Package.appxmanifest'
[xml]$manifest = Get-Content -LiteralPath $sourceManifest -Raw
$manifest.Package.Identity.SetAttribute('Name', $settings.identity.name)
$manifest.Package.Identity.SetAttribute('Publisher', $settings.identity.publisher)
$manifest.Package.Identity.SetAttribute('Version', $settings.version)
$manifest.Package.Properties.DisplayName = $settings.identity.displayName
$manifest.Package.Properties.PublisherDisplayName = $settings.identity.publisherDisplayName
$visual = $manifest.SelectSingleNode("//*[local-name()='VisualElements']")
$visual.SetAttribute('DisplayName', $settings.identity.displayName)
$visual.SetAttribute('Description', $settings.identity.displayName)
$families = @($manifest.Package.Dependencies.TargetDeviceFamily)
foreach ($family in $families) {
    if ($family.Name -ne 'Windows.Desktop') {
        [void]$family.ParentNode.RemoveChild($family)
    } else {
        $family.SetAttribute('MinVersion', '10.0.18362.0')
        $family.SetAttribute('MaxVersionTested', '10.0.22621.0')
    }
}
$runDir = Split-Path -Parent $Config
$manifest.Save((Join-Path $runDir 'Package.appxmanifest'))

$nativeDir = Join-Path $Repository 'windows\GumpDesktop'
[xml]$project = Get-Content -LiteralPath (Join-Path $nativeDir 'GumpDesktop.vcxproj') -Raw
$assets = @()
foreach ($item in $project.SelectNodes("//*[local-name()='None'][*[local-name()='Link']]")) {
    $link = [string]$item.Link
    if ($link -like 'Assets\*') {
        $source = Join-Path $nativeDir $item.Include
        if (!(Test-Path -LiteralPath $source -PathType Leaf) -or (Get-Item -LiteralPath $source).Length -eq 0) {
            throw "Required native asset is missing or empty: $link"
        }
        $assets += $link
    }
}
if ($assets.Count -eq 0) { throw 'No required native assets were found in the app project.' }
$settings | Add-Member -NotePropertyName requiredAssets -NotePropertyValue $assets
$settings | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $Config -Encoding UTF8
Write-Output 'Prepared isolated Store manifest and validated native resource sources.'
