import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { dayUrl } from '@/components/format';
import { importTime, parseNotification } from '@/lib/import/parse';
import { importHash } from '@/lib/import/dedupe';
import { isBlocked, type ImportBlock } from '@/lib/import/block';
import { isKakao, isKakaoMoney } from '@/lib/import/kakao';
import { convertMessage487 } from '@/lib/import/message487';
import { notifyUsers } from '@/lib/push/notify';
import { classifyTransfer, matchRule, ruleCoversMerchant } from '@/lib/rules/match';
import { suggestCategory } from '@/lib/categorize';
import { listCategories, merchantCategoryHistory } from '@/lib/db/queries';
export const runtime = 'nodejs';
const maxBytes = 2 * 1024 * 1024;

async function readBody(request: Request): Promise<Record<string, unknown> | NextResponse> {
  const tooLarge = () => NextResponse.json({ error: 'Request too large' }, { status: 413 });
  const invalid = () => NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  if (Number(request.headers.get('content-length')) > maxBytes) return tooLarge();
  try {
    const reader = request.body?.getReader();
    if (!reader) return invalid();
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) { await reader.cancel(); return tooLarge(); }
      chunks.push(value);
    }
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
    return parsed;
  } catch { return invalid(); }
}

export async function POST(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1];
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const hash = createHash('sha256').update(token).digest('hex');
  const { data: device, error } = await db.from('device_tokens').select('id,ledger_id,owner_id,revoked_at').eq('token_hash', hash).maybeSingle();
  if (error || !device || device.revoked_at) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const input = await readBody(request);
  const converted = input instanceof NextResponse ? null : convertMessage487(input);
  if (converted?.kind !== 'test') {
    const { data: allowed, error: limitError } = await db.rpc('consume_import_limit', { target_device: device.id });
    if (limitError) return NextResponse.json({ error: 'Unable to check rate limit' }, { status: 503 });
    if (!allowed) return NextResponse.json({ error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': '60' } });
  }
  await db.from('device_tokens').update({ last_used_at: new Date().toISOString() }).eq('token_hash', hash).is('revoked_at', null);
  if (input instanceof NextResponse) return input;
  if (converted?.kind === 'invalid') return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  const success = (status: unknown) => NextResponse.json(converted ? { status: 'accepted', event_id: converted.eventId } : { status }, { status: 201 });
  if (converted?.kind === 'test') return success('accepted');
  const body = converted?.body ?? input;
  if (!body || typeof body !== 'object' || typeof body.text !== 'string' || !body.text.trim() || body.text.length > 10000 || !['sms', 'notification', 'manual'].includes(String(body.source))) return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  if (body.received_at !== undefined && (typeof body.received_at !== 'string' || Number.isNaN(Date.parse(body.received_at)))) return NextResponse.json({ error: 'Invalid received_at' }, { status: 400 });
  if (body.app !== undefined && (typeof body.app !== 'string' || body.app.length > 200)) return NextResponse.json({ error: 'Invalid app' }, { status: 400 });
  const receivedAt = body.received_at ? new Date(body.received_at as string) : new Date();
  const parsed = parseNotification(body.text, receivedAt, body.received_at !== undefined && body.source !== 'manual');
  if (!/입금|출금|결제|승인|사용|취소/.test(body.text)) return success('skipped');
  // 카카오톡은 대화도 알림으로 온다. 돈이 오간 알림만 받는다
  if (isKakao(typeof body.app === 'string' ? body.app : null) && !isKakaoMoney(body.text)) return success('skipped');
  // 확인 대기에서 '앞으로도 무시'로 막은 알림. 못 읽으면 그냥 받는다
  const { data: blocks } = await db.from('import_blocks').select('kind,app_name,value').eq('ledger_id', device.ledger_id).eq('owner_id', device.owner_id);
  if (isBlocked((blocks ?? []) as ImportBlock[], typeof body.app === 'string' ? body.app : null, body.text)) return success('skipped');
  const [{ data: methods, error: methodsError }, { data: rules, error: rulesError }, categories, history] = await Promise.all([
    db.from('payment_methods').select('*').eq('ledger_id', device.ledger_id).is('archived_at', null).order('created_at').order('id'),
    db.from('rules').select('*').eq('ledger_id', device.ledger_id).order('created_at').order('id'),
    listCategories(db, device.ledger_id),
    parsed.merchant ? merchantCategoryHistory(db, device.ledger_id).catch(() => null) : undefined,
  ]);
  if (methodsError || rulesError || categories.error || history === null) return NextResponse.json({ error: 'Unable to load import rules' }, { status: 503 });
  const matchingText = `${typeof body.app === 'string' ? body.app : ''}\n${body.text}`;
  const rule = matchRule(matchingText, parsed.merchant, rules ?? []);
  const type = /취소/.test(body.text) ? null : classifyTransfer(body.text, rule?.set_type ?? parsed.type);
  const suggestion = suggestCategory({ text: matchingText, merchant: parsed.merchant, type, categories: categories.data, rules: rules ?? [], methods: methods ?? [], history });
  const dedupe = importHash(body.text, String(body.source), body.received_at === undefined ? undefined : receivedAt.toISOString());
  const { data: status, error: insertError } = await db.rpc('ingest_import', {
    target_ledger: device.ledger_id, target_owner: device.owner_id, source_value: body.source,
    raw_value: body.text, hash_value: dedupe, amount_value: parsed.amount,
    date_value: parsed.occurred_on, merchant_value: parsed.merchant, type_value: type,
    category_value: suggestion.categoryId,
    payment_value: suggestion.paymentMethodId, rule_value: rule?.id ?? null,
    // 자동 등록: 규칙 키워드가 가게 이름에 맞고, 규칙에 카테고리가 있으면 그 카테고리가 실제로 적용됐을 때만(유형이 안 맞거나 취소면 대기함으로)
    auto_value: Boolean(rule?.auto_accept) && !!rule && ruleCoversMerchant(rule, parsed.merchant, body.text) && type !== null && (!rule?.category_id || suggestion.source === 'rule') && !/취소/.test(body.text), received_value: receivedAt.toISOString(), app_value: typeof body.app === 'string' ? body.app : null,
  });
  if (insertError) return NextResponse.json({ error: 'Unable to save import' }, { status: 500 });
  if (status === 'accepted') {
    const time = importTime(body.text, receivedAt, parsed.occurred_on);
    if (time) {
      const { data: item } = await db.from('imports').select('transaction_id').eq('ledger_id', device.ledger_id).eq('owner_id', device.owner_id).eq('dedupe_hash', dedupe).maybeSingle();
      if (item?.transaction_id) await db.from('transactions').update({ occurred_time: time }).eq('id', item.transaction_id);
    }
    const { data: members } = await db.from('ledger_members').select('user_id,display_name').eq('ledger_id', device.ledger_id);
    const name = members?.find(m => m.user_id === device.owner_id)?.display_name ?? '가족';
    const others = (members ?? []).filter(m => m.user_id !== device.owner_id).map(m => m.user_id);
    try { await notifyUsers(device.ledger_id, others, { title: `${name}님이 내역을 입력했어요`, body: `${parsed.amount?.toLocaleString('ko-KR') ?? ''}원${parsed.merchant ? ` · ${parsed.merchant}` : ''}`, url: parsed.occurred_on ? dayUrl(parsed.occurred_on) : '/transactions' }); } catch { /* Import remains saved even when push delivery fails. */ }
  }
  if (status !== 'pending') return success(status);
  const { count } = await db.from('imports').select('id', { count: 'exact', head: true }).eq('ledger_id', device.ledger_id).eq('owner_id', device.owner_id).eq('status', 'pending').or('shared_at.is.null,auto_shared.eq.true');
  // 함께 보기로 한 카드면 상대에게도 알린다
  const { data: saved } = await db.from('imports').select('auto_shared').eq('ledger_id', device.ledger_id).eq('owner_id', device.owner_id).eq('dedupe_hash', dedupe).maybeSingle();
  if (saved?.auto_shared) {
    const { data: members } = await db.from('ledger_members').select('user_id,display_name').eq('ledger_id', device.ledger_id);
    const name = members?.find(m => m.user_id === device.owner_id)?.display_name ?? '가족';
    const summary = [parsed.amount != null && `${parsed.amount.toLocaleString('ko-KR')}원`, parsed.merchant].filter(Boolean).join(' · ');
    try { await notifyUsers(device.ledger_id, (members ?? []).filter(m => m.user_id !== device.owner_id).map(m => m.user_id), { title: `${name}님 카드로 결제했어요`, body: summary || '확인 대기에서 내역을 확인해 주세요.', url: '/inbox' }); } catch { /* Import remains saved even when push delivery fails. */ }
  }
  try { await notifyUsers(device.ledger_id, [device.owner_id], /취소/.test(body.text) ? { title: '결제 취소 알림', body: '원래 지출을 지울지 확인해 주세요.', url: '/inbox' } : { title: '확인 대기 내역', body: `확인 대기 ${count ?? 1}건`, url: '/inbox' }); } catch { /* Import remains saved even when push delivery fails. */ }
  return success('pending');
}
