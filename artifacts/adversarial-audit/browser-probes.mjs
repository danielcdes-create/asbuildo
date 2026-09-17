import fs from 'node:fs';
import {chromium} from 'playwright';
import {createAsbuildoServer} from '../../scripts/dev-server.mjs';
const out=[];
const server=createAsbuildoServer({sessionToken:'adversarial-local-test'});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try {
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
 await ctx.route('**/js/app.js',route=>route.fulfill({contentType:'application/javascript',body:"import {createAppContext} from '/js/app/createAppContext.js';import {createDomShell} from '/js/app/shell/domShell.js';const ctx=createAppContext(),ui=createDomShell(ctx);window.audit={ctx,ui};ui.wire();"}));
 const page=await ctx.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const url=`http://127.0.0.1:${server.address().port}`;
 await page.goto(url); await page.waitForFunction(()=>window.audit);
 await page.evaluate(async()=>{
 const {createSession,recordTripleMeasure}=await import('/js/domain/session.js');
 const {mergeMeasureRevisions}=await import('/js/domain/measureConflicts.js');
 let s=createSession();s.roomName='Auditoria';s.guideViewMode='list';
 const c=document.createElement('canvas');c.width=c.height=40;
 s.widePhotos=[{id:'photo_a',dataUrl:c.toDataURL(),fileName:'sintetica.png',addedAt:s.createdAt}];
 const a=recordTripleMeasure(s,'wall_1_length','3000','3000','3000').session;
 const b=recordTripleMeasure(s,'wall_1_length','3100','3100','3100').session;
 s={...s,...mergeMeasureRevisions(s,a,b)};
 window.audit.ctx.store.setState({session:s});window.audit.ui.persist();window.audit.ui.renderIntake();window.audit.ui.setStageVisibility();document.getElementById('onboarding-dialog')?.close?.();
 });
 await page.click('#badge-review'); if (!(await page.locator('#panel-review').isVisible())) await page.click('#btn-to-review'); await page.waitForSelector('#panel-review:not(.hidden)');
 out.push({id:'review-conflict',conflictCount:await page.evaluate(()=>Object.keys(window.audit.ctx.store.getState().session.measureConflicts).length),visibleWarning:/conflito/i.test(await page.locator('#panel-review').innerText()),resolutionButtons:await page.getByRole('button',{name:/Medida em conflito/}).count()});
 await page.screenshot({path:'artifacts/adversarial-audit/review-conflict-mobile.png',fullPage:true});
 await page.click('#badge-intake');
 await page.click('#survey-project-create summary');await page.fill('#survey-project-new-name','Projeto adversarial');await page.click('#survey-project-add');
 await page.fill('#survey-project-notes','Anotação antes de recarregar');
 await page.reload();await page.waitForFunction(()=>window.audit);
 out.push({id:'project-notes-reload',value:await page.locator('#survey-project-notes').inputValue()});
 await page.selectOption('#survey-project-select','whole');
 const id=await page.evaluate(()=>window.audit.ctx.store.getState().session.id);
 const page2=await ctx.newPage();await page2.goto(url);await page2.waitForFunction(()=>window.audit);
 await page.fill('#room-name','Nome novo na aba A'); await page.waitForTimeout(800);
 out.push({id:'tab-rename-receive',a:await page.locator('#room-name').inputValue(),b:await page2.locator('#room-name').inputValue()});
 await page2.fill('#description','Outra edição na aba B');await page2.waitForTimeout(900);
 out.push({id:'tab-rename-overwrite',stored:await page2.evaluate(async(id)=>{const {loadSessionById}=await import('/js/domain/sessionLibrary.js');return loadSessionById(id).roomName;},id)});
 await page2.close();
 await page.evaluate(async()=>{const {ctx,ui}=window.audit;const s=ctx.store.getState().session;ctx.store.setState({session:{...s,settings:{...s.settings,locale:'en-US'}}});ui.persist();ui.renderIntake();ui.setStageVisibility();});
 out.push({id:'project-i18n',text:(await page.locator('#survey-project-panel').innerText()).slice(0,250)});
 for(const mode of ['wizard','list','pro']){
 await page.click('#badge-intake');await page.click('#btn-capture-mode-'+mode);await page.click('#btn-start');
 const main=await page.evaluate(()=>({width:window.innerWidth,scroll:document.documentElement.scrollWidth}));
 out.push({id:'viewport-'+mode,...main});
 await page.screenshot({path:`artifacts/adversarial-audit/${mode}-mobile.png`,fullPage:true});
 }
 out.push({id:'page-errors',errors});
} finally {await browser?.close?.();await new Promise(r=>server.close(r));fs.writeFileSync('artifacts/adversarial-audit/browser-results.json',JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2));}


