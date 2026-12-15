import { NextResponse } from 'next/server';
import { connectDB } from '../../../../../lib/db.js';
import { getAuthUser, attachAuthCookie, requirePermission } from '../../../../../lib/auth.js';
import { ticketService } from '../../../../../services/ticket.service.js';

/** Data najstarszego zlecenia — do ostrzeżenia w oknie eksportu CSV. */
export async function GET(request) {
  try {
    await connectDB();
    const { user, newToken } = await getAuthUser(request);
    requirePermission(user, 'tickets');
    const oldest = await ticketService.getOldestDate();
    const response = NextResponse.json({ oldest });
    attachAuthCookie(response, newToken);
    return response;
  } catch (err) {
    return NextResponse.json(
      { message: err.message || 'Błąd serwera' },
      { status: err.status || err.statusCode || 500 }
    );
  }
}
