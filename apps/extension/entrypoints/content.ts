export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_start',
  allFrames: false,
  main() {
    // Foundation: no unconditional CSS. The policy coordinator is delivered in NET/COS.
  },
});
