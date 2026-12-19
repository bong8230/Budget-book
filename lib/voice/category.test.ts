import { expect, it } from 'vitest';
import type { Category, PaymentMethod, Rule } from '@/lib/db/types';
import { resolveVoiceEntry } from './category';
import { parseVoice } from './parse';

const categories: Category[] = ['생활', '식비', '카페·간식'].map(name => ({ id: name, name, type: 'expense', ledger_id: 'l' }));
const rule: Rule = { id: 'r', ledger_id: 'l', keyword: '마트', category_id: '생활', payment_method_id: 'rule-card', set_type: null, auto_accept: false, created_by: null, created_at: '' };
const method: PaymentMethod = { id: 'card', ledger_id: 'l', name: '우리', kind: 'card', owner_id: null, keywords: ['우리카드'], archived_at: null, created_at: '' };

function resolve(text: string, rules: Rule[] = [], methods: PaymentMethod[] = []) {
  const today = '2026-01-01';
  return resolveVoiceEntry(text, today, parseVoice(text, today)!, categories, rules, methods);
}

it('keeps the rule category and prefers the explicitly spoken payment keyword', () => {
  expect(resolve('마트에서 식비 우리카드 3000원', [rule], [method])).toMatchObject({ categoryId: '생활', paymentMethodId: 'card' });
});
it('uses explicit categories before hints, and matches payment independently', () => {
  expect(resolve('마트에서 생활 우리카드 3000원', [], [method])).toMatchObject({ categoryId: '생활', paymentMethodId: 'card' });
  expect(resolve('카페에서 3000원 결제').categoryId).toBe('카페·간식');
  expect(resolve('마트에서 3000원 받았어').categoryId).toBeNull();
});
it('leaves issuer shorthand empty when two active cards match', () => {
  const cards = ['신한 신용카드', '신한 체크카드'].map(name => ({ ...method, name, id: name, keywords: [] }));
  const text = '신한카드로 행복 약국에서 5000원 결제';
  expect(resolve(text, [rule], cards)).toMatchObject({ merchant: '행복 약국', title: '행복 약국', paymentMethodId: null });
  expect(resolve(text, [], [cards[0], { ...cards[1], archived_at: '2026-01-01' }]).paymentMethodId).toBe(cards[0].id);
});

it.each(['신한 신용카드', '삼성 신용카드', '토스 체크카드', '온누리상품권', '현금', '지역화폐', '이체'])(
  'recognizes the ledger name %s without a keyword or rule', name => {
    const text = `행복 약국 ${name} 5000원 결제`;
    expect(resolve(text, [], [{ ...method, name, keywords: [] }])).toMatchObject({ title: '행복 약국', paymentMethodId: 'card' });
  },
);
