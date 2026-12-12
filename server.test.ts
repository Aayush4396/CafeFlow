import test from 'node:test';
import assert from 'node:assert/strict';
import { cafeState } from './src/backend/state.ts';
import { runDiscreteEventSimulation } from './src/backend/simulationEngine.ts';
import { getAiBottleneckAdvice, hasConfiguredGeminiKey } from './src/backend/geminiAdvisor.ts';

test('hasConfiguredGeminiKey ignores empty and placeholder keys', () => {
  assert.equal(hasConfiguredGeminiKey(''), false);
  assert.equal(hasConfiguredGeminiKey('   '), false);
  assert.equal(hasConfiguredGeminiKey('MY_GEMINI_API_KEY'), false);
  assert.equal(hasConfiguredGeminiKey('real-test-key'), true);
});

test('getAiBottleneckAdvice degrades gracefully to heuristic when placeholder key is set', async () => {
  const prev = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'MY_GEMINI_API_KEY';
  try {
    const loads = cafeState.getStationLoads();
    const advice = await getAiBottleneckAdvice(loads);
    assert.ok(advice.summary.length > 0);
    assert.ok(['ESPRESSO', 'BATCH_BREW', 'BAKERY', 'NONE'].includes(advice.criticalStation));
    assert.ok(advice.operationalActions.length > 0);
  } finally {
    if (prev === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prev;
  }
});

test('cafeState.addOrder validates quantities and computes totals accurately', () => {
  assert.throws(
    () =>
      cafeState.addOrder({
        customerName: 'Bad Qty',
        channel: 'MOBILE',
        items: [{ menuItemId: 'item-espresso-1', quantity: -2 }]
      }),
    /integer between 1 and 50/
  );

  assert.throws(
    () =>
      cafeState.addOrder({
        customerName: 'Unknown Item',
        channel: 'MOBILE',
        items: [{ menuItemId: 'does-not-exist', quantity: 1 }]
      }),
    /Menu item not found/
  );

  const created = cafeState.addOrder({
    customerName: 'Test Guest',
    channel: 'MOBILE',
    items: [{ menuItemId: 'item-brew-1', quantity: 2 }]
  });
  assert.equal(created.totalPrice, 8.5);
  assert.equal(created.status, 'QUEUED');

  const updated = cafeState.updateOrderStatus(created.id, 'IN_PREP');
  assert.equal(updated.status, 'IN_PREP');
});

test('runDiscreteEventSimulation returns finite wait metrics and timeline samples', () => {
  const sim = runDiscreteEventSimulation({
    arrivalRatePerHour: 120,
    cashierCount: 2,
    baristaCountEspresso: 2,
    baristaCountBrew: 1,
    baristaCountBakery: 1,
    digitalAdoptionRate: 0.45,
    smartRoutingEnabled: true,
    durationMinutes: 60
  });
  assert.ok(Number.isFinite(sim.fifoResult.avgWaitTimeMinutes));
  assert.ok(Number.isFinite(sim.smartResult.avgWaitTimeMinutes));
  assert.equal(sim.timelineSample.length, 12);
});
