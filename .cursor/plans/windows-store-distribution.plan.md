---
name: windows-store-distribution
overview: Prepare a production Microsoft Store build without WinSparkle, with local MSIX testing before Partner Center verification and explicit final Store identity configuration.
approved: false
todos:
  - id: s1a
    content: Isolate Windows Store distribution from direct-distribution updater
    status: completed
  - id: s1b
    content: Add Store packaging and local test signing paths
    status: completed
  - id: s1c
    content: Verify package boundaries and document Windows test and submission steps
    status: pending
isProject: false
---

# Windows Store distribution preparation

Source: User request in this chat (prepare Windows while Microsoft developer verification is pending); `.cursor/rules/project-map.mdc`; `README.md`; `package.json`; `scripts/build-windows.mjs`; `scripts/gump-env.mjs`; `windows/GumpDesktop/GumpDesktop.vcxproj`; `windows/GumpDesktop.Package/GumpDesktop.Package.wapproj`; `windows/GumpDesktop.Package/Package.appxmanifest`; `.cursor/plans/macos-appstore-distribution.plan.md` (workflow pattern only).

Microsoft references:
- https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist
- https://learn.microsoft.com/en-us/windows/msix/package/sign-msix-package-guide
- https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/upload-app-packages
- https://learn.microsoft.com/en-us/windows/uwp/debug-test-perf/windows-app-certification-kit

## How to run

- Every UI slice needs its `Design:` line (/design-prompt) before it can start.
- Set `approved: true` in the frontmatter after review.
- Next pending group: `/run-group-prompt windows-store-distribution` (or `/run-group-prompt` alone to follow the roadmap).
- One slice by hand: `/slice-prompt <id>`, then commit.
- A whole version: `/run-version-prompt <version>` builds every group on `release/<version>` and merges each one after a clean Gate R.
- A group run by hand: read the Gate R report, merge the branch or run `/fix-prompt`.

Task-specific overrides: user approved this written plan in chat on 2026-12-04 ("Oke, gas deh"). The frontmatter flag remains user-owned. Explicit chat approval of this plan authorizes sequential implementation in this session; only the user changes the approval flag. User subsequently authorized a scoped commit on a feature branch. No subagents, model changes, pushes, merges, Gate R, full test suite, baseline updates, Store uploads or publication. The example commands above do not authorize those actions. Preserve the unrelated `.claude/settings.json` modification. No new dependencies. No macOS changes.

## Current execution

- User approved implementation in chat on 2026-12-04; `approved: false` remains unchanged because only the user owns that flag.
- Started 2026-12-04 18:33 WIB; source implementation and available checks finished at 18:50 WIB (17 minutes).
- s1a and s1b implementation complete. s1c test/documentation work exists, but remains pending for native Windows evidence. Completed source work does not imply a built/installed/certified package; native-output acceptance items below remain unchecked.
- Host is macOS (Darwin). `powershell.exe`, `pwsh`, `prlctl` and `dotnet` are not on PATH. No Windows host/VM connection is available in this session's tools. No native package was built or installed.
- `npm run build:windows:store -- --local-test` was invoked on Mac and correctly failed with `Windows builds must run on Windows` before identity stamping; this is a host-guard check only.
- User requested committing this preparation; branch: `feat/windows-store-distribution`, created from the current local main. Scope: only Windows Store preparation files, tests, README and this plan. No push, upload, certificate generation/trust changes or visual baseline updates. Existing `.claude/settings.json` modification stays outside the commit.

### Decisions implemented within approved scope

- `GumpWindowsStore=true` overrides `GUMP_UPDATES_ENABLED=0` at compile time, excludes WinSparkle linkage/library directories/DLL items, and removes a stale direct updater DLL from the build output. The existing bridge remains available with disabled status; no JS updater consumers were found in the current src tree.
- Store builds use `/t:Rebuild`; direct builds keep existing behavior. Compiler command tracking separates the Store override when returning to direct builds. Windows sequential ZIP/Store rebuild validation is still pending.
- `npm run build:windows:store` requires `WINDOWS_STORE_IDENTITY_FILE` containing name, publisher, publisherDisplayName and displayName. Values are checked before native work and written into a generated manifest; checked-in direct identity is not changed.
- `--local-test` defaults to an explicit temporary identity and requires a valid matching code-signing certificate selected through `WINDOWS_STORE_CERT_THUMBPRINT` in CurrentUser\My. Self-signed test certificates must already be trusted in LocalMachine\TrustedPeople. Scripts never generate/export private keys or change trust.
- Single-language Store bundles keep resources in each architecture package (no automatic resource splitting). Target desktop minimum matches RNW New Architecture's source requirement, 10.0.18362.0. Requested bundle architectures retain their own SDK platform resolution.
- Artifacts/logs are retained per run in dist/prod/windows/store/test-* or upload-*; only that run's output is selected. Local signatures, identity/version, architecture list, required resource paths/PNG signatures, runtime declarations and PE imports are inspected by the prepared Windows verifier. These Windows inspection steps have not been executed here.

### Verification executed

