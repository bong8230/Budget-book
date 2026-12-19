type Converted =
  | { kind: 'invalid' }
  | { kind: 'test'; eventId: string }
  | { kind: 'import'; eventId: string; body: { text: string; source: 'notification' | 'sms'; received_at: string; app: string } };

const clip = (value: string, length: number) => value.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');

/** null은 기존 /api/import 형식이다. 저장할 필드만 새 객체로 옮긴다. */
export function convertMessage487(input: Record<string, unknown>): Converted | null {
  if (!('message_type' in input && 'schema_version' in input)) return null;
  const { message_type: type, event_id: eventId, occurred_at: receivedAt, source, source_name: name, text } = input;
  if (input.schema_version !== 1 || typeof eventId !== 'string' || !eventId.trim() ||
      typeof text !== 'string' || text.length > 10000) return { kind: 'invalid' };
  if (type === 'test') return { kind: 'test', eventId };
  if ((type !== 'notification' && type !== 'sms') || typeof receivedAt !== 'string' ||
      !Number.isFinite(Date.parse(receivedAt)) || typeof source !== 'string' || !source.trim()) return { kind: 'invalid' };

  const title = type === 'notification' && typeof input.title === 'string' ? input.title.trim() : '';
  const content = text.trim().replace(/\r\n?/g, '\n');
  const combined = title && !content.replace(/\s+/g, ' ').includes(title.replace(/\s+/g, ' '))
    ? [title, content].filter(Boolean).join('\n') : content;
  if (!combined || combined.length > 10000) return { kind: 'invalid' };
  const label = typeof name === 'string' ? name.trim() : '';
  const pkg = source.trim();
  // 한쪽 값이 길어도 이름과 패키지명 둘 다 매칭에 쓸 수 있도록 자리를 남긴다.
  const prefix = clip(label, Math.max(100, 199 - pkg.length));
  const app = label && label !== pkg ? clip(prefix + ' ' + pkg, 200) : clip(pkg, 200);
  return { kind: 'import', eventId, body: { text: combined, source: type, received_at: receivedAt, app } };
}
