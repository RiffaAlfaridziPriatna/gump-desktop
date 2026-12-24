const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repository = path.resolve(__dirname, '..');
let fixture;
let bin;

function write(relative, text, executable = false) {
  const destination = path.join(fixture, relative);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, text, { mode: executable ? 0o700 : 0o600 });
}

function run(args = [], overrides = {}) {
  return spawnSync('bash', ['scripts/build.sh', 'macos', 'appstore', ...args], {
    cwd: fixture,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GUMP_ENV: 'prod',
      API_BASE_URL: '',
      APP_BUILD_NUMBER: '1',
      APPLE_TEAM_ID: '',
      APPLE_API_KEY_PATH: '',
      APPLE_API_KEY_ID: '',
      APPLE_API_ISSUER_ID: '',
      APPLE_APP_SPECIFIC_PASSWORD: '',
      SKIP_BUNDLING: '',
      TRACE_FILE: path.join(fixture, 'trace'),
      OPTIONS_FILE: path.join(fixture, 'options.json'),
      ...overrides,
    },
  });
}

function trace() {
  const file = path.join(fixture, 'trace');
  return fs.existsSync(file)
    ? fs.readFileSync(file, 'utf8').trim().split('\n')
    : [];
}

// Windows does not provide the POSIX shell used by this macOS build boundary.
const describePosix = process.platform === 'win32' ? describe.skip : describe;

