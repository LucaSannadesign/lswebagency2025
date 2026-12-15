import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareTrainingLead } from '../src/lib/formationLead.mjs';

const sample = {course:'ai-professional', profile:'professionista', name:'Test Demo', email:'TEST@example.invalid', privacyNoticeAcknowledged:true, goal:'Esempio'};
const cases = [
 ['valid',()=>assert.equal(prepareTrainingLead(sample).lead.service_interest,'Formazione · AI Professional')],
 ['email normalization',()=>assert.equal(prepareTrainingLead(sample).lead.email,'test@example.invalid')],
 ['invalid course',()=>assert.equal(prepareTrainingLead({...sample,course:'constructor'}).field,'course')],
 ['invalid email',()=>assert.equal(prepareTrainingLead({...sample,email:'a@b'}).field,'email')],
 ['privacy',()=>assert.equal(prepareTrainingLead({...sample,privacyNoticeAcknowledged:'true'}).field,'privacy')],
 ['honeypot',()=>assert.equal(prepareTrainingLead({...sample,website:'spam'}).field,'honeypot')],
 ['B2B organization required',()=>assert.equal(prepareTrainingLead({...sample,course:'collaborazioni',profile:'ente'}).field,'organization')],
 ['valid B2B',()=>assert.equal(prepareTrainingLead({...sample,course:'collaborazioni',profile:'ente',organization:'Ente Demo'}).ok,true)],
 ['goal limit',()=>assert.equal(prepareTrainingLead({...sample,goal:'a'.repeat(501)}).field,'goal')],
 ['marketing never enabled',()=>assert.equal(JSON.parse(prepareTrainingLead({...sample,marketingOptIn:true}).lead.notes).marketingOptIn,false)],
 ['control chars',()=>assert.equal(prepareTrainingLead({...sample,name:'Demo\nTest'}).field,'name')],
 ['company on a course needs organization',()=>assert.equal(prepareTrainingLead({...sample,profile:'azienda'}).field,'organization')],
 ['public body on a course needs organization',()=>assert.equal(prepareTrainingLead({...sample,profile:'ente',organization:' '}).field,'organization')],
 ['company with organization accepted',()=>assert.equal(prepareTrainingLead({...sample,profile:'azienda',organization:'Impresa Demo'}).ok,true)],
 ['individual needs no organization',()=>assert.equal(prepareTrainingLead({...sample,profile:'privato'}).ok,true)],
 ['no sales value',()=>assert.equal(prepareTrainingLead(sample).lead.estimated_value,0)],
];
for (const [name, run] of cases) test(name,run);
