export default defineBackground({
  type: 'module',
  main() {
    void browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  },
});
