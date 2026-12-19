import type { Category, PaymentMethod, Rule } from '@/lib/db/types';
import { suggestCategory } from '@/lib/categorize';
import { parseVoice } from './parse';
import { spokenPayment } from './payment';

function guessCategory(text: string, merchant: string | null, type: Category['type'], categories: Category[], rules: Rule[], history?: Map<string, string>) {
  const guess = suggestCategory({ text, merchant, type, categories, rules, methods: [], history });
  // In spoken input an explicitly named category takes precedence over a dictionary hint.
  if (guess.source !== 'rule' && guess.source !== 'history') {
    const input = text.normalize('NFKC').toLowerCase();
    const explicit = categories.filter(c => c.type === type && input.includes(c.name.normalize('NFKC').toLowerCase()))
      .sort((a, b) => b.name.length - a.name.length)[0];
    if (explicit) return { categoryId: explicit.id, paymentMethodId: guess.paymentMethodId };
  }
  return { categoryId: guess.categoryId, paymentMethodId: guess.paymentMethodId };
}

export function resolveVoiceEntry(text: string, today: string, parsed: NonNullable<ReturnType<typeof parseVoice>>,
  categories: Category[], rules: Rule[], methods: PaymentMethod[], history?: Map<string, string>) {
  const spoken = spokenPayment(text, methods);
  const description = spoken.paymentMethodId === undefined ? parsed : parseVoice(spoken.text, today) ?? parsed;
  const guess = guessCategory(text, description.merchant, parsed.type, categories, rules, history);
  return {
    title: description.memo, merchant: description.merchant, categoryId: guess.categoryId,
    paymentMethodId: spoken.paymentMethodId === undefined ? guess.paymentMethodId : spoken.paymentMethodId,
  };
}
