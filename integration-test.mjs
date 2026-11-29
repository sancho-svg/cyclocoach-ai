import assert from 'node:assert/strict';import {currentWeight,targetAdvice} from './tracking.mjs';
const t={weights:[{date:'2026-01-01',kg:80},{date:'2026-02-01',kg:79}],targets:[{kind:'km',start:'2026-01-01',end:'2026-01-31',target:100}]};
assert.equal(currentWeight(t,'2026-01-15',90),80);assert.equal(currentWeight(t,'2025-01-01',90),90);assert.match(targetAdvice(t,[{date:'2026-01-10',summary:{km:50}}],'2026-01-15')[0],/50 %/);assert.equal(targetAdvice(t,[],'2026-02-01').length,0);assert.match(targetAdvice(t,[],'2026-01-15')[0],/insuffisantes/);
