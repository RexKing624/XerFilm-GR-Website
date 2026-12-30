import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { loadFirmware, unlockFirmware } from '../src/download.js';
import { testFirmwareCopy } from '../src/test-firmware-copy.js';

const root = new URL('../', import.meta.url);
const sets = JSON.parse(await readFile(new URL('src/test-releases.json', root)));
const pins = {
  "gr3": [
    "2.10-GN-R8-MENU-R2",
    "fwdc239b.bin",
    "fa443559c8610a58f057011c77361a4592e5e6428a679373d10f8dbe81dd2d5b",
    "bd5777537f521dc9779e2c9e4eb38b206dab409f2f152dfee692d943b2f121c7"
  ],
  "gr3x": [
    "1.60-GN-R8-MENU-R2",
    "fwdc243b.bin",
    "ce43caaf748c8e4db05d05fcfe2108e0c25de080f294407e2f8e05ca0af28c5d",
    "507252678f2c8fa3c981b1eda835af82f7b437a37d2c3f307a8a43b48c267bbc"
  ],
  "gr4": [
    "v62",
    "fwdc248b.bin",
    "501d8f199b926ac2970fb30f62168a5ac537a128366fba615eda6e6c0130a7cf",
    "4012ef44ffd0b6eb278a3bac45c3c25871f51c0c67ac847cfffec55b22eee9a5"
  ]
};
assert.ok(Object.keys(sets).every(model => Object.hasOwn(pins, model)), 'Only known models may have test firmware');
const sha = data => createHash('sha256').update(data).digest('hex');
const password = process.env.TEST_DOWNLOAD_PASSWORD || process.env.FIRMWARE_TEST_PASSWORD;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, { signal } = {}) => {
  signal?.throwIfAborted();
  return new Response(await readFile(new URL(String(url).replace(/^\.\//, 'public/'), root)));
};
try {
  for (const [model, set] of Object.entries(sets)) {
    assert.equal(set.revision, pins[model][0]);
    assert.equal(set.firmware.length, 2);
    const first = set.firmware[0];
    let key;
    await assert.rejects(unlockFirmware(first, 'incorrect-test-password'));
    await assert.rejects(unlockFirmware(first, '3333'));
    await assert.rejects(unlockFirmware(first, '2222'));
    await assert.rejects(unlockFirmware(first, '2468'), 'Legacy tests must not retain the newer-base password');
    if (password) key = await unlockFirmware(first, password);
    for (const [index, release] of set.firmware.entries()) {
      assert.equal(release.internalVersion, pins[model][0] + (index ? '-H' : ''));
      assert.equal(release.filename, pins[model][1]);
      assert.equal(release.sha256, pins[model][2 + index]);
      assert.equal(release.testRelease, true);
      assert.equal(release.version, 'V3.13');
      assert.equal(release.baseVersion, model === 'gr3' ? '2.10' : '1.60');
      assert.ok(set.copy.zh.title.includes('GN Auto Flash'));
      assert.equal(release.hardwareTested, false);
      assert.equal(release.statisticsVersion, 'V3.13-test');
      assert.equal(release.downloadVariant, index ? 'enhanced' : 'standard');
    }
    for (const asset of set.firmware) {
      assert.equal(asset.encryption.algorithm, 'AES-GCM');
      assert.equal(asset.encryption.kdf, 'PBKDF2');
      assert.ok(asset.encryption.iterations >= 210000);
      assert.equal(asset.encryption.salt, first.encryption.salt, 'One successful verification unlocks both firmware variants');
      assert.equal(asset.downloadSize, asset.size + 16);
      await assert.rejects(loadFirmware(asset), /Password required/);
      const parts = await Promise.all(asset.parts.map(async part => {
        const data = await readFile(new URL(`public/downloads/${part.file}`, root));
        assert.equal(data.length, part.size); assert.equal(sha(data), part.sha256);
        return data;
      }));
      const encrypted = Buffer.concat(parts);
      assert.equal(sha(encrypted), asset.transportSha256);
      assert.notEqual(sha(encrypted), asset.sha256, 'Public assets must contain ciphertext');
      if (key) {
        const blob = await loadFirmware(asset, { decryptionKey: key });
        assert.equal(blob.size, asset.size);
        assert.equal(sha(new Uint8Array(await blob.arrayBuffer())), asset.sha256);
      }
    }
    if (key) {
      const corrupted = structuredClone(first); corrupted.parts[0].sha256 = '0'.repeat(64);
      await assert.rejects(loadFirmware(corrupted, { decryptionKey: key }), /Part checksum mismatch/);
      const cancelled = new AbortController(); cancelled.abort();
      await assert.rejects(loadFirmware(first, { decryptionKey: key, signal: cancelled.signal }), { name: 'AbortError' });
    }
    assert.equal(set.supplement, undefined, 'No sample kit remains in the test section');
  }
  for (const language of ['zh', 'en', 'ja']) {
    const text = testFirmwareCopy[language];
    for (const field of ['title', 'warning', 'note', 'variant', 'ack', 'password', 'passed', 'standardDownload', 'enhancedDownload']) assert.ok(text[field]);
    assert.equal(text.supplementHint, undefined);
    assert.ok(text.standardDownload.includes('{revision}') && text.enhancedDownload.includes('{revision}'));
  }
  const app = await readFile(new URL('src/App.vue', root), 'utf8');
  assert.ok(app.indexOf('<TestFirmwareDownload') > app.indexOf('<EnhancedDownload'));
  assert.ok(app.includes('v-if="testReleases[selectedModel]"'));
  const ui = await readFile(new URL('src/TestFirmwareDownload.vue', root), 'utf8');
  assert.ok(ui.includes('accepted && !key') && ui.includes('accepted && key'));
  assert.ok(ui.includes('if (!props.verified || !accepted.value || !key.value'));
  assert.ok(!ui.includes('class="test-supplement"'));
  assert.ok(!ui.includes('download(releaseSet.supplement)'));
  assert.ok(ui.includes('watch(() => props.releaseSet, reset)') && ui.includes('onBeforeUnmount(reset)'));
  assert.ok(ui.includes('if (!asset.supplement) trackFirmwareDownload'));
  assert.ok(ui.includes('type="radio"') && ui.includes('grid-template-columns:repeat(2,minmax(0,1fr))'));
  assert.ok(ui.includes('const selectedAsset = computed') && !ui.includes('v-for="asset in releaseSet.firmware"'));
  assert.ok(ui.includes('watch(selectedVariant, cancel)') && ui.includes('const asset = selectedAsset.value;'));
  const remaining = await (await import('node:fs/promises')).readdir(new URL('public/downloads/', root));
  assert.ok(!remaining.some(name => /^test-gr3x-v311-r38-|supplement/.test(name)), 'Retired test firmware and sample kits are not deployed');
  console.log(`GR III2.10 / IIIx1.60 V3.13 GN/menu test downloads: ciphertext integrity and locked behavior verified${password ? '; correct-password roundtrip, cancellation and corruption verified' : ''}.`);
} finally { globalThis.fetch = realFetch; }
