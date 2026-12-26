import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { STATIC_GROUPS } from './lib/static-groups';
export default defineConfig({
  manifest: {
    name: 'Clear Web Extension (Development)',
    version: '0.1.0',
    description: 'Development fixture testing only; no production filter lists.',
    minimum_chrome_version: '121',
    declarative_net_request: { rule_resources: STATIC_GROUPS.map(group => ({ id:group.id, enabled:group.core, path:'rules/'+group.id+'.json' })) },
    permissions: ['storage', 'declarativeNetRequest'],
    host_permissions: ['http://*/*', 'https://*/*'],
    content_security_policy: { extension_pages: "script-src 'self'; object-src 'self'" },
  },
  vite: () => ({ plugins: [tailwindcss()], esbuild: { jsx: 'automatic', jsxImportSource: 'preact' } }),
});
