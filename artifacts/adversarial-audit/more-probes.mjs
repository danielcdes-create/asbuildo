import fs from 'node:fs';
import {createSession,recordTripleMeasure} from '../../js/domain/session.js';
import {addSurveyProject,updateSurveyProject,selectSurveyProject} from '../../js/domain/surveyProjects.js';
import {saveSessionToLibrary,loadSessionById} from '../../js/domain/sessionLibrary.js';
const results=[];
for(const precisionMm of [1,5,10]){
 const s=createSession({settings:{precisionMm}});
 const m=recordTripleMeasure(s,'wall_1_length','1008','1008','1008').session.measures.wall_1_length;
 results.push({id:'safe-rounding',precisionMm,minMm:m.minMm,safeMm:m.safeMm,asBuiltMm:m.asBuiltMm});
}
let s=createSession();s.guideViewMode='pro';s.currentStepId='pro_wall_1_length';
s=addSurveyProject(s,{name:'Nicho',kind:'niche'});
s=selectSurveyProject(updateSurveyProject(s,{archived:true}),'whole');
results.push({id:'archive-resume-pro',mode:s.guideViewMode,step:s.currentStepId,whole:s.surveyProjects.find(p=>p.id==='whole')});
const data=new Map();const storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k),key:i=>[...data.keys()][i],get length(){return data.size}};
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const old=createSession();old.widePhotos=[{id:'photo1',fileName:'one.png',dataUrl:png,addedAt:old.createdAt}];
saveSessionToLibrary(old,storage);
const fresh={...old,widePhotos:[...old.widePhotos,{id:'photo2',fileName:'two.png',dataUrl:'data:image/png;base64,'+Buffer.concat([Buffer.from(png.split(',')[1],'base64'),Buffer.from([0])]).toString('base64'),addedAt:old.createdAt}]};
saveSessionToLibrary(fresh,storage);const before=loadSessionById(old.id,storage).widePhotos.map(p=>p.id);
saveSessionToLibrary({...old,basicDescription:'Outra aba'},storage);const after=loadSessionById(old.id,storage).widePhotos.map(p=>p.id);
results.push({id:'tab-photo-loss',before,after});
console.log(JSON.stringify(results,null,2));fs.writeFileSync('artifacts/adversarial-audit/more-results.json',JSON.stringify(results,null,2));

