/** 확인 대기에서 '앞으로도 무시'로 막은 알림 */
export type ImportBlock = { kind: 'sender' | 'shape'; app_name: string | null; value: string };

// 네이버페이 알림 앞의 보이지 않는 글자(‎) 같은 것
const clean = (text: string) => text.replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '');

/** 보낸 곳: 알림 첫 줄(은행 이름, 단톡방 이름). 없으면 null */
export function importSender(text: string): string | null {
  const first = clean(text).split(/\r?\n/).map(line => line.trim()).find(Boolean);
  return first && first.length <= 100 ? first : null;
}

/** 문장 모양: 숫자만 빼고 같으면 같은 모양 */
export function importShape(text: string): string {
  return clean(text).replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 2000);
}

export function blockValue(kind: ImportBlock['kind'], text: string): string | null {
  return kind === 'sender' ? importSender(text) : importShape(text) || null;
}

export function isBlocked(blocks: ImportBlock[], app: string | null | undefined, text: string): boolean {
  const sender = importSender(text), shape = importShape(text);
  return blocks.some(b => (b.app_name ?? null) === (app ?? null) && b.value === (b.kind === 'sender' ? sender : shape));
}
