(function () {
  'use strict';

  const entry = document.currentScript;
  const bundleUrl = new URL('../starter_web/' + entry.dataset.bundle + '/', entry.src);
  const runtimeUrl = new URL(entry.dataset.runtime, entry.src);
  const compatibleParts = /^(core|catalog|profession-visuals|monster-book|npc-dialogue|map-\d+)$/;
  const loaded = new Map();
  const arriving = new Map();
  const loading = document.getElementById('loading');
  let maps;

  // Classic local scripts work from file:// without requiring fetch or a server.
  function loadScript(url) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = url.href;
      script.onload = () => { script.remove(); resolve(); };
      script.onerror = () => {
        script.remove();
        reject(new Error(`無法載入 ${url.pathname.split('/').at(-1)}`));
      };
      document.head.append(script);
    });
  }

  window.registerPreviewPart = (name, value) => {
    if (loaded.has(name)) arriving.set(name, value);
  };

  function loadPreviewPart(name) {
    if (!compatibleParts.test(name)) return Promise.reject(new Error('未知的預覽資料：' + name));
    if (loaded.has(name)) return loaded.get(name);
    const pending = loadScript(new URL(name + '.js', bundleUrl)).then(() => {
      if (!arriving.has(name)) throw new Error('預覽資料不完整：' + name);
      const value = arriving.get(name);
      arriving.delete(name);
      return value;
    }).catch(error => {
      loaded.delete(name);
      arriving.delete(name);
      throw error;
    });
    loaded.set(name, pending);
    return pending;
  }

  async function loadPreviewMap(id) {
    const summary = maps.get(id);
    if (!summary) throw new Error('找不到指定地圖。');
    if (summary.background) return summary;
    const name = 'map-' + id;
    const row = await loadPreviewPart(name);
    if (row.id !== id || !row.background) {
      loaded.delete(name);
      throw new Error('地圖資料不完整。');
    }
    Object.assign(summary, row);
    loaded.delete(name);
    return summary;
  }

  window.loadPreviewPart = loadPreviewPart;
  window.loadPreviewMap = loadPreviewMap;

  async function start() {
    loading.textContent = '讀取共用資料…';
    const data = await loadPreviewPart('core');
    loaded.delete('core');
    maps = new Map(data.maps.map(row => [row.id, row]));
    loading.textContent = '載入起始場景…';
    await Promise.all([loadPreviewMap(data.startMap), loadScript(runtimeUrl)]);
    window.startStarterPreview(data);
  }

  start().catch(error => {
    const detail = document.createElement('p');
    if (error.message.includes('core.js')) {
      detail.style.cssText = 'max-width:34em;padding:24px;line-height:1.75;color:#f1f5f9';
      detail.textContent = '找不到可用的預覽資料。請將 AGO_Starter_Assets.zip 解壓到 starter_route.html 所在的資料夾，讓 player_assets、starter_research、starter_web 與它同層。若已解壓，請檢查資源版本與檔案是否完整。';
    } else {
      detail.textContent = '預覽無法啟動，' + error.message;
    }
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = '重新載入';
    retry.addEventListener('click', () => location.reload());
    detail.append(' ', retry);
    loading.replaceChildren(detail);
  });
})();
