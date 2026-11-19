import ZaloCampaignClient from '../components/ZaloCampaignClient';
import { getZaloConfig } from '@/actions/zalo';
import { getCourses } from '@/actions/courses';

export const dynamic = 'force-dynamic';

export default async function ZaloMotoPage() {
  const config = await getZaloConfig();
  const allCourses = await getCourses();
  
  // Filter for Moto courses that are not completed (or as needed)
  const motoCourses = allCourses.filter(c => c.type === 'MOTO' && c.status !== 'Đã bế giảng');

  return (
    <div className="w-full min-w-0">
      <ZaloCampaignClient 
        campaignType="MOTO" 
        courses={motoCourses} 
        config={config} 
      />
    </div>
  );
}
