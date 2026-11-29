import assert from 'node:assert/strict';import {sessionScore} from './report.mjs';
const s={minutes:90,km:[30,36],gain:[200,350],hr:[120,140]};const r={summary:{seconds:5400,km:34,gain:300}};
assert.equal(sessionScore(s,r),10);assert.equal(sessionScore(s,{summary:{...r.summary,gain:380}}),8);assert.equal(sessionScore(s,{summary:{...r.summary,seconds:7200}}),5);assert.equal(sessionScore(null,r),null);assert.equal(sessionScore(s,{summary:{...r.summary,gain:undefined}}),null);assert.equal(sessionScore({...s,minutes:0},r),null);console.log('6 scénarios de notation validés');
