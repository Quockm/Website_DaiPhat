import { NextResponse } from "next/server";
import { getAvailableResources } from '@/actions/courses';
import { getSession } from '@/lib/auth';

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);
  const hang = url.searchParams.get('hang') || 'B-SS';
  try {
    const data = await getAvailableResources(hang);
    return NextResponse.json({ success: true, data });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message });
  }
}
