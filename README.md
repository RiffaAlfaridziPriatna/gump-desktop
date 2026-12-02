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

## Project Structure

See `.cursor/rules/project-map.mdc` (folders, layers, naming, state ownership).

## Known Limitations

- Album grid uses mock data (API `getAlbums` is wired but not called yet)
- Forgot Password button is a stub
- No sidebar yet (single-pane v1)
- Window min size set to 900x600 in AppDelegate
- `react-native-screens` is installed (peer dep of navigation) but excluded from macOS autolinking
