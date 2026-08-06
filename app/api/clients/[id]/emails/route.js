import { NextResponse } from 'next/server';
import { connectDB } from '../../../../../lib/db.js';
import { getAuthUser, attachAuthCookie } from '../../../../../lib/auth.js';
import { clientService } from '../../../../../services/client.service.js';

/**
 * POST /api/clients/:id/emails  { email }
 *
 * Wąski endpoint: dopisuje jeden adres do listy klienta.
 * Dostępny także dla użytkowników z uprawnieniem `tickets` (dodawanie adresu
 * z formularza zlecenia), którzy nie mają dostępu do sekcji `clients`.
 */
export async function POST(request, { params }) {
  try {
    const { id } = await params;
    await connectDB();
    const { user, newToken } = await getAuthUser(request);

    const allowed =
      user.role === 'superadmin' ||
      user.permissions?.includes('clients') ||
      user.permissions?.includes('tickets');
    if (!allowed) throw { status: 403, message: 'Brak uprawnień' };

    const { email } = await request.json();
    const { client, added } = await clientService.addEmail(id, email);

    const response = NextResponse.json({ emails: client.emails, added });
    attachAuthCookie(response, newToken);
    return response;
  } catch (err) {
    return NextResponse.json(
      { message: err.message || 'Błąd serwera' },
      { status: err.status || err.statusCode || 500 }
    );
  }
}
