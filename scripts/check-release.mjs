import { readFile, stat, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const base = new URL('../public/downloads/', import.meta.url);
const hash = b => createHash('sha256').update(b).digest('hex');
for (const manifest of ['release.json', 'gr3-release.json', 'gr3x-release.json', 'enhanced-release.json', 'gr3-enhanced-release.json', 'gr3x-enhanced-release.json']) {
  const release = JSON.parse(await readFile(new URL(`../src/${manifest}`, import.meta.url)));
  const parts = [];
  for (const part of release.parts) {
    const bytes = await readFile(new URL(part.file, base));
    if (bytes.length !== part.size || hash(bytes) !== part.sha256) throw new Error(`Release part failed validation: ${part.file}`);
    parts.push(bytes);
  }
  const full = Buffer.concat(parts);
  if (full.length !== (release.downloadSize ?? release.size) || hash(full) !== (release.transportSha256 ?? release.sha256)) throw new Error('Complete firmware failed SHA-256 validation');
  const approvedPin = JSON.parse(await readFile(new URL('../src/approved-releases.json', import.meta.url)))[manifest];
  if (!approvedPin) throw new Error('Missing independent release approval: ' + manifest);

  // Publication approval and recorded physical test status are distinct.
  const version = approvedPin.version;
  const approved = release.hardwareTested === approvedPin.hardwareTested &&
    (release.releaseApproved === true || release.hardwareTested === true) && !release.testRelease;
  if (release.version !== version || !approved || release.encryption ||
      (release.statisticsVersion && release.statisticsVersion !== version) ||
      JSON.stringify([release.internalVersion, release.installationVersion, release.filename, release.sha256]) !== JSON.stringify(approvedPin.identity)) {
    throw new Error('Must ship the exact approved, password-free model-specific BIN: ' + manifest);
  }
  console.log(`${release.version}: release assets verified; original firmware bytes preserved.`);
}
for (const name of ['LICENSE.txt']) if (!(await stat(new URL(name, base))).size) throw new Error(`Missing release asset: ${name}`);

const latestBases = JSON.parse(await readFile(new URL('../src/latest-base-releases.json', import.meta.url)));
const latestPins = JSON.parse(await readFile(new URL('../src/approved-latest-base-releases.json', import.meta.url)));
if (Object.keys(latestBases).sort().join(',') !== 'gr3,gr3x,gr4') throw new Error('Latest-base releases must cover all three models');
const testBases = JSON.parse(await readFile(new URL('../src/test-base-releases.json', import.meta.url)));
const testPins = JSON.parse(await readFile(new URL('../src/approved-test-base-releases.json', import.meta.url)));
if (!testBases||Array.isArray(testBases)||Object.keys(testBases).some(model=>!['gr3','gr3x','gr4'].includes(model))) throw new Error('Unexpected test bases');
for (const [model, variants, pins] of [...Object.entries(latestBases).map(([m,v])=>[m,v,latestPins]), ...Object.entries(testBases).map(([m,v])=>[m,v,testPins])]) {
  if (Object.keys(variants).sort().join(',') !== 'enhanced,standard') throw new Error('Each latest base requires a standard/enhanced pair');
  for (const [variant, release] of Object.entries(variants)) {
    const pin = pins[`${model}:${variant}`];
    const testing = pin?.testRelease === true;
    const openTest=testing&&model==='gr4'&&release.baseVersion==='1.21'&&release.testAccess==='open'&&pin.testAccess==='open';
    if (!pin || !release.releaseApproved || release.hardwareTested !== pin.hardwareTested || release.version !== pin.version || release.downloadVariant !== variant || !!release.testRelease !== testing || pin.testRelease !== testing || !!release.encryption !== (testing&&!openTest) || JSON.stringify([release.internalVersion, release.installationVersion, release.filename, release.sha256]) !== JSON.stringify(pin.identity)) throw new Error('Latest-base approval mismatch: '+model+'/'+variant);
    if (openTest && (release.hardwareTested || release.downloadSize || release.transportSha256 || release.statisticsVersion!=='V3.13-test' || release.version!=='V3.13')) throw new Error('Open test identity mismatch: '+model+'/'+variant);
    if (testing && !openTest && (release.encryption.algorithm !== 'AES-GCM' || release.encryption.kdf !== 'PBKDF2' || release.encryption.iterations < 210000 || release.downloadSize !== release.size + 16 || release.transportSha256 !== pin.transportSha256 || release.statisticsVersion !== 'V3.12-test')) throw new Error('Latest-base test protection mismatch: '+model+'/'+variant);
    if (!testing && (release.statisticsVersion !== release.version || release.downloadSize || release.transportSha256)) throw new Error('Stable latest-base download must be password-free: '+model+'/'+variant);
    const chunks = [];
    for (const part of release.parts) {
      const b = await readFile(new URL(part.file, base));
      if (b.length !== part.size || hash(b) !== part.sha256) throw new Error('Latest-base part corrupted: '+part.file);
      chunks.push(b);
    }
    const b = Buffer.concat(chunks);
    if (b.length !== (release.downloadSize ?? release.size) || hash(b) !== (release.transportSha256 ?? release.sha256)) throw new Error('Latest-base complete download hash mismatch: '+model+'/'+variant);
    if (testing && ((!openTest&&hash(b) === release.sha256) || !release.parts.every(p=>p.file.includes('-test-')))) throw new Error('Test download transport mismatch: '+model+'/'+variant);
    console.log(`${model} official ${release.baseVersion} ${variant}: ${openTest ? 'open test assets and approved BIN identity' : testing ? 'encrypted test assets and approved BIN identity' : 'exact approved BIN'} verified.`);
  }
}
const latestFiles = new Set([...Object.values(latestBases),...Object.values(testBases)].flatMap(v=>Object.values(v).flatMap(r=>r.parts.map(p=>p.file))));
for (const name of await readdir(base)) if (/^firmware-gr(?:3x?|4)-v3\.12-base/.test(name) && !latestFiles.has(name)) throw new Error('Unreferenced latest-base test asset exposed: '+name);

const exposed = (await readdir(base)).filter(name => /source|源码|verification/i.test(name));
if (exposed.length) throw new Error(`Source archives must not be deployed: ${exposed.join(', ')}`);

const originalPins = {
  gr3: ['2.10', 'fwdc239b.bin', 'd6a3c9c288d784080e7b283222ecdd8752adfeed6faa36dab44f73115354bfd4'],
  gr3x: ['1.60', 'fwdc243b.bin', '708e79f3b7b96a7e1581b4acf4c412233050a1832718ef7f06c8397db1b431c7'],
  gr4: ['1.11', 'fwdc248b.bin', 'a2f664dfca034059eb0fd6e18ab08684c326b4a034d85c164dad7e1ec9b5655f'],
};
const originals = JSON.parse(await readFile(new URL('../src/original-releases.json', import.meta.url)));
if (originals.length !== 3 || new Set(originals.map(r => r.id)).size !== 3) throw new Error('Exactly three original model backups required');
for (const release of originals) {
  const pin = originalPins[release.id];
  if (!pin || release.version !== pin[0] || release.filename !== pin[1] || release.sha256 !== pin[2] || !release.originalFirmware || release.encryption) throw new Error('Original backup identity mismatch');
  const chunks = [];
  for (const part of release.parts) {
    const b = await readFile(new URL(part.file, base));
    if (b.length !== part.size || hash(b) !== part.sha256) throw new Error('Original backup part corrupted: '+part.file);
    chunks.push(b);
  }
  const b = Buffer.concat(chunks);
  if (b.length !== release.size || hash(b) !== pin[2]) throw new Error('Original backup differs from archived manufacturer BIN');
  console.log(`${release.camera} ${release.version}: pinned original backup verified.`);
}

// The historical archive must stay distinct from the current firmware release.
const historical = JSON.parse(await readFile(new URL('../src/historical-source.json', import.meta.url)));
if (historical.version !== 'V1.1' || !historical.historical || historical.correspondsToCurrentRelease !== false ||
    historical.file !== 'historical-source/v1.1/XerFilm-GR-V1.1-source.zip') throw new Error('Historical source identity/version mismatch');
const source = await readFile(new URL('../public/' + historical.file, import.meta.url));
if (source.length !== historical.bytes || hash(source) !== historical.sha256) throw new Error('Historical source archive checksum mismatch');
console.log('Existing V1.1 historical source archive unchanged; GR IV / III V3.11 and IIIx V3.0 checked separately.');

// Withdraw old stable and password-gated test assets from the deployment.
const withdrawn = (await readdir(base)).filter(name => /^firmware-gr3x?-v(?:2(?:-enhanced)?\.part|3-test-)/.test(name));
if (withdrawn.length) throw new Error('Withdrawn III / IIIx downloads still exposed: '+withdrawn.join(', '));
console.log('GR III / IIIx V2.0 and test download assets withdrawn.');
