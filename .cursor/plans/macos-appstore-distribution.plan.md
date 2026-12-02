---
name: macos-appstore-distribution
overview: One production-only command to archive and upload Gump to App Store Connect, excluding Sparkle from store artifacts while preserving direct ZIP distribution.
approved: false
todos:
  - id: s1a
    content: Isolate native App Store configuration and exclude Sparkle
    status: completed
  - id: s1b
    content: Add production archive and upload command with validation
    status: completed
  - id: s1c
    content: Verify distribution boundaries and document setup
    status: completed
isProject: false
---

# macOS App Store distribution

Source: User decisions in this chat (production only; one build-and-upload command; Sparkle retained for direct distribution); `.cursor/rules/project-map.mdc`; `README.md`; `package.json`; `scripts/build.sh`; `scripts/build/common.sh`; `scripts/build/macos.sh`; `macos/Podfile`; `macos/GumpDesktop.xcodeproj/project.pbxproj`; `macos/GumpDesktop-macOS/GumpUpdateController.mm`.

Apple references:
- https://developer.apple.com/app-store/review/guidelines/#hardware-compatibility (2.4.5(vii), store updates)
- https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases/
- Local Xcode 27.2 `xcodebuild -help`: app-store-connect export method, upload destination, manageAppVersionAndBuildNumber.

## How to run

- Every UI slice needs its `Design:` line (/design-prompt) before it can start.
- Set `approved: true` in the frontmatter after review.
- Next pending group: `/run-group-prompt macos-appstore-distribution` (or `/run-group-prompt` alone to follow the roadmap).
- One slice by hand: `/slice-prompt <id>`, then commit.
- A whole version: `/run-version-prompt <version>` builds every group on `release/<version>` and merges each one after a clean Gate R.
- A group run by hand: read the Gate R report, merge the branch or run `/fix-prompt`.

Task-specific overrides: planning only until user approval; execute in this session sequentially. No commits, pushes, merges, Gate R, full suite, actual upload, review submission or publication are authorized by this planning request. The example commands above do not authorize those actions. Only the user changes the approval flag; explicit chat approval authorizes implementation without another confirmation.

## Done

- Confirmed Bundle ID `com.gump.cullyourphotos`, Team ID `FWQ2YTUNN4`.
- Existing `distribute` builds, Developer-ID signs, notarizes and packages ZIPs.
- Existing environment selection defaults to prod; staging uses the third positional argument.
- Sparkle Pod, native updater and metadata currently exist independently of store distribution.
- Existing native build passes APP_VERSION as CURRENT_PROJECT_VERSION; APP_BUILD_NUMBER is not consumed there.
- Existing sandbox entitlement file already enables sandbox, selected-file access and network client, but includes Sparkle exceptions.
- Existing unrelated `.claude/settings.json` modification must be preserved.

## Execution waves

| Group | Wave | Slices | Parallel? | Waits for | Merge order / shared-touch |
|-------|------|--------|-----------|-----------|----------------------------|
| Distribution | W1 | s1a | no | approval | native configuration |
| Distribution | W2 | s1b | no | s1a verified | package.json, build dispatcher |
| Distribution | W3 | s1c | no | s1b verified | verification and README |

No worktree/merge workflow is needed unless separately requested. Waves here express sequential implementation dependencies.

## Distribution group (user requirements)

### s1a. Isolate native store artifacts [W1, sequential]