describePosix('macOS App Store workflow', () => {
  beforeEach(() => {
    fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'gump-appstore-test-'));
    bin = path.join(fixture, 'bin');
    for (const file of [
      'scripts/build.sh',
      'scripts/build/common.sh',
      'scripts/build/macos-appstore.sh',
      'scripts/build/verify-macos-appstore.py',
    ]) {
      write(file, fs.readFileSync(path.join(repository, file)));
    }
    write('.env', 'API_BASE_URL=https://api.example.invalid\n');
    write('VERSION.macos', '1.0.5\n');
    write('macos/Podfile.lock', 'fixture\n');
    write('macos/Pods/Manifest.lock', 'fixture\n');
    write(
      'macos/Pods/Target Support Files/Pods-GumpDesktop-macOS/Pods-GumpDesktop-macOS.appstore.xcconfig',
      'fixture',
    );
    write('scripts/build/verify-macos-resources.sh', '#!/bin/bash\nexit 0\n');
    write('bin/uname', '#!/bin/bash\necho Darwin\n', true);
    write('bin/xcrun', '#!/bin/bash\nexit 0\n', true);
    write(
      'bin/security',
      '#!/bin/bash\necho "Apple Development: Demo"\n',
      true,
    );
    write(
      'bin/otool',
      '#!/bin/bash\necho "${LINKAGE:-/System/Library/Frameworks/Foundation.framework/Foundation}"\n',
      true,
    );
    write(
      'bin/codesign',
      `#!/usr/bin/env python3
import os, plistlib, sys
if "--verify" in sys.argv:
    sys.exit(int(os.environ.get("SIGNATURE_FAIL", "0")))
if "-dv" in sys.argv:
    team = "WRONGTEAM1" if os.environ.get("WRONG_TEAM") else "FWQ2YTUNN4"
    sys.stderr.write("TeamIdentifier=" + team + "\\n")
    sys.exit(0)
sys.stdout.buffer.write(plistlib.dumps({
    "com.apple.security.app-sandbox": os.environ.get("NO_SANDBOX") != "1",
    "com.apple.security.files.user-selected.read-write": True,
    "com.apple.security.files.downloads.read-write": os.environ.get("DOWNLOADS_ENTITLEMENT") == "1",
    "com.apple.security.network.client": True,
}))
`,
      true,
    );
    write(
      'bin/xcodebuild',
      `#!/usr/bin/env python3
import json, os, pathlib, plistlib, sys
phase = "upload" if "-exportArchive" in sys.argv else "archive"
with open(os.environ["TRACE_FILE"], "a") as trace:
    trace.write(phase + "\\n")
if os.environ.get(phase.upper() + "_FAIL"):
    print("fixture failure " + os.environ.get("APPLE_API_KEY_ID", ""))
    sys.exit(3)
if phase == "upload":
    options = pathlib.Path(sys.argv[sys.argv.index("-exportOptionsPlist") + 1])
    pathlib.Path(os.environ["OPTIONS_FILE"]).write_text(json.dumps(plistlib.loads(options.read_bytes())))
    sys.exit(0)
archive = pathlib.Path(sys.argv[sys.argv.index("-archivePath") + 1])
app = archive / "Products/Applications/GUMP - Cull Your Photos.app/Contents"
(app / "Resources").mkdir(parents=True)
(app / "MacOS").mkdir()
info = {
    "CFBundleIdentifier": "com.gump.cullyourphotos",
    "CFBundleExecutable": "GumpDesktop",
    "CFBundleShortVersionString": os.environ["APPSTORE_EXPECTED_VERSION"],
    "CFBundleVersion": "1",
    "GUMPAppBuildId": "prod",
    "LSApplicationCategoryType": "public.app-category.photography",
}
if os.environ.get("SPARKLE_PLIST"):
    info["SUFeedURL"] = "https://updates.example.invalid"
(app / "Info.plist").write_bytes(plistlib.dumps(info))
for name in ["main.jsbundle", "model.onnx", "font.ttf", "lucide_sparkles_512.png"]:
    (app / "Resources" / name).write_text("fixture")
if os.environ.get("SPARKLE_PAYLOAD"):
    (app / "Frameworks/Sparkle.framework").mkdir(parents=True)
if os.environ.get("SPARKLE_HELPER"):
    (app / "XPCServices" / os.environ["SPARKLE_HELPER"]).mkdir(parents=True)
if os.environ.get("UNREADABLE_FILE"):
    unreadable = app / "_CodeSignature/CodeResources"
    unreadable.parent.mkdir(parents=True, exist_ok=True)
    unreadable.write_text("fixture")
    os.chmod(unreadable, 0o600)
`,
      true,
    );
  });

  afterEach(() => {
    fs.rmSync(fixture, { recursive: true, force: true });
  });

  test('archives, validates and uploads an App Store eligible production build', () => {
    const result = run();
    expect(result.status).toBe(0);
    expect(trace()).toEqual(['archive', 'upload']);
    const options = JSON.parse(
      fs.readFileSync(path.join(fixture, 'options.json'), 'utf8'),
    );
    expect(options).toMatchObject({
      method: 'app-store-connect',
      destination: 'upload',
      teamID: 'FWQ2YTUNN4',
      manageAppVersionAndBuildNumber: true,
      testFlightInternalTestingOnly: false,
    });
    expect(result.stdout).toContain('Apple must finish processing');
  });

  test('archive-only verifies the archive without uploading', () => {
    expect(run(['--archive-only']).status).toBe(0);
    expect(trace()).toEqual(['archive']);
  });

  test.each(['staging', 'local', 'prod', '--unexpected'])(
    'rejects unsupported argument %s before archiving',
    argument => {
      expect(run([argument]).status).not.toBe(0);
      expect(trace()).toEqual([]);
    },
  );

  test('rejects a staging environment before loading production configuration', () => {
    write('.env', 'exit 99\n');
    const result = run([], { GUMP_ENV: 'staging' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('GUMP_ENV=prod');
    expect(trace()).toEqual([]);
  });

  test('rejects missing production API URL before archiving', () => {
    write('.env', 'API_BASE_URL=\n');
    expect(run().status).not.toBe(0);
    expect(trace()).toEqual([]);
  });

  test('rejects incomplete API authentication before archiving', () => {
    expect(run([], { APPLE_API_KEY_ID: 'DEMO123456' }).status).not.toBe(0);
    expect(trace()).toEqual([]);
  });

  test('existing direct-distribution command still accepts staging', () => {
    write('.env.staging', 'API_BASE_URL=https://staging.example.invalid\n');
    write(
      'scripts/build/macos.sh',
      '#!/bin/bash\nprintf "%s:%s" "$1" "$GUMP_ENV"\n',
    );
    const result = spawnSync(
      'bash',
      ['scripts/build.sh', 'macos', 'distribute', 'staging'],
      {
        cwd: fixture,
        encoding: 'utf8',
        env: { ...process.env, GUMP_ENV: 'prod', APP_BUILD_NUMBER: '1' },
      },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('distribute:staging');
    expect(trace()).toEqual([]);
  });

  test('archive failure stops before upload and redacts credential metadata', () => {
    write('AuthKey.p8', 'synthetic fixture');
    const result = run([], {
      ARCHIVE_FAIL: '1',
      APPLE_API_KEY_PATH: path.join(fixture, 'AuthKey.p8'),
      APPLE_API_KEY_ID: 'DEMO123456',
      APPLE_API_ISSUER_ID: '00000000-0000-0000-0000-000000000000',
    });
    expect(result.status).not.toBe(0);
    expect(trace()).toEqual(['archive']);
    expect(result.stdout).toContain('[REDACTED]');
    expect(result.stdout).not.toContain('DEMO123456');
  });

  test.each([
    { SPARKLE_PAYLOAD: '1' },
    { SPARKLE_PLIST: '1' },
    { SPARKLE_HELPER: 'Downloader.xpc' },
    { SPARKLE_HELPER: 'Installer.xpc' },
    { LINKAGE: '@rpath/Sparkle.framework/Versions/B/Sparkle' },
    { NO_SANDBOX: '1' },
    { DOWNLOADS_ENTITLEMENT: '1' },
    { SIGNATURE_FAIL: '1' },
    { WRONG_TEAM: '1' },
    { UNREADABLE_FILE: '1' },
  ])('invalid archive prevents upload: %o', overrides => {
    expect(run([], overrides).status).not.toBe(0);
    expect(trace()).toEqual(['archive']);
  });

  test('upload failure returns a nonzero status and retains the archive', () => {
    const result = run([], { UPLOAD_FAIL: '1' });
    expect(result.status).not.toBe(0);
    expect(trace()).toEqual(['archive', 'upload']);
    expect(result.stderr).toContain('Archive/logs retained');
  });
});
