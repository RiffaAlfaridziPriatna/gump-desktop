# Gump Desktop

Desktop-first React Native macOS app for Gump — a photo/album platform.

## Quick Start

```bash
# Install JS dependencies
npm install

# Install native pods (macOS)
cd macos && LANG=en_US.UTF-8 pod install && cd ..

# Terminal 1: Metro bundler
npm run start

# Terminal 2: build and launch macOS app
npm run macos
```

If `pod install` fails fetching Hermes (network/DNS), download the tarball once and retry:

```bash
curl -L -o /tmp/hermes-ios-debug.tar.gz \
  https://repo1.maven.org/maven2/com/facebook/react/react-native-artifacts/0.81.6/react-native-artifacts-0.81.6-hermes-ios-debug.tar.gz
HERMES_ENGINE_TARBALL_PATH=/tmp/hermes-ios-debug.tar.gz pod install
```

## Architecture Decisions

### Desktop-First

This app targets macOS as the primary platform using `react-native-macos` (Microsoft's official fork). It is NOT an Expo app and does NOT use mobile-first navigation patterns.

### Why Not Expo Router

Expo Router requires `react-native-screens` which has no macOS native module. It also forces mobile navigation patterns (stack-based push/pop) that don't suit desktop UX.

### New Architecture Disabled

The New Architecture (Fabric) is disabled on macOS (`RCT_NEW_ARCH_ENABLED=0` in Podfile and `.xcode.env`). With Fabric enabled, codegen registers components from packages like `react-native-screens` that have no macOS native module — `NSClassFromString` returns nil and the app aborts in `RCTThirdPartyComponentsProvider`.

A post-install patch (`macos/scripts/patch_third_party_fabric_components.rb`) filters nil Fabric registrations as a safety net if codegen runs again.

### Navigation

Uses `@react-navigation/stack` (JS-based transitions, no native-stack) with simple auth gating:
- Unauthenticated → AuthNavigator (login screen)
- Authenticated → MainNavigator (home screen)

### State Management

- **DI**: tsyringe with reflect-metadata (babel plugin for decorator emission)
- **Auth state**: Zustand + Immer store wrapped in React Context
- **Token storage**: `@react-native-async-storage/async-storage` (has macOS podspec)

### API

Fetch-based client hitting `https://api.gump.app` with Bearer token auth. Resources: `auth.login`, `auth.getCurrentUser`, `user.getAlbums`.

## Version Matrix

| Package | Version | Notes |
|---------|---------|-------|
| react-native | 0.81.6 | Must match react-native-macos peer dep |
| react-native-macos | 0.81.7 | Latest stable (Apr 2026) |
| react | 19.1.4 | Peer dep of RN-macOS |
| @react-navigation/stack | 7.x | JS stack (NOT native-stack) |
| react-native-gesture-handler | 3.x | Has macOS podspec |
| react-native-safe-area-context | 5.x | Has macOS podspec |
| @react-native-async-storage/async-storage | 3.x | Has macOS podspec |
| zustand | 5.x | Pure JS |
| tsyringe | 4.10.0 | Pure JS |

## Dependency macOS Support

| Dependency | macOS Support | Notes |
|-----------|--------------|-------|
| react-native-macos | Native | The runtime itself |
| react-native-gesture-handler | Native podspec | Required by navigation |
| react-native-safe-area-context | Native podspec | Required by navigation |
| @react-native-async-storage/async-storage | Native podspec | Token storage |
| react-native-screens | NO | Excluded from macOS autolinking |
| zustand | Pure JS | No native deps |
| tsyringe + reflect-metadata | Pure JS | No native deps |
| immer | Pure JS | No native deps |

## Scripts

| Script | Description |
|--------|-------------|
| `npm run start` | Start Metro bundler |
| `npm run macos` | Build and run macOS app |
| `npm run windows` | Build and run Windows app |
| `npm run typecheck` | Run TypeScript compiler check |
| `npm run build:macos` | Release macOS app (prod, `VERSION.macos`) |
| `npm run build:macos:staging` | Release macOS app (staging) |
| `npm run build:macos:distribute` | Developer-ID signed, notarized ZIP with Sparkle (prod; append `-- staging` for staging) |
| `npm run build:macos:appstore` | Archive, validate and upload a production build to App Store Connect |
| `npm run build:windows` | Release Windows zip (prod, `VERSION.windows`) |
| `npm run build:windows:staging` | Release Windows zip (staging) |
| `npm run build:windows:store` | Build and inspect a Microsoft Store upload; no upload or publication |
| `npm run build:windows:store -- --local-test` | Build and inspect a signed test MSIX bundle without Partner Center registration |

App marketing versions are **per platform**: edit `VERSION.macos` or `VERSION.windows` (not a shared `VERSION`). Channel (`prod` / `local` / `staging`) comes from `GUMP_ENV` or the script/env arg.

Release artifacts go to `dist/<env>/<platform>/` (e.g. `dist/prod/macos/`, `dist/staging/windows/`).

### Mac App Store / TestFlight

Run `pod install --project-directory=macos` after pulling the AppStore configuration. Configure the Gump company team (`FWQ2YTUNN4`) in Xcode Settings > Accounts, with signing access and permission to upload the app in App Store Connect. Production `API_BASE_URL` must be provided in `.env` or the environment.

```sh
npm run build:macos:appstore
```

This command accepts only production and creates a release archive with Bundle ID `com.gump.cullyourphotos`. The AppStore configuration excludes Sparkle linkage, its framework/helpers, updater menu, feed settings and sandbox exceptions. ZIP distribution keeps its existing Sparkle updater. No extra dependency is installed by the build command.

The workflow verifies signing, App Sandbox, required resources and absence of Sparkle before uploading. The marketing version comes from `VERSION.macos`; the archive build number defaults to `1` (override with a valid `APP_BUILD_NUMBER` if needed), and Xcode manages the final uploaded build number. Upload is eligible for both TestFlight and App Store submission, rather than internal-only testing. It does not submit App Review or publish the app. Wait for Apple processing before selecting the build in App Store Connect.

For API-key authentication instead of a local Xcode account, configure all three environment variables: `APPLE_API_KEY_PATH` (readable `.p8` file), `APPLE_API_KEY_ID`, and `APPLE_API_ISSUER_ID`. Keep keys outside the repository and do not commit credentials. The account/key needs access to the company app and provisioning/signing operations.

To verify locally without uploading:

```sh
npm run build:macos:appstore -- --archive-only
```

Each run retains its archive, export options and sanitized logs under `dist/prod/macos/appstore/run.*/`; derived data is separate at `build/macos-appstore/`. A failed archive or validation stops before upload. If upload fails, inspect `upload.log`, fix the reported signing/account/version issue and rerun the command; the previous archive/logs remain available. A successful upload still requires Apple processing, so check the final build number/status in App Store Connect before retrying an upload that may already have been accepted.

### Microsoft Store / local MSIX testing

Run these commands from the repository root on Windows, in **Developer PowerShell for Visual Studio 2022+**. Install the React Native Windows prerequisites, C++ tools for the target architecture, Windows SDK (including MakeAppx, SignTool and Windows App Certification Kit), Node and project dependencies first. `dumpbin.exe`, `makeappx.exe`, and, for local testing, `signtool.exe` must be on PATH. Production `API_BASE_URL` comes from `.env` or the environment. Do not set `SKIP_BUNDLING`.

Store builds use Release and `GumpWindowsStore=true`, exclude WinSparkle linkage/DLLs and update controls, and rebuild to avoid reusing direct-distribution binaries. Each architecture package includes its resources; automatic language/scale resource splitting is disabled for this single-language app. The existing ZIP/MSIX commands retain their direct-distribution behavior. Store manifests are generated per run; the checked-in direct-distribution manifest is not overwritten. `VERSION.windows` owns the package version: three or four numeric parts, major greater than zero, each part at most 65535, and fourth part zero.

#### Test before the developer account is verified

Local mode uses test identity `com.gump.cullyourphotos.test`, publisher `CN=GumpLocalTest`, and display name `GUMP - Cull Your Photos (Test)`. Create a non-exportable signing key in your user certificate store once, using normal Developer PowerShell:

```powershell
$cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=GumpLocalTest' -FriendlyName 'Gump MSIX local testing' -CertStoreLocation 'Cert:\CurrentUser\My' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyUsage DigitalSignature -KeyExportPolicy NonExportable -NotAfter (Get-Date).AddMonths(6)
$certificateDirectory = Join-Path $env:LOCALAPPDATA 'GumpBuild'
New-Item -ItemType Directory -Path $certificateDirectory -Force | Out-Null
Export-Certificate -Cert $cert -FilePath (Join-Path $certificateDirectory 'GumpLocalTest.cer') | Out-Null
```

Trust the **public `.cer` only** on the test Windows machine. Open a separate administrator PowerShell session under the same Windows user and run this explicit setup step (the build scripts never modify certificate trust):

```powershell
Import-Certificate -FilePath (Join-Path $env:LOCALAPPDATA 'GumpBuild\GumpLocalTest.cer') -CertStoreLocation 'Cert:\LocalMachine\TrustedPeople'
```

Return to normal Developer PowerShell. Select `x64` for an x64 test machine, or change it to `ARM64` for a Windows ARM test machine; the matching C++ tools must be installed:

```powershell
$cert = Get-ChildItem 'Cert:\CurrentUser\My' -CodeSigningCert | Where-Object { $_.Subject -eq 'CN=GumpLocalTest' } | Sort-Object NotAfter -Descending | Select-Object -First 1
if (!$cert) { throw 'Create the GumpLocalTest signing certificate first.' }
$env:WINDOWS_STORE_CERT_THUMBPRINT = $cert.Thumbprint
$env:WINDOWS_STORE_IDENTITY_FILE = ''
$env:GUMP_ENV = 'prod'
$env:WINDOWS_ARCH = 'x64'
npm run build:windows:store -- --local-test
```

The signing key stays in `CurrentUser\My`; no PFX or password is required. Test artifacts, generated manifest, build configuration, build log and unpacked inspection results remain under a fresh `dist/prod/windows/store/test-*/` directory. The command reports the verified bundle path. No Microsoft developer account is needed for this build or installation. A certificate must be valid, have a private key, allow code signing, and have a subject matching the selected identity's publisher.

Install the bundle from that successful run, including any supplied dependencies for the test architecture:

```powershell
$testRun = Get-ChildItem 'dist\prod\windows\store' -Directory -Filter 'test-*' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$testRun) { throw 'No local test build exists.' }
$testBundles = @(Get-ChildItem (Join-Path $testRun.FullName 'AppPackages') -Recurse -File | Where-Object { $_.Extension -in @('.msixbundle', '.appxbundle') })
if ($testBundles.Count -ne 1) { throw 'Use the bundle path from a successful build run.' }
$installOptions = @{ Path = $testBundles[0].FullName }
$dependencyDirectory = Join-Path $testBundles[0].DirectoryName 'Dependencies'
if (Test-Path -LiteralPath $dependencyDirectory) {
    $dependencies = @(Get-ChildItem $dependencyDirectory -Recurse -File | Where-Object { $_.Extension -in @('.appx', '.msix') -and $_.Directory.Name -in @($env:WINDOWS_ARCH, 'neutral') })
    if ($dependencies.Count -gt 0) { $installOptions.DependencyPath = [string[]]$dependencies.FullName }
}
Add-AppxPackage @installOptions
```

Use the successful run path printed by the build if a newer run failed. Install any missing Windows App SDK/Visual C++ runtime prerequisites indicated by Windows; do not count a package as validated merely because it builds on a developer machine.

Test the installed application on a clean Windows device/VM: launch without Metro, login, import photos from a selected folder/external drive, native analysis, review, Apply Look, export to another writable folder, upload, and reopen persisted albums. Close the application, increase `VERSION.windows`, rebuild with the same identity/certificate and install again to test data-preserving upgrades. Run Windows App Certification Kit against the installed package and retain its report. Artifact inspection does not replace these functional tests or Microsoft certification.

#### Build the final upload after Partner Center is ready

Reserve the product name and open its **Product identity** page. Copy the exact package Name, Publisher and Publisher display name, plus the reserved app display name, into an external JSON file. These values are configuration, not credentials; keep signing private keys outside the repository. This setup prompts for the actual portal values:

```powershell
$identity = [ordered]@{
    name = Read-Host 'Package/Identity/Name from Product identity'
    publisher = Read-Host 'Package/Identity/Publisher (complete CN= value)'
    publisherDisplayName = Read-Host 'Package/Properties/PublisherDisplayName'
    displayName = Read-Host 'Reserved app display name'
}
$identityDirectory = Join-Path $env:LOCALAPPDATA 'GumpBuild'
New-Item -ItemType Directory -Path $identityDirectory -Force | Out-Null
$env:WINDOWS_STORE_IDENTITY_FILE = Join-Path $identityDirectory 'store-identity.json'
$identity | ConvertTo-Json | Set-Content -LiteralPath $env:WINDOWS_STORE_IDENTITY_FILE -Encoding UTF8
$env:GUMP_ENV = 'prod'
$env:WINDOWS_ARCH = 'x64'
npm run build:windows:store
```

For a combined bundle, set `WINDOWS_ARCH=x64,ARM64` with both toolchains installed and test both architectures. The command retains the `.msixupload`/`.appxupload` and companion packages under `dist/prod/windows/store/upload-*/AppPackages/`. It checks identity/version, requested architectures, required runtime declarations, bundle/native resources, and absence of WinSparkle files/imports. Microsoft signs MSIX Store submissions, so final mode builds unsigned and needs no purchased signing certificate. Companion unsigned packages are not the locally signed test artifact.

To test with the eventual official identity before submission, retain `WINDOWS_STORE_IDENTITY_FILE`, configure a local certificate whose Subject exactly matches its publisher, and use `--local-test`. A different Name/Publisher creates a different package family and may use different local data locations: migration from the temporary test identity to Store identity is not implemented or guaranteed.

Before submission, finish clean-machine tests and WACK, prepare Windows screenshots/logos, description, privacy-policy URL and age ratings, and provide reviewer login instructions if needed. Explain `runFullTrust` as required for the native desktop photo workflow. Upload the exact artifact from the successful run to Partner Center manually; building does not upload, submit review, or publish.

References: [local signing and certificate trust](https://learn.microsoft.com/en-us/windows/msix/package/sign-msix-package-guide), [Store readiness](https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist), [package uploads](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/upload-app-packages).

## Project Structure

See `.cursor/rules/project-map.mdc` (folders, layers, naming, state ownership).

## Known Limitations

- Album grid uses mock data (API `getAlbums` is wired but not called yet)
- Forgot Password button is a stub
- No sidebar yet (single-pane v1)
- Window min size set to 900x600 in AppDelegate
- `react-native-screens` is installed (peer dep of navigation) but excluded from macOS autolinking