- **Risk:** high.
- **Role:** integration-engineer.
- **Model:** opus (plan metadata; no agent delegation requested).
- **Depends on:** none.
- **Parallel:** no, establishes the native distribution boundary.
- **Shared-touch:** Xcode project and CocoaPods configuration.
- **Scope:** Introduce an `AppStore` release configuration (proposed) alongside existing Debug/Release. Update `macos/GumpDesktop.xcodeproj/project.pbxproj`, `macos/Podfile`, generated `macos/Podfile.lock` if changed, `macos/GumpDesktop-macOS/GumpUpdateController.mm`; add store-specific Info.plist and entitlement files under the existing native app bucket. CocoaPods maps AppStore to release settings and scopes Sparkle to existing direct-distribution configurations. Exclude Sparkle-dependent implementation at compile time for AppStore while retaining a compatible bootstrap entry point. Use a store plist with no Sparkle SU* metadata, Photography LSApplicationCategoryType (required Mac App Store category metadata), and entitlements without Sparkle mach-lookup exceptions.
- **Rules:** Env remains prod; distribution configuration determines the updater. No new dependency, Bundle ID or Team ID. Do not edit generated Pods files by hand. Store archive must not link/embed Sparkle.framework or its helper/XPC binaries. No runtime-only updater toggle as a substitute for package isolation. Do not alter existing ZIP updater behavior.
- **Mirror:** Current Release configuration, Podfile patterns and GumpUpdateController bootstrap.
- **Acceptance:**
  - [ ] AppStore configuration is release-equivalent for JS bundling and native optimizations.
  - [ ] AppStore links without Sparkle and without unresolved updater symbols.
  - [ ] Store plist and entitlements contain no Sparkle settings/exceptions.
  - [ ] Direct Release continues linking and enabling Sparkle for prod.
  - [ ] File import, local analysis, review, export and backend access retain required entitlements.
- **Out of scope:** product UI redesign, Windows, payment flows, unrelated existing compliance concerns.
- **Gate:** none; focused review is part of s1c, no named Gate R run.

### s1b. One production archive-and-upload command [W2, sequential]

- **Risk:** high.
- **Role:** integration-engineer.
- **Model:** opus (plan metadata; no agent delegation requested).
- **Depends on:** s1a.
- **Parallel:** no, consumes the verified native configuration.
- **Shared-touch:** `package.json`, `scripts/build.sh`.
- **Scope:** Add `npm run build:macos:appstore` (proposed), dispatched to a focused script in existing `scripts/build/` and using existing `common.sh` environment/version patterns. Only adjust existing macos build dispatcher where necessary; do not expand the already oversized macos.sh with the entire new workflow. Add store export options under the existing scripts bucket if a separate plist is needed. Keep store artifacts/logs under `dist/prod/macos/appstore/` and store derived data separate from direct builds.
- **Rules:** Reject staging/local arguments and conflicting GUMP_ENV before sourcing files or building; require production API_BASE_URL. Use VERSION.macos for marketing version. Validate archive CFBundleVersion format and let Xcode manage upload build numbers through manageAppVersionAndBuildNumber=true; record the resolved upload build metadata when available, do not claim an unverified final number. Preflight Xcode, Pods, team/account signing access, and production configuration before long build work. Support configured local Xcode authentication, optionally the existing APPLE_API_KEY_PATH/ID/ISSUER variables without logging their values or reading secrets into chat. Authentication/provisioning failure stops with actionable errors.
- **Rules:** Run xcodebuild archive with AppStore configuration, validate artifact identity/resources/entitlements and absence of Sparkle, then use xcodebuild -exportArchive with method=app-store-connect and destination=upload. Do not set testFlightInternalTestingOnly=true; successful build must remain eligible for App Store submission. No notarytool or Developer-ID re-sign stage for this path. On archive/validation failure do not upload. Upload failure returns nonzero and retains archive/logs. Successful upload reports Apple processing remains pending; it does not submit review or release the app.
- **Mirror:** Existing build.sh dispatch, common.sh env/version loading, macos.sh build logging and resource verification.
- **Acceptance:**
  - [ ] One production command performs archive, validation and upload in that order.
  - [ ] Existing ZIP commands and staging behavior are unchanged.
  - [ ] Store upload does not mutate source version files or expose credentials.
  - [ ] Preflight errors happen before archive; failed validation prevents upload.
  - [ ] Production archive uses correct Bundle ID, team and API configuration.
  - [ ] Existing-version rebuilds use Xcode upload build-number management.
  - [ ] Completion means uploaded for processing, not TestFlight-ready or published.
- **Out of scope:** automated tester invitations, polling Apple to publication, automatic App Review submission, CI workflows, website release publishing.
- **Gate:** none; focused security review of credential handling in s1c.

### s1c. Verify and document the two channels [W3, sequential]

