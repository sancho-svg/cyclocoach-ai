import assert from 'node:assert/strict';import {schedule} from './calendar.mjs';
const now='2026-11-29T14:00:00Z', a={'2026-11-28':90,'2026-11-29':90,'2026-11-30':90,'2026-12-01':90};
const p=schedule([],a,{now});assert.equal(p[0].state,'passé sans sortie importée');assert.equal(p[1].plan.A.minutes,90);assert.equal(p[2].plan.A.minutes,0);assert.equal(p[3].plan.A.minutes,90);assert.equal(schedule([],a,{now,pain:true})[1].plan.A.minutes,0);assert.equal(schedule([{date:now,summary:{km:50,seconds:7200}}],a,{now})[1].state,'réalisé');console.log('Calendrier: 6 assertions réussies');
