export interface SmartParserCategory {
  id: string;
  name: string;
  type: string;
}

export interface SmartParserAccount {
  id: string;
  name: string;
  type: string;
}

export interface SmartParseResult {
  raw: string;
  type: 'expense' | 'income' | 'transfer';
  name: string;
  amount: number | null;
  categoryId: string | null;
  categoryName: string | null;
  accountId: string | null;
  accountName: string | null;
  toAccountId: string | null;
  toAccountName: string | null;
  hasData: boolean;
}

const INCOME_KEYWORDS = [
  'gaji', 'gajian', 'bonus', 'thr', 'kiriman', 'uang saku', 'saku',
  'terima', 'masuk', 'pemasukan', 'refund', 'cashback', 'freelance',
  'proyek', 'project', 'komisi', 'dividen', 'bunga', 'hadiah', 'jual',
  'penjualan', 'pelunasan', 'dibayar', 'reimburse', 'reimbursement',
];

const TRANSFER_KEYWORDS = [
  'pindah', 'transfer', 'tf', 'tarik', 'setor', 'topup dompet', 'isi saldo',
];

// Indonesian keyword -> likely category name stems
const CATEGORY_SYNONYMS: Array<{ keywords: string[]; categoryHints: string[] }> = [
  {
    keywords: [
      'makan', 'kopi', 'coffee', 'ngopi', 'sarapan', 'siang', 'malam', 'warteg',
      'bakso', 'mie', 'ayam', 'nasi', 'sate', 'soto', 'geprek', 'padang', 'burger',
      'pizza', 'boba', 'teh', 'es', 'minum', 'snack', 'jajan', 'roti', 'kue',
      'gofood', 'grabfood', 'shopeefood', 'cafe', 'kafe', 'resto', 'warung', 'galon',
    ],
    categoryHints: ['makan', 'makanan', 'konsumsi', 'food', 'kuliner'],
  },
  {
    keywords: [
      'bensin', 'pertalite', 'pertamax', 'bbm', 'spbu', 'parkir', 'tol', 'etoll',
      'gojek', 'grab', 'ojol', 'maxim', 'taxi', 'taksi', 'kereta', 'krl', 'mrt',
      'lrt', 'transjakarta', 'bus', 'angkot', 'tiket', 'servis', 'oli', 'bengkel', 'tambal',
    ],
    categoryHints: ['transport', 'transportasi', 'kendaraan', 'perjalanan'],
  },
  {
    keywords: [
      'kos', 'kost', 'kontrakan', 'sewa', 'cicilan rumah', 'kpr', 'ipl', 'apartemen',
    ],
    categoryHints: ['kos', 'kost', 'sewa', 'tempat tinggal', 'hunian', 'rumah'],
  },
  {
    keywords: [
      'listrik', 'pln', 'token', 'air', 'pdam', 'wifi', 'indihome', 'biznet', 'internet',
      'pulsa', 'kuota', 'paket data', 'telkomsel', 'indosat', 'xl', 'tri', 'tagihan', 'bpjs',
    ],
    categoryHints: ['tagihan', 'utilitas', 'listrik', 'internet', 'komunikasi', 'bill'],
  },
  {
    keywords: [
      'nonton', 'bioskop', 'xxi', 'cgv', 'netflix', 'spotify', 'youtube', 'disney',
      'game', 'steam', 'ml', 'valorant', 'hiburan', 'karaoke', 'konser', 'hangout', 'nongkrong',
    ],
    categoryHints: ['hiburan', 'entertainment', 'hobi', 'rekreasi', 'langganan'],
  },
  {
    keywords: [
      'sabun', 'shampo', 'shampoo', 'odol', 'pasta gigi', 'skincare', 'sunscreen',
      'parfum', 'deodoran', 'laundry', 'londri', 'cukur', 'barber', 'salon', 'tisu', 'detergen',
    ],
    categoryHints: ['kebersihan', 'perawatan', 'perlengkapan', 'mandi', 'toiletries', 'pribadi'],
  },
  {
    keywords: [
      'obat', 'apotek', 'dokter', 'klinik', 'rs', 'rumah sakit', 'vitamin', 'medical', 'cek darah',
    ],
    categoryHints: ['kesehatan', 'medis', 'health'],
  },
  {
    keywords: [
      'belanja', 'indomaret', 'alfamart', 'supermarket', 'minimarket', 'shopee', 'tokopedia',
      'lazada', 'blibli', 'baju', 'celana', 'sepatu', 'tas', 'gadget', 'elektronik',
    ],
    categoryHints: ['belanja', 'shopping', 'kebutuhan'],
  },
  {
    keywords: ['gaji', 'gajian', 'salary'],
    categoryHints: ['gaji', 'utama', 'salary'],
  },
  {
    keywords: ['bonus', 'thr', 'insentif', 'komisi'],
    categoryHints: ['bonus', 'tunjangan', 'tambahan'],
  },
  {
    keywords: ['freelance', 'proyek', 'project', 'sidejob', 'sampingan', 'jual'],
    categoryHints: ['freelance', 'sampingan', 'bisnis', 'usaha', 'tambahan'],
  },
  {
    keywords: ['kiriman', 'orang tua', 'ortu', 'uang saku', 'beasiswa'],
    categoryHints: ['kiriman', 'saku', 'beasiswa', 'hadiah', 'lainnya'],
  },
];

