import assert from 'node:assert/strict';
import test from 'node:test';
import { formatNetworkOperatorLabel } from '../src/services/networkMonitoring';

test('formatNetworkOperatorLabel returns Unverified for missing, blank, or placeholder operator names', () => {
  const unverifiedInputs: Array<string | null | undefined> = [
    null,
    undefined,
    '',
    '   ',
    'unknown',
    'Unknown',
    'UNKNOWN',
    'unavailable',
    'null',
    'undefined',
    'n/a',
    'N/A',
  ];

  for (const input of unverifiedInputs) {
    assert.equal(
      formatNetworkOperatorLabel(input),
      'Unverified',
      `Expected ${JSON.stringify(input)} to format as Unverified`,
    );
  }
});

test('formatNetworkOperatorLabel trims and preserves verified operator names', () => {
  assert.equal(formatNetworkOperatorLabel('MTN'), 'MTN');
  assert.equal(formatNetworkOperatorLabel('  Airtel NG  '), 'Airtel NG');
  assert.equal(formatNetworkOperatorLabel('Glo Mobile'), 'Glo Mobile');
});