- `npm run typecheck`: passed.
- `node --check` for scripts/build-windows.mjs, scripts/gump-env.mjs and scripts/build/windows-store.mjs: passed.
- Focused ESLint: passed with no warnings, using `--parser espree --parser-options '{"ecmaVersion":2022,"sourceType":"module"}'` on the three changed .mjs files and __tests__/windowsStoreBuild.test.js. The repository's default Babel parser rejects existing import.meta syntax in .mjs; the command uses the installed ESM-capable parser without disabling lint rules or changing repo configuration.
- `npm test -- --runInBand --watchman=false --runTestsByPath __tests__/windowsStoreBuild.test.js`: 38 tests passed. These cover Node configuration/orchestration with external build tools replaced at the process boundary; they do not execute PowerShell or MSBuild.
- XML parse of the changed vcxproj/wapproj and assertions that WinSparkle linkage/DLL entries are direct-only: passed.
- clang preprocessing of GumpDesktop.cpp and GumpUpdateMenu.cpp using temporary empty platform headers: disabled variant has no WinSparkle include/calls; enabled variant retains them. This is preprocessing, not Windows compilation.
- All 15 native asset source files exist and are nonempty; source package icons have PNG signatures. Packaged placement still requires Windows verification.
- `git -c core.whitespace=cr-at-eol diff --check`: passed (Windows files retain their existing CRLF endings). New source files are <=300 lines.
- Not run: PowerShell parsing/runtime, native Windows compilation/signing/packing, ZIP-to-Store/Store-to-ZIP rebuilds, MSIX installation/upgrade, functional smoke tests, WACK, Store validation. Heavy gates, full suite and visual regression were not requested and were not run.

### Next step

On an accessible Windows machine/VM, follow README > Microsoft Store / local MSIX testing to configure tools and a local test certificate, then run `npm run build:windows:store -- --local-test`. Install the exact successful bundle, test the documented core workflows and same-identity upgrade, run WACK, and record the actual results here before closing s1c. Official Partner Center identity and final submission remain later steps. No further source implementation approval is needed for fixes within this plan's existing scope.

## Done

- Read project map, entry file and existing macOS Store plan.
- Existing Windows MSIX build uses Release plus `UapAppxPackageBuildMode=SideloadOnly`.
- Existing production header enables WinSparkle based on environment alone; native project links/copies WinSparkle for current builds.
- Existing manifest uses `com.gump.cullyourphotos`, `CN=riffaap`, publisher display `riffaap`, internet access and runFullTrust.
- Package version already derives from `VERSION.windows`; preserve this owner.
- Local MSIX installation can use a self-signed certificate trusted on the test machine, independently of Partner Center registration.

## Execution waves

| Group | Wave | Slices | Parallel? | Waits for | Merge order / shared-touch |
|-------|------|--------|-----------|-----------|----------------------------|
| Distribution | W1 | s1a | no | plan approval | native project and build identity |
| Distribution | W2 | s1b | no | s1a verified | package.json and Windows packaging |
| Distribution | W3 | s1c | no | s1b verified | focused tests and README |

Waves express implementation dependencies only; no merge workflow is required.

## Distribution group (user requirements)

### s1a. Exclude the direct updater from Store builds [W1, sequential]

- **Risk:** high.
- **Role:** integration-engineer.
- **Model:** opus (format metadata only; execute in this session without delegation or effort changes).
- **Depends on:** none.
- **Parallel:** no, establishes the build boundary used by packaging.
- **Shared-touch:** `scripts/gump-env.mjs`, native project configuration.
- **Scope:** Add an explicit Store distribution build property (proposed) separate from prod/staging/local. Update `scripts/gump-env.mjs`, `windows/GumpDesktop/GumpDesktop.vcxproj`, and Windows updater native files only where necessary to eliminate Store references to WinSparkle. Preserve the existing bridge and its disabled status response. Native files in scope: `GumpUpdateMenu.cpp`, `GumpUpdater.cpp`, `GumpDesktop.cpp`, generated `GumpVersion.h` if necessary.
- **Rules:** Store builds disable updater logic and exclude WinSparkle linkage and DLL copy. ZIP behavior remains unchanged. Use build inputs, not a manually edited generated header. Switching build variants must not reuse stale updater-enabled binaries. No analysis or storage changes.
- **Mirror:** Current updater compile guards and existing macOS Store exclusion pattern (adapt to MSBuild; no imports across platforms).
- **Open:** None; exact MSBuild property name is an implementation detail to document.
- **Acceptance:**
  - [ ] Production Store output has no WinSparkle DLL, imports, updater initialization or direct update menu.
  - [ ] Existing JS update controls receive disabled status through the current bridge; inspect consumers before assuming visibility follows it.
  - [ ] Production ZIP retains its updater; staging/local retain current behavior.
  - [ ] ZIP-to-Store and Store-to-ZIP builds do not leak configuration through generated files or incremental output.
- **Out of scope:** updater UX redesign or unrelated UI changes. If bridge consumers cannot hide the updater without a UI change, stop that item and request the required design decision.
- **Gate:** none; focused self-review in s1c, no named Gate R.