/**
 * Evaluate a single numeric token with optional Indonesian suffix (rb/k/jt/juta).
 * Supports Indonesian thousands dots like "50.000" as well as decimals like "2.5jt" or "22,5rb".
 */
function parseNumberUnit(raw: string): { value: number; hasSuffix: boolean; multiplier: number } | null {
  const cleaned = raw.trim().toLowerCase();
  const match = cleaned.match(/^(\d+(?:[.,]\d+)?)(rb|ribu|k|jt|juta)?$/);
  if (!match) return null;

  const numPart = match[1];
  const suffix = match[2] || '';
  let multiplier = 1;
  if (suffix === 'rb' || suffix === 'ribu' || suffix === 'k') multiplier = 1000;
  else if (suffix === 'jt' || suffix === 'juta') multiplier = 1000000;

  let base: number;
  // If there is no suffix and pattern looks like Indonesian thousands separator e.g. 50.000 or 1.250.000
  if (!suffix && /^\d{1,3}(\.\d{3})+$/.test(numPart)) {
    base = Number(numPart.replace(/\./g, ''));
  } else {
    base = Number(numPart.replace(',', '.'));
  }

  if (!Number.isFinite(base)) return null;
  return { value: base * multiplier, hasSuffix: Boolean(suffix), multiplier };
}

/**
 * Parse and safely evaluate an amount or simple arithmetic expression like:
 * "22rb", "25+15rb", "25rb+15rb", "3*12000", "3x15rb", "100rb/2", "5.5jt", "50.000".
 */
