import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const file = new URL('../apps/extension/.output/chrome-mv3/manifest.json', import.meta.url);
test('TC-BUILD-002 Chrome MV3 foundation uses only approved permissions', () => {
  const m = JSON.parse(readFileSync(file));
  assert.equal(m.manifest_version, 3);
  assert.equal(m.version, JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).version);
  assert.equal(m.minimum_chrome_version, '121');
  assert.deepEqual(m.permissions.sort(), ['declarativeNetRequest', 'storage']);
  assert.deepEqual(m.host_permissions.sort(), ['http://*/*', 'https://*/*']);
  assert.equal(m.background.type, 'module');
  assert.equal(m.content_scripts[0].run_at, 'document_start');
  assert.notEqual(m.content_scripts[0].all_frames, true);
  assert.equal(m.content_scripts[0].css, undefined);
  assert.equal(m.name, "Clear Web Extension (Development)");
  assert.deepEqual(m.declarative_net_request.rule_resources.map(r=>r.id).sort(), ["ads-core","ads-optional","privacy-core","vn-core"]);
  const report=JSON.parse(readFileSync(new URL("rules/compilation-report.json",file)));
  let coreCount=0;
  for (const r of m.declarative_net_request.rule_resources) {
    const [source,group]=r.id.split("-");
    const count=JSON.parse(readFileSync(new URL(r.path,file))).length;
    assert.ok(count>0);
    assert.equal(count,report.sources.find(s=>s.id===source).counts[group]);
    if(group==="core"){
      coreCount+=count;
      const rules=JSON.parse(readFileSync(new URL(r.path,file)));
      const docs=JSON.parse(readFileSync(new URL("rules/"+source+"-documents.json",file)));
      assert.deepEqual(docs,rules.filter(r=>r.action.type==="allowAllRequests").map(r=>r.condition.urlFilter));
    }
    assert.equal(r.enabled, r.id.endsWith("-core"));
  }
  assert.ok(coreCount<=30000);
  assert.ok(m.action.default_popup);
  assert.ok(m.options_ui.page);
});