### s1b. Build Store uploads and locally testable MSIX packages [W2, sequential]

- **Risk:** high.
- **Role:** integration-engineer.
- **Model:** opus (format metadata only; no delegation or effort changes).
- **Depends on:** s1a.
- **Parallel:** no, consumes the Store distribution property.
- **Shared-touch:** `package.json`, `scripts/build-windows.mjs`, packaging project.
- **Scope:** Add `npm run build:windows:store` and an explicit local-test option (both proposed). Extend existing dispatch minimally; put focused Store build logic under existing `scripts/build/`. Update `windows/GumpDesktop.Package/GumpDesktop.Package.wapproj` and manifest generation only as needed. Accept official identity values through one documented build configuration boundary (proposed), validate them before invoking build, and do not overwrite the checked-in direct-distribution identity. Reuse VERSION.windows and existing architecture/bundling/resource inclusion. Generate StoreUpload artifacts; local test mode generates a signed sideload artifact using an explicitly configured local certificate.
- **Rules:** Production only. Final Store mode requires explicit Partner Center identity and must fail before long build work if missing; local test mode clearly reports its test identity. Never invent official identity values. Sign local test packages with certificate subject matching manifest Publisher; never silently change machine certificate trust, generate or export private keys, or log passwords. Certificate private keys remain outside the repo. No account, upload or portal automation. Retain build logs and distinguish test artifacts from submission artifacts. Do not silently skip missing resources/dependencies. Follow Store four-part version constraints, including revision requirements, with validation instead of silent truncation.
- **Mirror:** Existing `buildMsix`, Windows environment/version setup and `scripts/build/verify-macos-appstore.py` preflight/artifact-check pattern.
- **Open:** Official Partner Center identity is unavailable (blocked for final Store artifact only); machine/certificate availability must be checked before native testing.
- **Acceptance:**
  - [ ] Local test packaging can run before account verification and uses the Store updater exclusions.
  - [ ] Final mode creates `.msixupload`/`.appxupload` and retains its companion test packages, rather than selecting an unrelated newest package.
  - [ ] Missing/invalid identity, certificate or version fails with actionable errors.
  - [ ] Declared architectures, runtime dependencies, JS bundle, native modules and analysis models are accounted for.
  - [ ] No installer trust mutation, upload, private-key copy or direct-distribution identity contamination occurs.
- **Out of scope:** purchasing certificates, account verification, changes to business logic, universal architecture promises without builds.
- **Gate:** none; focused signing and build-boundary self-review in s1c.

### s1c. Verify boundaries and document remaining release work [W3, sequential]

- **Risk:** normal.
- **Role:** integration-engineer.
- **Model:** sonnet (format metadata only; no delegation).
- **Depends on:** s1b.
- **Parallel:** no, verifies the completed build paths.
- **Scope:** Add a focused artifact verifier in `scripts/build/`, focused build tests under root `__tests__/` following `buildMacosAppStore.test.js`, and README instructions. Update this plan with actual results, limitations and next step. Verify produced manifest identity/version, required packaged assets, absence of updater files and PE imports, and valid local signing where applicable; use installed Windows SDK tooling, no dependencies.
- **Rules:** Verify a real package when Windows is available; source-only assertions do not prove a native package works. Run `npm run typecheck`, eslint only on changed supported files, and focused Jest tests for changed behavior. Use node syntax checks and XML checks for relevant scripts/project files. No heavy gate, full suite or screenshot baseline updates. Record unrelated existing check failures without fixing them.
- **Mirror:** `__tests__/buildMacosAppStore.test.js`, README macOS Store instructions and existing Windows resource packaging targets.
- **Open:** Windows host/VM access is not established. If unavailable, report native build, installation and WACK as pending and provide exact commands; do not claim completion of those checks.
- **Acceptance:**
  - [ ] Regression coverage verifies Store/ZIP isolation, identity validation, signing arguments and missing-resource failure at build boundaries.
  - [ ] README explains prerequisites, local certificate creation/trust steps, build/test commands, and later replacement with official identity.
  - [ ] Windows test checklist covers install, launch, login, photo import, analysis, export, upload, persistence and same-identity version upgrade.
  - [ ] Windows App Certification Kit results are recorded if run; otherwise explicitly pending.
  - [ ] Explain that later official identity can change package family/data locations: local test installation is not proof of automatic migration to Store identity.
  - [ ] Record exactly what remains for Partner Center, certification and final publication.
- **Out of scope:** Store listing authoring, payment/auth policy changes, migration between different package identities, unrelated certification fixes.
- **Gate:** none; self-review before handback, no delegation or named Gate R.

## Do not start

- Plan approved in chat; no further implementation approval is required inside this scope.
- Final identity assignment and Store submission until verified Partner Center product identity is available.
- Native build/install/WACK until an accessible Windows machine or VM and required tools are confirmed.
- Certificate trust changes without an explicit user action/authorization for the target test machine.
- Publishing, uploading, pushes, merging, redesign, new dependencies, or unrelated bug fixes. A scoped commit was explicitly authorized later in chat.