export function evaluateSmartAmount(exprRaw: string): number | null {
  const normalized = exprRaw
    .trim()
    .toLowerCase()
    .replace(/rp\.?\s*/g, '')
    .replace(/\s+/g, '')
    .replace(/×/g, '*')
    .replace(/(\d)x(\d)/g, '$1*$2');

  if (!normalized) return null;

  // Check if entire expression is a single number+unit
  const single = parseNumberUnit(normalized);
  if (single) return Math.round(single.value);

  // Check if it looks like an arithmetic expression of numbers/units with + - * /
  if (!/^[0-9.,rbkjtia+\-*/]+$/.test(normalized)) return null;
  if (!/[+\-*/]/.test(normalized)) return null;

  // Tokenize into operands and operators
  const rawTokens = normalized.match(/(\d+(?:[.,]\d+)?(?:rb|ribu|k|jt|juta)?|[+\-*/])/g);
  if (!rawTokens || rawTokens.join('') !== normalized) return null;

  // Special Indonesian shorthand: "25+15rb" or "10+5+5k" where ONLY the final operand has rb/k/jt
  // and operators are only + or -, apply that unit multiplier to bare small numbers (< 1000).
  const operandTokens = rawTokens.filter((t) => !/^[+\-*/]$/.test(t));
  const opTokens = rawTokens.filter((t) => /^[+\-*/]$/.test(t));
  if (operandTokens.length < 2 || opTokens.length !== operandTokens.length - 1) return null;

  const parsedOperands = operandTokens.map(parseNumberUnit);
  if (parsedOperands.some((p) => !p)) return null;

  const lastOp = parsedOperands[parsedOperands.length - 1]!;
  const allAddSub = opTokens.every((o) => o === '+' || o === '-');
  const onlyLastHasSuffix =
    lastOp.hasSuffix && parsedOperands.slice(0, -1).every((p) => !p!.hasSuffix && p!.value < 1000);

  const values = parsedOperands.map((p, idx) => {
    if (allAddSub && onlyLastHasSuffix && idx < parsedOperands.length - 1) {
      return p!.value * lastOp.multiplier;
    }
    return p!.value;
  });

  // Evaluate with standard precedence (* and / first, then + and -)
  const numStack: number[] = [values[0]];
  const opStack: string[] = [];

  for (let i = 0; i < opTokens.length; i++) {
    const op = opTokens[i];
    const nextVal = values[i + 1];
    if (op === '*') {
      numStack[numStack.length - 1] *= nextVal;
    } else if (op === '/') {
      if (nextVal === 0) return null;
      numStack[numStack.length - 1] /= nextVal;
    } else {
      opStack.push(op);
      numStack.push(nextVal);
    }
  }

  let total = numStack[0];
  for (let i = 0; i < opStack.length; i++) {
    if (opStack[i] === '+') total += numStack[i + 1];
    else if (opStack[i] === '-') total -= numStack[i + 1];
  }

  if (!Number.isFinite(total) || total <= 0) return null;
  return Math.round(total);
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Find best matching account from a text fragment.
 */
function findMatchingAccount(
  textLower: string,
  accounts: SmartParserAccount[],
  excludeId?: string | null
): { account: SmartParserAccount; matchedToken: string } | null {
  const candidates: Array<{ account: SmartParserAccount; token: string; score: number }> = [];

  for (const acc of accounts) {
    if (excludeId && acc.id === excludeId) continue;
    const fullLower = acc.name.toLowerCase().trim();
    if (fullLower && new RegExp(`\\b${escapeRegex(fullLower)}\\b`, 'i').test(textLower)) {
      candidates.push({ account: acc, token: fullLower, score: fullLower.length + 20 });
      continue;
    }

    // Match significant individual words from account name (e.g., "Krom", "BCA", "Tunai", "GoPay", "BNI")
    const words = fullLower
      .split(/[\s\-_()]+/)
      .map(normalizeWord)
      .filter((w) => w.length >= 3 && !['bank', 'kantong', 'utama', 'terima', 'gaji', 'dompet', 'akun', 'kas'].includes(w));

    for (const w of words) {
      if (new RegExp(`\\b${escapeRegex(w)}\\b`, 'i').test(textLower)) {
        candidates.push({ account: acc, token: w, score: w.length + 5 });
      }
    }

    // Common alias for cash wallets
    if (acc.type === 'cash' && /\b(tunai|cash|dompet)\b/i.test(textLower)) {
      const m = textLower.match(/\b(tunai|cash)\b/i);
      if (m) {
        candidates.push({ account: acc, token: m[0].toLowerCase(), score: 8 });
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  return { account: candidates[0].account, matchedToken: candidates[0].token };
}

function findMatchingCategory(
  textLower: string,
  type: 'expense' | 'income' | 'transfer',
  categories: SmartParserCategory[]
): SmartParserCategory | null {
  if (type === 'transfer') return null;
  const scoped = categories.filter((c) => c.type === type);
  if (scoped.length === 0) return null;

  // 1. Direct category name match
  for (const cat of scoped) {
    const catLower = cat.name.toLowerCase().trim();
    if (catLower.length >= 3 && new RegExp(`\\b${escapeRegex(catLower)}\\b`, 'i').test(textLower)) {
      return cat;
    }
  }

  // 2. Synonym dictionary match
  for (const group of CATEGORY_SYNONYMS) {
    const matchedKeyword = group.keywords.some((kw) =>
      new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(textLower)
    );
    if (!matchedKeyword) continue;

    for (const hint of group.categoryHints) {
      const cat = scoped.find((c) => c.name.toLowerCase().includes(hint));
      if (cat) return cat;
    }
  }

  return null;
}

function titleCase(str: string): string {
  return str
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Parse natural Indonesian transaction input into structured fields.
 * Examples:
 * - "kopi 22rb bca"
 * - "makan 25+15rb tunai"
 * - "gaji 5.5jt bni"
 * - "pindah 500rb bca ke krom"
 */
export function parseSmartInput(
  input: string,
  categories: SmartParserCategory[],
  accounts: SmartParserAccount[]
): SmartParseResult {
  const raw = input.trim();
  if (!raw) {
    return {
      raw,
      type: 'expense',
      name: '',
      amount: null,
      categoryId: null,
      categoryName: null,
      accountId: null,
      accountName: null,
      toAccountId: null,
      toAccountName: null,
      hasData: false,
    };
  }

  let working = raw;
  const lower = raw.toLowerCase();

  // 1. Extract amount / arithmetic expression (supports optional "rp" prefix)
  const amountRegex =
    /(?:rp\.?\s*)?\d+(?:[.,]\d+)?(?:rb|ribu|k|jt|juta)?(?:\s*[+\-*x×/]\s*\d+(?:[.,]\d+)?(?:rb|ribu|k|jt|juta)?)+|(?:rp\.?\s*)?\d+(?:[.,]\d+)?(?:rb|ribu|k|jt|juta)\b|(?:rp\.?\s*)?\d{1,3}(?:\.\d{3})+\b|(?:rp\.?\s*)?\d{4,}\b/gi;

  let amount: number | null = null;
  let matchedAmountStr = '';
  const amountMatches = Array.from(working.matchAll(amountRegex));
  for (const m of amountMatches) {
    const candidate = evaluateSmartAmount(m[0]);
    if (candidate !== null && candidate > 0) {
      amount = candidate;
      matchedAmountStr = m[0];
      break;
    }
  }
  if (matchedAmountStr) {
    working = working.replace(matchedAmountStr, ' ');
  }

  // 2. Detect type (transfer vs income vs expense)
  let type: 'expense' | 'income' | 'transfer' = 'expense';
  const hasTransferArrow = /\b(?:ke|->|=>|→)\b/i.test(lower);
  const hasTransferWord = TRANSFER_KEYWORDS.some((kw) =>
    new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(lower)
  );
  const hasIncomeWord = INCOME_KEYWORDS.some((kw) =>
    new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(lower)
  );

  let accountId: string | null = null;
  let accountName: string | null = null;
  let toAccountId: string | null = null;
  let toAccountName: string | null = null;

  // Check "fromWallet ke toWallet" transfer pattern first
  if (hasTransferArrow || hasTransferWord) {
    const splitArrow = working.split(/\bke\b|->|=>|→/i);
    if (splitArrow.length >= 2) {
      const fromMatch = findMatchingAccount(splitArrow[0].toLowerCase(), accounts);
      const toMatch = findMatchingAccount(
        splitArrow.slice(1).join(' ').toLowerCase(),
        accounts,
        fromMatch?.account.id
      );
      if (fromMatch && toMatch) {
        type = 'transfer';
        accountId = fromMatch.account.id;
        accountName = fromMatch.account.name;
        toAccountId = toMatch.account.id;
        toAccountName = toMatch.account.name;
        working = working
          .replace(new RegExp(`\\b${escapeRegex(fromMatch.matchedToken)}\\b`, 'i'), ' ')
          .replace(new RegExp(`\\b${escapeRegex(toMatch.matchedToken)}\\b`, 'i'), ' ');
      } else if (hasTransferWord) {
        type = 'transfer';
        if (fromMatch) {
          accountId = fromMatch.account.id;
          accountName = fromMatch.account.name;
        }
        if (toMatch) {
          toAccountId = toMatch.account.id;
          toAccountName = toMatch.account.name;
        }
      }
    } else if (hasTransferWord) {
      type = 'transfer';
    }
  }

  if (type !== 'transfer' && hasIncomeWord) {
    type = 'income';
  }

  // 3. Match single account if not already matched
  if (!accountId) {
    const accMatch = findMatchingAccount(working.toLowerCase(), accounts);
    if (accMatch) {
      accountId = accMatch.account.id;
      accountName = accMatch.account.name;
      working = working.replace(
        new RegExp(`(?:\\b(?:pakai|pake|via|dari|di|ke)\\s+)?\\b${escapeRegex(accMatch.matchedToken)}\\b`, 'i'),
        ' '
      );
    }
  }

  // 4. Match category
  const matchedCat = findMatchingCategory(lower, type, categories);

  // 5. Build clean transaction name
  let cleanName = working
    .replace(/\b(pakai|pake|via|dari|rp)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (type === 'transfer' && accountName && toAccountName && (!cleanName || /^(pindah|transfer|tf)$/i.test(cleanName))) {
    cleanName = `Transfer ${accountName} → ${toAccountName}`;
  } else if (!cleanName && matchedCat) {
    cleanName = matchedCat.name;
  } else {
    cleanName = titleCase(cleanName);
  }

  return {
    raw,
    type,
    name: cleanName,
    amount,
    categoryId: matchedCat?.id || null,
    categoryName: matchedCat?.name || null,
    accountId,
    accountName,
    toAccountId,
    toAccountName,
    hasData: Boolean(amount !== null || cleanName || accountId || matchedCat),
  };
}
