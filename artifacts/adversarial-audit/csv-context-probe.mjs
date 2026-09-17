import fs from 'node:fs';
import {createSession} from '../../js/domain/session.js';
import {addSurveyProject, projectSteps} from '../../js/domain/surveyProjects.js';
import {exportMeasuresCsv} from '../../js/domain/export.js';
const s=addSurveyProject({...createSession(),roomName:'Suite Auditada',workName:'Obra Auditada'},{name:'Cortina Auditada',kind:'curtain'});
const csv=exportMeasuresCsv(s,projectSteps(s));
const r={id:'csv-project-context',work:csv.includes('Obra Auditada'),room:csv.includes('Suite Auditada'),project:csv.includes('Cortina Auditada'),sessionId:csv.includes(s.id)};
console.log(r);fs.writeFileSync('artifacts/adversarial-audit/csv-context-result.json',JSON.stringify(r,null,2));
