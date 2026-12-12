import test from 'node:test';
import assert from 'node:assert/strict';
import {groupCandles} from '../public/charts.js';

test('five-minute bars use UTC boundaries, chronological opens and closes, extremes and summed volume',()=>{
  const rows=[[120,3,6,2,4,10],[240,4,8,1,7,5],[300,9,10,5,6,4],[900,1,2,1,2,8]];
  assert.deepEqual(groupCandles(rows,300),[[0,3,8,1,7,15],[300,9,10,5,6,4],[900,1,2,1,2,8]]);
  assert.deepEqual(groupCandles(rows,60),rows);
});
