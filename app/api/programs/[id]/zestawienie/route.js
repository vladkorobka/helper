import { NextResponse } from 'next/server';
import { connectDB } from '../../../../../lib/db.js';
import { getAuthUser, attachAuthCookie, requirePermission } from '../../../../../lib/auth.js';
import { programService } from '../../../../../services/program.service.js';

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    await connectDB();
    const { user, newToken } = await getAuthUser(request);
    requirePermission(user, 'programs');

    const program = await programService.getById(id);
    const csv = await programService.zestawienieCsv(id);
    const filename = `zestawienie-${program.code || id}.csv`;

    const response = new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      },
    });
    attachAuthCookie(response, newToken);
    return response;
  } catch (err) {
    return NextResponse.json(
      { message: err.message || 'Błąd serwera' },
      { status: err.status || err.statusCode || 500 }
    );
  }
}
