import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  manifest: {
    name: 'Clear Web Extension',
    version: '0.1.0',
    description: 'Local ad and tracker filtering for Chrome.',
    minimum_chrome_version: '121',
    permissions: ['storage', 'declarativeNetRequest'],
    host_permissions: ['http://*/*', 'https://*/*'],
    content_security_policy: { extension_pages: "script-src 'self'; object-src 'self'" },
  },
  vite: () => ({ plugins: [tailwindcss()], esbuild: { jsx: 'automatic', jsxImportSource: 'preact' } }),
});
