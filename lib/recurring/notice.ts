type OutboxEntry = { ledger_id: string; transaction_id: string; item_name: string; amount: number | string };

export function recurringNotices(entries: OutboxEntry[]) {
  return Array.from(Map.groupBy(entries, entry => entry.ledger_id), ([ledgerId, rows]) => {
    const labels: string[] = [];
    let omitted = 0;
    for (const [name, items] of Map.groupBy(rows, entry => entry.item_name)) {
      if (labels.length === 3) {
        omitted += items.length;
        continue;
      }
      labels.push(items.length === 1
        ? `${name} ${Number(items[0].amount).toLocaleString('ko-KR')}원`
        : `${name} ${items.length}건`);
    }
    return {
      ledgerId,
      transactionIds: rows.map(entry => entry.transaction_id),
      payload: {
        title: rows.length === 1 ? '자동 등록' : `자동 등록 ${rows.length}건`,
        body: labels.join(', ') + (omitted ? ` 외 ${omitted}건` : ''),
        url: '/transactions',
      },
    };
  });
}
