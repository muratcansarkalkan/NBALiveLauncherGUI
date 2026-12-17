"use strict";
// Load HTML fragments once. The shared JavaScript state stays alive when screens change.
(async () => {
  const app = document.getElementById('app');
  // Increment when deploying frontend assets. Bust WebView2 cached JS and HTML.
  const frontendAssetRevision = 'overlay-transitions-20261216-r1';
  const screens = [
    'pages/title.html',
    'pages/main-menu.html',
    'pages/settings.html',
    'pages/play-now.html',
    'pages/starting-lineups.html'
  ];
  const panels = ['ingame','display','gameplay','camera','rules','preferences','raw','debug'];
  async function read(path) {
    const response = await fetch(path + '?rev=' + encodeURIComponent(frontendAssetRevision), { cache: 'no-store' });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.text();
  }
  try {
    // Asset files are same-origin in WebView2's virtual host, or in an HTTP preview.
    const [fragments, descriptions] = await Promise.all([
      Promise.all(screens.map(read)),
      Promise.all(panels.map(name => read('pages/settings-panels/'+name+'.html')))
    ]);
    fragments.forEach(html => app.insertAdjacentHTML('beforeend', html));
    window.__settingsPanels = Object.fromEntries(panels.map((name,i) => [name === 'display' ? 'detail' : name, descriptions[i]]));
    for (const asset of ['assets/settings-catalog.js','assets/controller-binding-catalog.js','assets/launcher.js']) {
      await new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src=asset + '?rev=' + encodeURIComponent(frontendAssetRevision);script.onload=resolve;
        script.onerror=() => reject(new Error(`Cannot load ${asset}`));
        document.body.appendChild(script);
      });
    }
  } catch (error) {
    const warning = document.createElement('div');
    warning.style.cssText = 'padding:24px;overflow:auto;font:14px Tahoma, sans-serif;color:#b00020';
    warning.textContent = 'Frontend could not load: ' + error.message + '. Use the Windows launcher or serve Frontend with a local HTTP server. For double-click browser preview, open standalone-preview.html.';
    app.appendChild(warning);
    console.error(error);
  }
})();
