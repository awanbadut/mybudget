'use client';

import { useBalanceVisibility } from '@/context/BalanceVisibilityContext';

export function MaskedAmount({
  amount,
  className,
}: {
  amount: number;
  className?: string;
}) {
  const { formatMasked } = useBalanceVisibility();
  return <span className={className}>{formatMasked(amount)}</span>;
}
