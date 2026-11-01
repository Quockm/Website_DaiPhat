import { NextResponse } from "next/server";
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/auth';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const pool = await getDbConnection(process.env.SQL_DATABASE || 'dp_system');
    const r = await pool.request().query('SELECT DISTINCT HangXe FROM App_PhuongTien');
    return NextResponse.json({ success: true, data: r.recordset });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message });
  }
}
