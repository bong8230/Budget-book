import type { PaymentMethod } from '@/lib/db/types';

/** 결제수단을 말한 구간만 걷어낸다. 같은 표현이 여러 수단을 가리키면 선택하지 않는다. */
export function spokenPayment(text: string, methods: PaymentMethod[]) {
  const aliases = new Map<string, Set<string>>();
  for (const method of methods) {
    if (method.archived_at) continue;
    const name = method.name.normalize('NFKC').replace(/\s+/g, '');
    const names = [name, ...method.keywords];
    if (method.kind === 'card' && name.endsWith('카드')) {
      names.push('카드');
      const card = name.match(/^(.*)(신용카드|체크카드)$/);
      if (card) names.push(card[1] + '카드', card[2]);
    }
    for (const alias of names) {
      const key = alias.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
      if (!key) continue;
      const ids = aliases.get(key) ?? new Set<string>();
      ids.add(method.id);
      aliases.set(key, ids);
    }
  }
  const input = text.normalize('NFKC');
  if (!aliases.size) return { text: input, paymentMethodId: undefined };
  const alternatives = [...aliases.keys()].sort((a, b) => b.length - a.length).map(alias =>
    [...alias].map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'),
  );
  const pattern = new RegExp("(?<![\\p{L}\\p{N}])(" + alternatives.join('|') +
    ")(?:\\s*(?:으로|로|이나|나|하고|와|과))?(?=$|[\\s\\p{P}]|결제)", 'giu');
  const ids = new Set<string>();
  let cleaned = '';
  let end = 0;
  for (const match of input.matchAll(pattern)) {
    const gap = input.slice(end, match.index);
    cleaned += end && /^(?:또는|혹은|아니면)$/.test(gap.trim()) ? ' ' : gap + ' ';
    for (const id of aliases.get(match[1].replace(/\s+/g, '').toLowerCase())!) ids.add(id);
    end = match.index + match[0].length;
  }
  return {
    text: cleaned + input.slice(end),
    // undefined: 말하지 않아서 규칙을 적용한다. null: 여러 후보라 비워 둔다.
    paymentMethodId: ids.size === 0 ? undefined : ids.size === 1 ? [...ids][0] : null,
  };
}