- **Risk:** normal.
- **Role:** integration-engineer.
- **Model:** sonnet (plan metadata; no agent delegation requested).
- **Depends on:** s1b.
- **Parallel:** no, validates both completed slices.
- **Scope:** Update `README.md` with production command, local Xcode/account prerequisites, artifact/log locations, failure recovery and differences from ZIP distribution. Add focused build-script boundary checks in the existing script/testing bucket without real network calls, credentials or actual uploads. Update this plan at each stop point.
- **Rules:** Use project-map slice verification, not inherited pnpm/vitest commands from other stacks. No full suite, wave/sprint or Gate R unless named. For shell/Ruby/plist/native changes run bash syntax, ruby syntax, plist/Xcode configuration validation and focused workflow checks. Run npm typecheck and changed-file lint/focused Jest when applicable; report N/A honestly when no corresponding changed source exists. Native archive verification is separate evidence from JS typecheck. Any expensive local archive requires execution scope agreed by the user; actual upload is not implied by plan approval alone.
- **Mirror:** Existing build scripts and README command table.
- **Acceptance:**
  - [ ] Focused boundary checks cover prod-only rejection, missing production URL/auth, failed archive/validation preventing upload and upload failure propagation.
  - [ ] Archive inspection confirms no Sparkle linkage, framework/helpers, SU* keys or Sparkle entitlement exceptions.
  - [ ] Existing direct-distribution configuration still includes Sparkle.
  - [ ] Code review checks changed boundaries and credential logging; no unrelated edits.
  - [ ] Report distinguishes static checks, native archive, actual upload and Apple processing status.
- **Out of scope:** actual upload without explicit authorization, full test suite, commits/pushes, screenshots or baseline updates.
- **Gate:** none.

## Do not start

- Implementation until user approves this written plan.
- Real upload until the user explicitly authorizes uploading a build; creating the command does not grant that authorization.
- New certificate creation/revocation, account permissions or legal agreements without specific authorization.
- If clean Sparkle exclusion requires a dependency or a product capability change beyond the listed scope, stop and report the gap.
- No changes to `.claude/settings.json` or existing unrelated WIP.

## Current status / next step

Status: implementation approved in chat by the user ("Oke, sok atuh jalanin aja"); all slices completed. Implementation and local archive verification finished; actual upload remains unrun. Approval flag remains user-owned. No upload authorized or run.
Next: actual upload when explicitly authorized. Local archive and all focused checks have completed; see the final verification evidence below.

## Final verification evidence

- `npm run typecheck`: passed.
- `npx eslint __tests__/buildMacosAppStore.test.js`: passed.
- `npm test -- --runInBand __tests__/buildMacosAppStore.test.js`: 20/20 passed, no real upload/network in tests. Windows intentionally skips this POSIX shell workflow suite; no Windows source changed.
- Bash syntax, Ruby Podfile syntax, project/plist/entitlements syntax and `git diff --check`: passed.
- `pod install --project-directory=macos`: passed; only Podfile checksum changed in lockfile, no dependency version changed.
- AppStore `xcodebuild -showBuildSettings`: no Sparkle linkage; Release xcconfig still links Sparkle. Store metadata is the original app metadata minus SU* keys plus the required Photography category.
- `npm run build:macos:appstore -- --archive-only`: final run exit 0, version 1.0.5; signed archive at `dist/prod/macos/appstore/run.8b5ayU/Gump.xcarchive`.
- Real archive validator passed: Bundle ID/version/prod identity, code signature TeamIdentifier FWQ2YTUNN4, sandbox/file/network capabilities, JS/models/fonts, absence of Sparkle framework/helpers and executable linkage. Native executable contains no SPUStandardUpdaterController, Check for Updates or Restart to Update strings.
- Validator regression fixes: allow the legitimate lucide_sparkles PNG asset; verify team using cryptographic signature metadata (macOS development archives may omit a managed team entitlement), while rejecting conflicting entitlements or wrong signature teams. Covered by positive/negative focused tests.
- Self-review completed for changed native/build boundaries, production guards, credential handling and error propagation; no independent reviewer or named Gate R was run.
- Existing native dependencies emit compiler warnings; no archive build errors remain. No unrelated dependency fixes were made.
- Full suite, Windows suite, Heavy/Gate R, runtime app UI smoke, actual App Store export/upload and Apple processing were not run. Upload behavior is tested through the command boundary; live App Store signing/provisioning/export acceptance still requires the real upload.
- User subsequently authorized committing this implementation and plan ("commit dulu aja ya untuk ini"). No push, merge or actual upload authorized; unrelated `.claude/settings.json` WIP remains excluded.
