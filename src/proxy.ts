import { NextRequest, NextResponse } from 'next/server';
import { updateSession } from '@/lib/auth';

// Add the routes that do NOT require authentication here
const publicRoutes = ['/login', '/api/login', '/_next', '/favicon.ico', '/share', '/s/'];

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  
  const isPublicRoute = publicRoutes.some(r => path.startsWith(r));
  
  if (path === '/login') {
    // Nếu đã đăng nhập mà vào /login thì chuyển về / (chỉ áp dụng GET)
    const session = await updateSession(request);
    if (session && request.method === 'GET') {
      return NextResponse.redirect(new URL('/', request.url));
    }
    return NextResponse.next();
  }

  if (isPublicRoute) {
    return NextResponse.next();
  }

  // Update session
  const res = await updateSession(request);
  
  if (!res) {
    // No session found, redirect to login
    return NextResponse.redirect(new URL('/login', request.url));
  }



  return res;
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
