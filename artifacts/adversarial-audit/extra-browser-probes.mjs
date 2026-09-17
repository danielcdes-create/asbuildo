import fs from 'node:fs';
import {chromium} from 'playwright';
import {createAsbuildoServer} from '../../scripts/dev-server.mjs';
const out=[];let browser;const server=createAsbuildoServer({sessionToken:'extra-local-audit'});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 browser=await chromium.launch({headless:true});const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});page.setDefaultTimeout(60000);
 await page.route('**/js/app.js',route=>route.fulfill({contentType:'application/javascript',body:"import {createAppContext} from '/js/app/createAppContext.js';import {createDomShell} from '/js/app/shell/domShell.js';const ctx=createAppContext(),ui=createDomShell(ctx);window.audit={ctx,ui};ui.wire();"}));
 await page.goto(`http://127.0.0.1:${server.address().port}`);await page.waitForFunction(()=>window.audit);
 await page.evaluate(async()=>{const {createSession,recordTripleMeasure}=await import('/js/domain/session.js');const {ctx,ui}=window.audit;let s=createSession();s.roomName='Teste sintético';s.guideViewMode='list';const c=document.createElement('canvas');c.width=c.height=50;s.widePhotos=[{id:'wide01',dataUrl:c.toDataURL(),fileName:'audit.png',addedAt:s.createdAt}];s=recordTripleMeasure(s,'wall_1_length',3000,3000,3000).session;ctx.store.setState({session:s});ui.persist();ui.renderIntake();ui.setStageVisibility();});
 await page.click('#btn-start');await page.click('#btn-to-review');await page.waitForSelector('#panel-review:not(.hidden)');
 const link=page.locator('#trade-completeness-list [role=button]').first();
 if(await link.count()){
 const label=await link.innerText();await link.focus();await page.keyboard.press('Enter');await page.waitForTimeout(300);const afterKey=await page.evaluate(()=>window.audit.ctx.store.getState().session.stage);
 await link.click();await page.waitForTimeout(300);const afterClick=await page.evaluate(()=>window.audit.ctx.store.getState().session.stage);out.push({id:'trade-keyboard',label,afterKey,afterClick});
 }
 await page.evaluate(()=>window.audit.ui.openGuideAtStepId('wall_1_length'));
 await page.locator('#r1').fill('4200');await page.locator('#r2').fill('4200');await page.locator('#r3').fill('4200');
 await page.evaluate(()=>{window.auditOldSet=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key.startsWith('asbuildo_'))throw new DOMException('Audit quota full','QuotaExceededError');return window.auditOldSet.call(this,key,value);};});
 await page.click('#btn-field-confirm');await page.waitForTimeout(300);
 out.push({id:'save-failure-ui',...await page.evaluate(()=>{const s=window.audit.ctx.store.getState();return {step:s.session.currentStepId,value:s.session.measures.wall_1_length.asBuiltMm,error:s.lastStorageError,form:document.getElementById('r1').value};})});
 await page.screenshot({path:'artifacts/adversarial-audit/save-failure-mobile.png',fullPage:false});
 await page.evaluate(()=>Storage.prototype.setItem=window.auditOldSet);
 await page.reload();await page.waitForFunction(()=>window.audit);out.push({id:'save-failure-reload',value:await page.evaluate(()=>window.audit.ctx.store.getState().session.measures.wall_1_length.asBuiltMm)});
}finally{await browser?.close();await new Promise(r=>server.close(r));console.log(JSON.stringify(out,null,2));fs.writeFileSync('artifacts/adversarial-audit/extra-browser-results.json',JSON.stringify(out,null,2));}
