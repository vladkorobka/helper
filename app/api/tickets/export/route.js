import { NextResponse } from 'next/server';
import { connectDB } from '../../../../lib/db.js';
import { getAuthUser, attachAuthCookie, requirePermission } from '../../../../lib/auth.js';
import { ticketService } from '../../../../services/ticket.service.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request) {
  try {
    await connectDB();
    const { user, newToken } = await getAuthUser(request);
    requirePermission(user, 'tickets');
    if (user.role !== 'superadmin' && !user.canExportCsv) {
      return NextResponse.json({ message: 'Brak uprawnień do eksportu CSV' }, { status: 403 });
    }
    const { searchParams } = new URL(request.url);
    const from = searchParams.get('from'); // YYYY-MM-DD
    const to = searchParams.get('to'); // YYYY-MM-DD
    if (!from || !to || !YMD.test(from) || !YMD.test(to)) {
      return NextResponse.json(
        { message: 'Nieprawidłowe parametry from/to (oczekiwany format: YYYY-MM-DD)' },
        { status: 400 }
      );
    }
    if (from > to) {
      return NextResponse.json(
        { message: 'Początek okresu nie może być późniejszy niż koniec' },
        { status: 400 }
      );
    }
    const clientIds = (searchParams.get('clients') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const csv = await ticketService.exportCsv({
      from,
      to,
      clientIds,
      status: searchParams.get('status') || '',
      needsInvoice: searchParams.get('needsInvoice') || '',
    });
    const filename = `raport ${from}_${to}.csv`;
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
