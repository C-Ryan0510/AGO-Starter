// Runs the generated entry and its local scripts with an offline DOM fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

process.chdir(path.resolve(__dirname, '..'));
const entry = path.resolve('starter_route.html');
const html = fs.readFileSync(entry, 'utf8');
assert(fs.statSync(entry).size < 64 * 1024, 'The HTML entry must stay small');
const bootTag = html.match(/src="(client\/boot\.js)" data-bundle="([^"]+)" data-runtime="([^"]+)"/);
assert(bootTag, 'The entry names the boot script, data bundle and runtime');
const bootFile = path.resolve(path.dirname(entry), bootTag[1]);

const domFixture = fs.readFileSync('tests/dom-fixture.js', 'utf8');
const images = new Set();
const scope = vm.createContext({ images, template: html, require, assert, fs, queueMicrotask, Uint8ClampedArray, URL });
vm.runInContext(domFixture + '\nglobalThis.domFixture={document,elements,Element,LocalImage};', scope);
const { document, elements, Element, LocalImage } = scope.domFixture;
const requested = [];
const failOnce = new Set();

document.currentScript = { src: pathToFileURL(bootFile).href, dataset: { bundle: bootTag[2], runtime: bootTag[3] } };
document.head = {
  append(script) {
    const file = fileURLToPath(script.src);
    const name = path.basename(file);
    requested.push(name);
    script.remove = () => {};
    queueMicrotask(() => {
      if (failOnce.delete(name)) return script.onerror();
      if (name === 'core.js' && (process.argv.includes('--without-assets') || !fs.existsSync(file))) {
        script.onerror();
        return;
      }
      let source = fs.readFileSync(file, 'utf8');
      if (name === bootTag[3]) {
        const end = source.lastIndexOf('\n};');
        const inspect = '\nwindow.fixture = { data: ROUTE_DATA, visit, openNativeBag, openNativeItemCatalog,' +
          ' openMonsterBook, openNpcConversation, closeNativeInventoryUI, equipProfessionWeapon, switchLocalProfession,' +
          ' prepareProfessionSkill, professionVisualsDeferred, get busy() { return busy; }, get map() { return map; },' +
          ' get book() {return monsterBookState.nodes;}, placeAt(npc) { actor.x=npc.x;actor.y=npc.y; } };';
        source = source.slice(0, end) + inspect + source.slice(end);
      }
      vm.runInContext(source, scope, { filename: file });
      script.onload();
    });
  },
};
Object.assign(scope, {
  document, window: scope, Image: LocalImage, ResizeObserver: class { observe() {} },
  devicePixelRatio: 1, requestAnimationFrame() {}, localStorage: { getItem() { return null; }, setItem() {} },
  addEventListener: new Element('window').addEventListener.bind({ handlers: {} }),
});
const flush = () => new Promise(resolve => setImmediate(resolve));

async function main() {
  vm.runInContext(fs.readFileSync(bootFile, 'utf8'), scope, { filename: bootFile });
  await flush();
  if (process.argv.includes('--without-assets')) {
    assert(!scope.fixture);
    assert.match(elements.get('loading').children[0].textContent, /AGO_Starter_Assets\.zip/);
    console.log('Missing resource pack shows install instructions.');
    return;
  }
  const app = scope.fixture;
  assert.equal(app.data.localProfiles.length, 0);
  assert(!Object.hasOwn(app.data.items, 'favorites'));
  assert.equal(app.map.id, app.data.startMap);
  console.log('Initial map', app.map.id, 'scripts', requested.join(', '), 'simulated Image requests', images.size);
  assert(app && !app.busy, elements.get('loading').textContent);
  assert.equal(app.data.maps.length, 438);
  assert.deepEqual(requested.filter(name => name !== bootTag[3]), ['core.js', `map-${app.data.startMap}.js`]);

  const destination = app.data.maps.find(row => row.id === 2);
  assert(!destination.background, 'Other maps remain summaries at startup');
  failOnce.add('map-2.js');
  await app.visit(2);
  assert.equal(app.busy, true);
  elements.get('loading').children[0].children[0].handlers.click();
  await flush();
  assert.equal(app.busy, false);
  assert.equal(app.map, destination, 'Hydration preserves the map list reference');
  assert(destination.background);

  assert(app.openNativeBag());
  assert(!requested.includes('catalog.js'), 'Opening the regular bag does not fetch the full catalog');
  assert(app.openNativeItemCatalog());
  await flush();
  assert.equal(app.data.testArena.catalog.length, app.data.testArena.catalogCount);
  app.closeNativeInventoryUI();

  assert(app.openMonsterBook());
  await flush();
  assert.equal(app.data.monsterBook.monsters.length, 387);
  assert.equal(app.book.list.children.length, 18);
  app.book.dialog.close();

  const npc = app.map.npcs.find(row => {
    const preview = row.dialoguePreview;
    return preview && app.data.npcDialogueMenus[preview.library]?.[preview.root];
  });
  assert(npc, 'The fixture town has a dialogue preview');
  app.placeAt(npc);
  assert(app.openNpcConversation(npc));
  assert(!requested.includes('npc-dialogue.js'), 'The initial conversation does not fetch optional branches');
  const dialogue = elements.get('npc-answers').children.find(button => button.textContent === '對話選項（預覽）');
  assert(dialogue);
  dialogue.handlers.click();
  await flush();
  assert(app.data.npcDialogueLibraries);
  assert.notEqual(elements.get('npc-answers').children[0], dialogue);
  elements.get('npc-dialog').close();

  assert(app.professionVisualsDeferred());
  assert(await app.switchLocalProfession(4));
  assert(await app.equipProfessionWeapon('W05'));
  assert(!requested.includes('profession-visuals.js'));
  assert(await app.prepareProfessionSkill(11336));
  assert(app.data.professionSkills.visuals);
  assert.equal(requested.filter(name => name === 'profession-visuals.js').length, 1);
  console.log('Preview boot, map retry, bag, catalogs, dialogue and skill visuals passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
