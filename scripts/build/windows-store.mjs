import fs from 'node:fs';
import path from 'node:path';

const TEST_IDENTITY = {
  name: 'com.gump.cullyourphotos.test',
  publisher: 'CN=GumpLocalTest',
  publisherDisplayName: 'Gump Local Test',
  displayName: 'GUMP - Cull Your Photos (Test)',
};

export function windowsStoreVersion(value) {
  if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2,3}$/.test(value)) {
    throw new Error('VERSION.windows must have three or four numeric parts.');
  }
  const parts = value.split('.').map(Number);
  if (parts.length === 3) {
    parts.push(0);
  }
  if (parts[0] === 0 || parts.some(part => part > 65535) || parts[3] !== 0) {
    throw new Error('Store version requires major > 0, parts <= 65535 and revision 0.');
  }
  return parts.join('.');
}

function validateIdentity(identity) {
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)) {
    throw new Error('Store identity must be a JSON object.');
  }
  const result = {};
  for (const key of Object.keys(TEST_IDENTITY)) {
    const value = identity[key];
    if (typeof value !== 'string' || !value.trim() || [...value].some(character => character.charCodeAt(0) < 32)) {
      throw new Error(`Store identity ${key} must be a nonempty string without control characters.`);
    }
    result[key] = value.trim();
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9.-]{2,49}$/.test(result.name)) {
    throw new Error('Store identity name must be 3-50 letters, digits, dots or hyphens.');
  }
  if (!result.publisher.startsWith('CN=') || result.publisher.length > 8192) {
    throw new Error('Store publisher must be the full CN= value from Partner Center.');
  }
  if (result.displayName.length > 256 || result.publisherDisplayName.length > 256) {
    throw new Error('Store display names must be at most 256 characters.');
  }
  return result;
}

export function readWindowsStoreConfig(root, env, localTest) {
  if (env.GUMP_ENV && env.GUMP_ENV !== 'prod') {
    throw new Error('Windows Store builds require GUMP_ENV=prod.');
  }
  if (env.SKIP_BUNDLING && env.SKIP_BUNDLING !== '0') {
    throw new Error('Store builds must bundle JavaScript; unset SKIP_BUNDLING.');
  }
  const file = env.WINDOWS_STORE_IDENTITY_FILE;
  if (!localTest && !file) {
    throw new Error('Set WINDOWS_STORE_IDENTITY_FILE to the Partner Center identity JSON. Use --local-test before registration.');
  }
  const identity = validateIdentity(
    file ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) : TEST_IDENTITY,
  );
  const version = windowsStoreVersion(
    fs.readFileSync(path.join(root, 'VERSION.windows'), 'utf8').trim(),
  );
  const thumbprint = env.WINDOWS_STORE_CERT_THUMBPRINT?.trim().toUpperCase();
  if (localTest && !/^[A-F0-9]{40}$/.test(thumbprint ?? '')) {
    throw new Error('Local testing requires WINDOWS_STORE_CERT_THUMBPRINT (40 hex characters, CurrentUser\\My).');
  }
  return {identity, version, localTest, thumbprint: localTest ? thumbprint : null};
}

export function windowsStoreMsbuildArgs(config, root, archs, runDir) {
  const primary = archs[0];
  const manifest = path.join(runDir, 'Package.appxmanifest');
  const args = [
    path.join(root, 'windows', 'GumpDesktop.sln'),
    '/restore',
    '/t:Rebuild',
    '/p:Configuration=Release',
    `/p:Platform=${primary}`,
    `/p:SolutionDir=${path.join(root, 'windows')}${path.sep}`,
    '/p:UseExperimentalNuget=true',
    '/p:RnwNewArch=true',
    '/p:GumpWindowsStore=true',
    `/p:GumpStoreManifest=${manifest}`,
    '/p:GenerateAppxPackageOnBuild=true',
    '/p:AppxBundle=Always',
    `/p:AppxBundlePlatforms=${archs.map(arch => arch.toLowerCase()).join('|')}`,
    // Keep Language/Scale assets in the main package while keeping a non-empty value for GenerateProjectPriFile.
    '/p:AppxBundleAutoResourcePackageQualifiers=DXFeatureLevel',
    '/p:AppxDefaultResourceQualifiers=Language=en-US',
    `/p:UapAppxPackageBuildMode=${config.localTest ? 'SideloadOnly' : 'StoreUpload'}`,
    `/p:AppxPackageDir=${path.join(runDir, 'AppPackages')}${path.sep}`,
    '/p:AppxAutoIncrementPackageRevision=false',
    '/p:UseBundle=true',
    '/p:UseDevBundle=false',
    '/p:WindowsTargetPlatformMinVersion=10.0.18362.0',
    '/p:TargetPlatformMinVersion=10.0.18362.0',
    '/p:PackageCertificateKeyFile=',
    `/p:AppxPackageSigningEnabled=${config.localTest ? 'true' : 'false'}`,
    `/p:PackageCertificateThumbprint=${config.thumbprint ?? ''}`,
    `/flp:logfile=${path.join(runDir, 'build.log')};verbosity=normal`,
  ];
  // MSBuild treats semicolons and percent-escapes in property paths as syntax.
  if ([root, runDir].some(value => /[;%,\r\n"]/.test(value))) {
    throw new Error('Store build paths cannot contain semicolons, percent signs, commas, quotes or newlines.');
  }
  return args;
}

export function collectWindowsStoreArtifacts(directory) {
  if (!fs.existsSync(directory)) {
    throw new Error('MSBuild did not create this run\'s AppPackages directory.');
  }
  const files = [];
  for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && entry.name.toLowerCase() !== 'dependencies') {
      files.push(...collectWindowsStoreArtifacts(file));
    } else if (entry.isFile()) {
      files.push(file);
    }
  }
  return files;
}

export function selectWindowsStoreArtifact(files, localTest) {
  const suffixes = localTest
    ? ['.msixbundle', '.appxbundle']
    : ['.msixupload', '.appxupload'];
  const matches = files.filter(file => suffixes.includes(path.extname(file).toLowerCase()));
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one ${localTest ? 'test bundle' : 'Store upload'} in this run; found ${matches.length}.`);
  }
  return matches[0];
}

export function buildWindowsStore(config, {root, archs, msbuild, run}) {
  const output = path.join(root, 'dist', 'prod', 'windows', 'store');
  fs.mkdirSync(output, {recursive: true});
  const runDir = fs.mkdtempSync(path.join(output, config.localTest ? 'test-' : 'upload-'));
  const configFile = path.join(runDir, 'build-config.json');
  const msbuildArgs = windowsStoreMsbuildArgs(config, root, archs, runDir);
  fs.writeFileSync(configFile, JSON.stringify({...config, archs}, null, 2));
  const powershell = (script, args) => run('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', path.join(root, 'scripts', 'build', script), ...args,
  ]);
  console.log(`▸ ${config.localTest ? 'LOCAL TEST ONLY' : 'Store upload build'}; output: ${runDir}`);
  powershell('prepare-windows-store.ps1', ['-Config', configFile, '-Repository', root]);
  run(msbuild, msbuildArgs);
  const files = collectWindowsStoreArtifacts(path.join(runDir, 'AppPackages'));
  const artifact = selectWindowsStoreArtifact(files, config.localTest);
  powershell('verify-windows-store.ps1', ['-Config', configFile, '-Artifact', artifact]);
  console.log(`▸ Verified ${config.localTest ? 'local test package' : 'submission artifact'}: ${artifact}`);
  console.log('▸ Installation, core workflows and Windows App Certification Kit still require Windows testing. Nothing was uploaded.');
}
