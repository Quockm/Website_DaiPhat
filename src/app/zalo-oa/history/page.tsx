import HistoryClient from './HistoryClient';
import { getZaloHistory } from '@/actions/zalo';

export const dynamic = 'force-dynamic';

export default async function ZaloHistoryPage() {
  const history = await getZaloHistory();

  return (
    <div className="w-full min-w-0">
      <HistoryClient initialHistory={history} />
    </div>
  );
}
