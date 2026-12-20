import { initializeDownloadStatistics } from './download-statistics';
import { initializeExportStatistics } from './export-statistics';
import { createApp } from 'vue';

import './style.css';
if (/^\/(?:store(?:\/|$)|redeem\/?$|recover\/?$|success\/?$|admin\/?$|legal\/)/.test(location.pathname)) {
  const { default: CommerceApp } = await import('./commerce/CommerceApp.vue');
  createApp(CommerceApp).mount('#app');
} else {
  initializeDownloadStatistics(); initializeExportStatistics();
  const { default: App } = await import('./App.vue');
  createApp(App).mount('#app');
}
