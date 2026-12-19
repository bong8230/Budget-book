import { expect, it } from 'vitest';
import { convertMessage487 } from './message487';

const sample = {
  schema_version: 1, event_id: 'event', occurred_at: '2026-12-19T00:00:00Z', message_type: 'notification',
  source: 'com.example.wallet', source_name: '시험 지갑', title: '행복 약국 3000원', text: '행복 약국 3000원',
};

it.each([sample.title, `카드 승인\n${sample.title}`])('keeps a title already present in the notification', text => {
  expect(convertMessage487({ ...sample, text })).toMatchObject({ kind: 'import', body: { text } });
});

it('copies SMS text without sender, title or images', () => {
  const sms = { ...sample, message_type: 'sms', source: 'android', sender: 'private', title: 'unused', images: ['image'] };
  expect(convertMessage487(sms)).toEqual({ kind: 'import', eventId: 'event', body: {
    source: 'sms', text: sample.text, received_at: sample.occurred_at, app: '시험 지갑 android',
  } });
});

it('preserves both app identifiers in a bounded label', () => {
  const result = convertMessage487({ ...sample, source_name: '가'.repeat(220), source: 'pkg.'.repeat(80) });
  expect(result?.kind).toBe('import');
  if (result?.kind !== 'import') throw new Error('expected import');
  expect(result.body.app.length).toBeLessThanOrEqual(200);
  expect(result.body.app).toMatch(/^가+ pkg\./);
});

it('rejects invalid versions, broken timestamps and a missing confirmation id', () => {
  for (const patch of [{ schema_version: 2 }, { occurred_at: '' }, { event_id: '' }]) {
    expect(convertMessage487({ ...sample, ...patch })).toEqual({ kind: 'invalid' });
  }
});
