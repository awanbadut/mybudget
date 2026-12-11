export const dynamic = 'force-dynamic';

import { db } from '@/db';
import { SettingsClient } from '@/components/SettingsClient';
import { getUserId } from '@/lib/auth';

export default async function SettingsPage() {
  const userId = await getUserId();
  const [user, userSettings, userCategories] = await Promise.all([
    db.query.users.findFirst({
      where: (u, { eq: eqFn }) => eqFn(u.id, userId),
      columns: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
      },
    }),
    db.query.settings.findFirst({
      where: (s, { eq: eqFn }) => eqFn(s.userId, userId),
    }),
    db.query.categories.findMany({
      where: (c, { eq: eqFn }) => eqFn(c.userId, userId),
      orderBy: (c, { asc }) => [asc(c.type), asc(c.name)],
    }),
  ]);

  return <SettingsClient user={user} settings={userSettings} categories={userCategories} />;
}
