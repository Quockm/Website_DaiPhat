import ConfigClient from './ConfigClient';
import { getZaloConfig } from '@/actions/zalo';

export const dynamic = 'force-dynamic';

export default async function ZaloConfigPage() {
  const config = await getZaloConfig();

  return (
    <div className="w-full min-w-0">
      <ConfigClient initialConfig={config} />
    </div>
  );
}
