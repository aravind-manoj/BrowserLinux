export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') {
      void browser.tabs.create({ url: browser.runtime.getURL('/setup.html') }).catch(console.error);
    }
  });

  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
});
