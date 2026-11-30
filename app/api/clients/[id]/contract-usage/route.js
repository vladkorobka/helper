import { NextResponse } from 'next/server';
import { connectDB } from '../../../../../lib/db.js';
import { getAuthUser, attachAuthCookie } from '../../../../../lib/auth.js';
import { ticketService } from '../../../../../services/ticket.service.js';

/**
 * GET /api/clients/:id/contract-usage?contract=<contractId>&date=YYYY-MM-DD&exclude=<ticketId>
 *
 * Minuty wykorzystane z umowy `contract` klienta w miesiącu `date` przez inne
 * zlecenia tej umowy (podpowiedź w formularzu zlecenia). Dostępny także
 * z uprawnieniem `tickets`.
 */
export async function GET(request) {
  try {
    await connectDB();
    const { user, newToken } = await getAuthUser(request);

    const allowed =
      user.role === 'superadmin' ||
      user.permissions?.includes('clients') ||
      user.permissions?.includes('tickets');
    if (!allowed) throw { status: 403, message: 'Brak uprawnień' };

    const { searchParams } = new URL(request.url);
    const usage = await ticketService.contractUsage(
      searchParams.get('contract'),
      searchParams.get('date'),
      searchParams.get('exclude'),
    );

    const response = NextResponse.json(usage);
    attachAuthCookie(response, newToken);
    return response;
  } catch (err) {
    return NextResponse.json(
      { message: err.message || 'Błąd serwera' },
      { status: err.status || err.statusCode || 500 }
    );
  }
}
