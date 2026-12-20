import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeSeoPages } from './scripts/seo-pages.mjs';
for (const manifest of ['release.json','gr3-release.json','gr3x-release.json','enhanced-release.json', 'gr3-enhanced-release.json', 'gr3x-enhanced-release.json']) {
  const release = JSON.parse(readFileSync(resolve('src', manifest), 'utf8'));
  if (!release.parts.every(part => existsSync(resolve('public/downloads', part.file)))) {
    throw new Error(`Missing download files for ${manifest}. Restore the release assets before building.`);
  }
}
const latestBases = JSON.parse(readFileSync(resolve('src/latest-base-releases.json'), 'utf8'));
const suspendedBaseFiles = new Set(Object.values(latestBases).flatMap(variants=>Object.values(variants).filter(release=>release.downloadSuspended).flatMap(release=>release.parts.map(part=>part.file))));
for (const [model, variants] of Object.entries(latestBases)) for (const release of Object.values(variants)) {
  if (!release.parts.every(part => existsSync(resolve('public/downloads', part.file)))) throw new Error(`Missing latest-base download files for ${model}. Restore the approved release assets before building.`);
}
const originals = JSON.parse(readFileSync(resolve('src/original-releases.json'), 'utf8'));
for (const release of originals) if (!release.parts.every(part => existsSync(resolve('public/downloads', part.file)))) throw new Error('Missing original firmware backup: '+release.camera);
const availability = JSON.parse(readFileSync(resolve('src/download-availability.json'), 'utf8'));
const withdrawnAssets = name => /^firmware-gr3x?-v(?:2(?:-enhanced)?\.part|3-test-)/.test(name);
const suspendedAssets = name => suspendedBaseFiles.has(name) || withdrawnAssets(name) || Object.entries(availability).some(([model, available]) => !available && (name.startsWith(`firmware-${model}-`) || name.startsWith(`stock-${model}-`)));
export default defineConfig({
  plugins: [vue(), {
    name: 'same-site-page-entries',
    closeBundle() {
      writeSeoPages();
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (/^\/studio\/(?:\?.*)?$/.test(request.url || '')) request.url = request.url.replace('/studio/', '/studio/index.html');
        next();
      });
    },
  }, {
    name: 'withdraw-suspended-firmware-downloads',
    closeBundle() {
      const directory = resolve('dist/downloads');
      for (const file of readdirSync(directory)) if (suspendedAssets(file)) rmSync(resolve(directory, file));
      if (readdirSync(directory).some(suspendedAssets)) throw new Error('Suspended firmware remained in public deployment');
    },
  }],
  base: '/',
  build:{target:'es2022'},
  server:{proxy:{'/api/products':{target:'http://127.0.0.1:8789',changeOrigin:true},'/api/health':{target:'http://127.0.0.1:8789',changeOrigin:true},'/api/checkout':{target:'http://127.0.0.1:8789',changeOrigin:true},'/api/order':{target:'http://127.0.0.1:8789',changeOrigin:true},'/api/license':{target:'http://127.0.0.1:8789',changeOrigin:true},'/api/admin':{target:'http://127.0.0.1:8789',changeOrigin:true},'/api/delivery':{target:'http://127.0.0.1:8789',changeOrigin:true},'/api/media':{target:'http://127.0.0.1:8789',changeOrigin:true},'/api/free':{target:'http://127.0.0.1:8789',changeOrigin:true},'/api/firmware-total':{target:new URL(JSON.parse(readFileSync(resolve('src/public-summary-config.json'),'utf8')).endpoint).origin,changeOrigin:true}}},
});
