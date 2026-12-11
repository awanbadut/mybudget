import { formatCurrency } from '@/lib/currency';
import { getJakartaTodayString } from '@/lib/dates';

export interface ExportableTransaction {
  transactionDate: string;
  type: string;
  name: string;
  amount: number;
  note?: string | null;
  category?: { name: string } | null;
  accountId?: string | null;
  account?: { name: string } | null;
  toAccountId?: string | null;
  toAccount?: { name: string } | null;
}

export interface ExportableAccount {
  id: string;
  name: string;
}

/**
 * Safely escape CSV cell values and neutralize Excel formula injection (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Build a UTF-8 BOM CSV string ready for Microsoft Excel & Google Sheets.
 */
export function buildTransactionsCSV(
  transactions: ExportableTransaction[],
  accounts: ExportableAccount[] = []
): string {
  const accountNameMap = new Map(accounts.map((a) => [a.id, a.name]));

  const headers = [
    'Tanggal',
    'Tipe',
    'Nama Transaksi',
    'Kategori',
    'Dompet Asal',
    'Dompet Tujuan',
    'Pemasukan (IDR)',
    'Pengeluaran (IDR)',
    'Transfer (IDR)',
    'Catatan',
  ];

  const rows = transactions.map((tx) => {
    const isIncome = tx.type === 'income';
    const isTransfer = tx.type === 'transfer';
    const isExpense = !isIncome && !isTransfer;

    const fromName =
      tx.account?.name ||
      (tx.accountId ? accountNameMap.get(tx.accountId) : null) ||
      '-';
    const toName =
      tx.toAccount?.name ||
      (tx.toAccountId ? accountNameMap.get(tx.toAccountId) : null) ||
      '-';

    const typeLabel = isIncome
      ? 'Pemasukan'
      : isTransfer
      ? 'Transfer'
      : 'Pengeluaran';

    return [
      escapeCsvCell(tx.transactionDate),
      escapeCsvCell(typeLabel),
      escapeCsvCell(tx.name || '-'),
      escapeCsvCell(tx.category?.name || (isTransfer ? 'Transfer' : 'Umum')),
      escapeCsvCell(fromName),
      escapeCsvCell(isTransfer ? toName : '-'),
      isIncome ? tx.amount : 0,
      isExpense ? tx.amount : 0,
      isTransfer ? tx.amount : 0,
      escapeCsvCell(tx.note || ''),
    ].join(',');
  });

  return '\uFEFF' + [headers.join(','), ...rows].join('\n');
}

/**
 * Trigger browser file download of Excel-compatible CSV with WIB date filename.
 */
export function downloadTransactionsCSV(
  transactions: ExportableTransaction[],
  accounts: ExportableAccount[] = [],
  filenamePrefix = 'Laporan-MyBudget'
): boolean {
  if (transactions.length === 0) return false;
  const csvContent = buildTransactionsCSV(transactions, accounts);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${filenamePrefix}-${getJakartaTodayString()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

/**
 * Format a clean WhatsApp/Notes-ready summary text for a cycle or date range.
 */
export function formatCycleSummaryText(params: {
  periodLabel: string;
  totalIncome: number;
  totalExpense: number;
  savingRate: number;
  txCount: number;
  topCategories: Array<{ name: string; amount: number; pct?: number }>;
}): string {
  const { periodLabel, totalIncome, totalExpense, savingRate, txCount, topCategories } = params;
  const netFlow = totalIncome - totalExpense;
  const netSign = netFlow >= 0 ? '+' : '-';

  const lines: string[] = [
    `Ringkasan Keuangan My Budget`,
    `Periode: ${periodLabel}`,
    `────────────────────────`,
    `Pemasukan   : ${formatCurrency(totalIncome)}`,
    `Pengeluaran : ${formatCurrency(totalExpense)}`,
    `Selisih     : ${netSign}${formatCurrency(Math.abs(netFlow))} (${netFlow >= 0 ? 'Surplus' : 'Defisit'})`,
    `Saving Rate : ${savingRate}%`,
    `Transaksi   : ${txCount} catatan`,
  ];

  if (topCategories.length > 0) {
    lines.push(`────────────────────────`);
    lines.push(`Top Pengeluaran:`);
    topCategories.slice(0, 5).forEach((cat, idx) => {
      const pctText = cat.pct !== undefined ? ` (${cat.pct}%)` : '';
      lines.push(`${idx + 1}. ${cat.name}: ${formatCurrency(cat.amount)}${pctText}`);
    });
  }

  return lines.join('\n');
}
