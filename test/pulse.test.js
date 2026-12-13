import test from 'node:test';
import assert from 'node:assert/strict';
import {marketEvents} from '../public/analysis.js';
import {priceAxis} from '../public/charts.js';
test('zoom retains readable ticks for a narrow price band',()=>{
  const axis=priceAxis(100,100.002,true);
  assert.ok(new Set(axis.ticks.map(axis.label)).size>=3);
});

test('pulse compares five minutes against the preceding eleven intervals',()=>{
  const market={pool:'a',volume5:3000,volume60:14000,move5:2.99};
  assert.deepEqual(marketEvents([market]),[{market,move:null,burst:3}]);
  assert.deepEqual(marketEvents([{...market,volume5:2999}]),[]);
});
test('pulse keeps declines, flags both rules once and ignores missing or inconsistent volumes',()=>{
  const down={move5:-3},both={move5:5,volume5:1000,volume60:2100};
  const rows=[down,both,{}, {volume5:999,volume60:1000},{volume5:5000,volume60:5000},
    {volume5:10000,volume60:10},{move5:null,volume60:5000},{move5:NaN}];
  assert.deepEqual(marketEvents(rows),[{market:both,move:5,burst:10},{market:down,move:-3,burst:null}]);
});
