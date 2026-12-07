const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {pathToFileURL} = require('node:url');

const repository = path.resolve(__dirname, '..');
const moduleUrl = pathToFileURL(path.join(repository, 'scripts/build/windows-store.mjs')).href;
const identity = {
  name: '12345.ExamplePhotoApp',
  publisher: 'CN=00000000-0000-0000-0000-000000000000',
  publisherDisplayName: 'Example Publisher',
  displayName: 'Example Photo App',
};
let fixture;

function write(file, value) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, value);
}

function invoke(action, options = {}) {
  const program = `
    import fs from 'node:fs';
    import path from 'node:path';
    import * as store from ${JSON.stringify(moduleUrl)};
    const request = JSON.parse(process.argv[1]);
    const {root, action, env, localTest, archs, version, outputKind} = request;
    try {
      let result;
      if (action === 'version') {
        result = store.windowsStoreVersion(version);
      } else if (action === 'select') {
        result = store.selectWindowsStoreArtifact(request.files, localTest);
      } else if (action === 'collect') {
        result = store.collectWindowsStoreArtifacts(root);
      } else {
        const config = store.readWindowsStoreConfig(root, env, localTest);
        if (action === 'config') result = config;
        if (action === 'args') result = store.windowsStoreMsbuildArgs(config, root, archs, path.join(root, 'run'));
        if (action === 'build') {
          const calls = [];
          store.buildWindowsStore(config, {root, archs, msbuild: 'MSBuild.exe', run(command, args) {
            calls.push({command, args});
            if (command === 'powershell.exe' && request.verificationFailure && args.some(arg => arg.endsWith('verify-windows-store.ps1'))) {
              throw new Error('Artifact verifier failed');
            }
            if (command === 'MSBuild.exe') {
              const dir = args.find(arg => arg.startsWith('/p:AppxPackageDir=')).slice('/p:AppxPackageDir='.length);
              fs.mkdirSync(dir, {recursive:true});
              if (outputKind !== 'missing') {
                const ext = config.localTest ? 'msixbundle' : 'msixupload';
                fs.writeFileSync(path.join(dir, 'app.' + ext), 'fixture');
              }
              if (outputKind === 'failure') throw new Error('MSBuild failed');
            }
          }});
          result = calls;
        }
      }
      console.log('RESULT:' + JSON.stringify(result));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', program, JSON.stringify({
    root: fixture,
    action,
    env: {},
    localTest: false,
    archs: ['x64'],
    ...options,
  })], {encoding: 'utf8'});
  const line = result.stdout?.split(/\r?\n/).find(value => value.startsWith('RESULT:'));
  return {...result, value: line ? JSON.parse(line.slice(7)) : undefined};
}

function officialEnv() {
  const file = path.join(fixture, 'identity.json');
  write(file, JSON.stringify(identity));
  return {WINDOWS_STORE_IDENTITY_FILE: file};
}

beforeEach(() => {
  fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'gump-windows-store-'));
  write(path.join(fixture, 'VERSION.windows'), '1.0.4.0\n');
});

afterEach(() => fs.rmSync(fixture, {recursive: true, force: true}));

test('requires explicit official identity for the upload path', () => {
  const result = invoke('config');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('WINDOWS_STORE_IDENTITY_FILE');
});

test('local testing needs no Partner Center identity and keeps signing explicit', () => {
  const result = invoke('config', {
    localTest: true,
    env: {WINDOWS_STORE_CERT_THUMBPRINT: 'A'.repeat(40)},
  });
  expect(result.status).toBe(0);
  expect(result.value).toMatchObject({
    localTest: true,
    version: '1.0.4.0',
    identity: {name: 'com.gump.cullyourphotos.test', publisher: 'CN=GumpLocalTest'},
    thumbprint: 'A'.repeat(40),
  });
});

test('local test can use the eventual official identity with a matching certificate', () => {
  const result = invoke('config', {
    localTest: true,
    env: {...officialEnv(), WINDOWS_STORE_CERT_THUMBPRINT: 'b'.repeat(40)},
  });
  expect(result.value.identity).toEqual(identity);
  expect(result.value.thumbprint).toBe('B'.repeat(40));
});

test('accepts UTF-8 identity JSON written by Windows PowerShell', () => {
  const env = officialEnv();
  write(env.WINDOWS_STORE_IDENTITY_FILE, '\uFEFF' + JSON.stringify(identity));
  expect(invoke('config', {env}).value.identity).toEqual(identity);
});

test.each(['', 'not-a-thumbprint', 'A'.repeat(39)])('rejects invalid local signing selection: %s', thumbprint => {
  expect(invoke('config', {localTest: true, env: {WINDOWS_STORE_CERT_THUMBPRINT: thumbprint}}).status).toBe(1);
});

test.each(['staging', 'local'])('rejects non-production environment %s', envName => {
  const result = invoke('config', {env: {...officialEnv(), GUMP_ENV: envName}});
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('GUMP_ENV=prod');
});

test('rejects skipped JS bundling before building', () => {
  const result = invoke('config', {env: {...officialEnv(), SKIP_BUNDLING: '1'}});
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('must bundle JavaScript');
});

test.each([null, [], {...identity, name: '../app'}, {...identity, publisher: 'Example'},
  {...identity, displayName: ''}, {...identity, publisherDisplayName: 42},
  {...identity, displayName: 'Name\nInjected'}])('rejects malformed identity at the file boundary: %p', invalid => {
  const env = officialEnv();
  write(env.WINDOWS_STORE_IDENTITY_FILE, JSON.stringify(invalid));
  expect(invoke('config', {env}).status).toBe(1);
});

test.each(['1.2.3-beta', '1.2', '1.2.3.4.5', '1.2.3.1', '0.2.3.0', '65536.0.0.0', '01.2.3.0'])('rejects invalid Store version %s', version => {
  expect(invoke('version', {version}).status).toBe(1);
});

test('normalizes a three-part version without altering numeric values', () => {
  expect(invoke('version', {version: '1.2.3'}).value).toBe('1.2.3.0');
});

test('builds an unsigned Store upload with an isolated manifest and updater override', () => {
  const result = invoke('args', {env: officialEnv(), archs: ['x64', 'ARM64']});
  expect(result.status).toBe(0);
  expect(result.value).toEqual(expect.arrayContaining([
    '/t:Rebuild', '/p:Configuration=Release', '/p:GumpWindowsStore=true',
    '/p:AppxBundlePlatforms=x64|arm64', '/p:UapAppxPackageBuildMode=StoreUpload',
    '/p:AppxPackageSigningEnabled=false', '/p:PackageCertificateThumbprint=',
    '/p:AppxBundleAutoResourcePackageQualifiers=DXFeatureLevel',
    '/p:AppxDefaultResourceQualifiers=Language=en-US',
    '/p:UseBundle=true', '/p:UseDevBundle=false',
    `/p:GumpStoreManifest=${path.join(fixture, 'run/Package.appxmanifest')}`,
  ]));
});

test('local builds sign with a selected certificate without sending a password or key file', () => {
  const result = invoke('args', {localTest: true, env: {WINDOWS_STORE_CERT_THUMBPRINT: 'A'.repeat(40)}});
  expect(result.value).toEqual(expect.arrayContaining([
    '/p:UapAppxPackageBuildMode=SideloadOnly', '/p:AppxPackageSigningEnabled=true',
    `/p:PackageCertificateThumbprint=${'A'.repeat(40)}`, '/p:PackageCertificateKeyFile=',
  ]));
  expect(result.value.join(' ')).not.toMatch(/Password|Import-Pfx|Export-Pfx/);
});

test('uses the x86 solution mapping and lets each bundle architecture resolve its own SDK platform', () => {
  const result = invoke('args', {env: officialEnv(), archs: ['x86', 'ARM64']});
  expect(result.value).toContain('/p:Platform=x86');
  expect(result.value).toContain('/p:AppxBundlePlatforms=x86|arm64');
  expect(result.value.join(' ')).not.toContain('_WindowsAppSDKFoundationPlatform=');
});

test('Store identity stamping leaves the direct-distribution manifest unchanged', () => {
  const script = path.join(fixture, 'scripts/gump-env.mjs');
  write(script, fs.readFileSync(path.join(repository, 'scripts/gump-env.mjs')));
  write(path.join(fixture, 'windows/GumpDesktop/GumpVersion.h'), '');
  const manifest = path.join(fixture, 'windows/GumpDesktop.Package/Package.appxmanifest');
  const original = '<Package><Identity Version="0.0.0.1" Publisher="CN=Example" /></Package>';
  write(manifest, original);
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import {applyGumpBuildIdentity} from ${JSON.stringify(pathToFileURL(script).href)};
    applyGumpBuildIdentity({platform: 'windows', envName: 'prod', windowsDistribution: 'store'});
  `], {encoding: 'utf8', env: {...process.env, API_BASE_URL: 'https://api.example.invalid'}});
  expect(result.status).toBe(0);
  expect(fs.readFileSync(manifest, 'utf8')).toBe(original);
});

test('rejects paths containing MSBuild property separators', () => {
  const root = path.join(fixture, 'bad;path');
  write(path.join(root, 'VERSION.windows'), '1.0.4.0');
  const result = invoke('args', {root, env: officialEnv()});
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Store build paths');
});

test('selects the upload rather than the companion installation bundle', () => {
  expect(invoke('select', {files: ['app.msixbundle', 'app.msixupload']}).value).toBe('app.msixupload');
});

test.each([{files: []}, {files: ['one.msixupload', 'two.msixupload']}])('fails for absent or ambiguous artifacts: %p', ({files}) => {
  expect(invoke('select', {files}).status).toBe(1);
});

test('artifact search excludes framework dependencies', () => {
  write(path.join(fixture, 'AppPackages/Dependencies/x64/runtime.msix'), 'fixture');
  write(path.join(fixture, 'AppPackages/app.msixbundle'), 'fixture');
  expect(invoke('collect', {root: path.join(fixture, 'AppPackages')}).value).toEqual([
    path.join(fixture, 'AppPackages/app.msixbundle'),
  ]);
});

test('prepares, builds and verifies in order, keeping artifacts under a fresh run directory', () => {
  write(path.join(fixture, 'dist/prod/windows/app.msixupload'), 'stale');
  const result = invoke('build', {env: officialEnv()});
  expect(result.status).toBe(0);
  expect(result.value.map(call => call.command)).toEqual(['powershell.exe', 'MSBuild.exe', 'powershell.exe']);
  expect(result.value[0].args.join(' ')).toContain('prepare-windows-store.ps1');
  expect(result.value[2].args.join(' ')).toContain('verify-windows-store.ps1');
  expect(result.value[2].args.at(-1)).toMatch(/upload-[^/\\]+[/\\]AppPackages[/\\]app.msixupload$/);
});

test.each(['missing', 'failure'])('does not report verification success after build failure: %s', outputKind => {
  const result = invoke('build', {env: officialEnv(), outputKind});
  expect(result.status).toBe(1);
  expect(result.stdout).not.toContain('Verified submission artifact');
});

test('artifact verification failure prevents a successful build report', () => {
  const result = invoke('build', {env: officialEnv(), verificationFailure: true});
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Artifact verifier failed');
  expect(result.stdout).not.toContain('Verified submission artifact');
});
