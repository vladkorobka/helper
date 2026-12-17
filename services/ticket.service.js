import mongoose from 'mongoose';
import { connectDB } from '../lib/db.js';
import { ticketRepository } from '../repositories/ticket.repository.js';
import { sendTicketReportEmail } from './email.service.js';

// Compute status from irreversible flags
function computeStatus(reportSent, invoiced) {
  if (invoiced) return 'invoiced';
  if (reportSent) return 'sent';
  return 'waiting';
}

export const CONTRACT_SERVICE_TYPE = 'Umowa';

/**
 * Wykorzystanie umowy w miesiącu zlecenia: suma czasu WSZYSTKICH zleceń
 * przypisanych do tej samej umowy klienta z tego miesiąca (łącznie z bieżącym),
 * niezależnie od kolejności dat — raport wysłany wstecznie też pokazuje całość.
 * Zwraca null, gdy zlecenie nie jest typu „Umowa” albo umowa nie istnieje
 * (np. została usunięta z kartoteki) — wtedy raport wygląda jak dotychczas.
 */
async function getContractUsage(ticket) {
  if (ticket.service_type !== CONTRACT_SERVICE_TYPE || !ticket.contract) return null;
  const contract = ticket.client?.contracts?.find(
    (c) => String(c._id) === String(ticket.contract),
  );
  if (!contract) return null;

  return {
    usedMinutes: await sumContractMinutes(ticket.contract, new Date(ticket.date)),
    limitMinutes: Math.round((contract.hoursPerMonth || 0) * 60),
  };
}

/** Suma minut zleceń danej umowy w miesiącu daty `date` (opcjonalnie bez `excludeId`). */
function sumContractMinutes(contractId, date, excludeId) {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 1);
  const match = {
    contract: new mongoose.Types.ObjectId(String(contractId)),
    service_type: CONTRACT_SERVICE_TYPE,
    date: { $gte: start, $lt: end },
  };
  if (excludeId && mongoose.Types.ObjectId.isValid(excludeId))
    match._id = { $ne: new mongoose.Types.ObjectId(String(excludeId)) };
  return ticketRepository.sumDuration(match);
}

/** Umowa ma sens tylko dla zleceń typu „Umowa”; dla pozostałych — null. */
function normalizeContract({ service_type, contract }) {
  const id = contract?._id ?? contract;
  return service_type === CONTRACT_SERVICE_TYPE &&
    id &&
    mongoose.Types.ObjectId.isValid(String(id))
    ? String(id)
    : null;
}

async function sendReport(ticket) {
  const contractUsage = await getContractUsage(ticket);
  return sendTicketReportEmail({ ticket, contractUsage });
}

/** Filtr „Faktura”: '' | 'true' | 'true_uninvoiced' | 'false'. */
function applyInvoiceFilter(match, needsInvoice) {
  if (needsInvoice === 'true') match.needsInvoice = true;
  else if (needsInvoice === 'true_uninvoiced') {
    match.needsInvoice = true;
    match.invoiced = { $ne: true };
  } else if (needsInvoice === 'false') match.needsInvoice = { $ne: true };
}

const STATUSES = ['waiting', 'sent', 'invoiced'];

export const ticketService = {
  async list(query) {
    await connectDB();
    const {
      search,
      client,
      executor,
      status,
      needsInvoice,
      date,
      year,
      sortField = 'date',
      sortOrder = 'desc',
    } = query;

    const match = {};

    if (year && /^\d{4}$/.test(year)) {
      // „Cały rok” — ignoruje miesiąc
      const y = parseInt(year);
      match.date = { $gte: new Date(y, 0, 1), $lt: new Date(y + 1, 0, 1) };
    } else if (date) {
      const [mm, yyyy] = date.split('-');
      const start = new Date(parseInt(yyyy), parseInt(mm) - 1, 1);
      const end = new Date(parseInt(yyyy), parseInt(mm), 1);
      match.date = { $gte: start, $lt: end };
    }

    if (search) {
      const safe = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = { $regex: safe, $options: 'i' };
      match.$or = [
        { description: re },
        { 'client.code': re },
        { 'client.name': re },
        { 'client.nip': re },
        { 'client.tags': re },
        { 'executor.name': re },
        { 'executor.surname': re },
      ];
    }

    if (client && mongoose.Types.ObjectId.isValid(client)) {
      match['client._id'] = new mongoose.Types.ObjectId(client);
    }

    if (executor && mongoose.Types.ObjectId.isValid(executor)) {
      match['executor._id'] = new mongoose.Types.ObjectId(executor);
    }

    if (status) match.status = status;

    applyInvoiceFilter(match, needsInvoice);

    const sortFieldMap = {
      createdAt: 'createdAt',
      date: 'date',
      status: 'status',
      client: 'client.name',
      description: 'description',
      executor: 'executor.name',
    };

    const primaryField = sortFieldMap[sortField] || 'date';
    const dir = sortOrder === 'asc' ? 1 : -1;
    // Sort by the chosen field, then break ties by createdAt (same direction)
    const sort =
      primaryField === 'createdAt'
        ? { createdAt: dir }
        : { [primaryField]: dir, createdAt: dir };

    // Lista nie ma paginacji; domyślny limit (200) obcinałby cały rok.
    const yearMode = !!(year && /^\d{4}$/.test(year));
    return ticketRepository.findFiltered({
      match,
      sort,
      ...(yearMode && { limit: 10000 }),
    });
  },

  /**
   * Czas już wykorzystany z umowy `contractId` w miesiącu `dateStr` (YYYY-MM-DD)
   * przez INNE zlecenia tej umowy (bez `excludeId` — edytowanego zlecenia).
   */
  async contractUsage(contractId, dateStr, excludeId) {
    await connectDB();
    if (!mongoose.Types.ObjectId.isValid(contractId))
      throw Object.assign(new Error('Nieprawidłowa umowa'), { statusCode: 400 });
    const [y, m, d] = String(dateStr || '').split('-').map(Number);
    const date = y && m ? new Date(y, m - 1, d || 1) : new Date();
    return { usedMinutes: await sumContractMinutes(contractId, date, excludeId) };
  },

  async getById(id) {
    await connectDB();
    const ticket = await ticketRepository.findById(id);
    if (!ticket)
      throw Object.assign(new Error('Zlecenie nie znalezione'), {
        statusCode: 404,
      });
    return ticket;
  },

  async create(data, userId) {
    await connectDB();
    const reportSent = data.reportSent || false;
    const invoiced = data.invoiced || false;

    const ticket = await ticketRepository.create({
      ...data,
      contract: normalizeContract(data),
      reportSent,
      invoiced,
      status: computeStatus(reportSent, invoiced),
      createdBy: userId,
    });

    // Send only when the user pressed "wyślij" (same trigger as update()).
    if (data.sendEmail && reportSent) {
      const populated = await ticketRepository.findById(ticket._id);
      sendReport(populated).catch((err) =>
        console.error('[email] Błąd wysyłania raportu:', err.message),
      );
    }

    return ticket;
  },

  async update(id, data) {
    await connectDB();
    const existing = await ticketRepository.findById(id);
    if (!existing)
      throw Object.assign(new Error('Zlecenie nie znalezione'), {
        statusCode: 404,
      });

    // Enforce irreversibility of flags
    const reportSent = existing.reportSent || data.reportSent || false;
    const invoiced = existing.invoiced || data.invoiced || false;

    const payload = {
      ...data,
      ...('service_type' in data || 'contract' in data
        ? { contract: normalizeContract({ ...existing.toObject(), ...data }) }
        : {}),
      reportSent,
      invoiced,
      status: computeStatus(reportSent, invoiced),
    };

    const ticket = await ticketRepository.updateById(id, payload);

    // Send email only when the user explicitly pressed "wyślij" (re-send
    // supported). A plain save of an already-sent report must NOT resend.
    if (data.sendEmail && reportSent) {
      sendReport(ticket).catch((err) =>
        console.error('[email] Błąd wysyłania raportu:', err.message),
      );
    }

    return ticket;
  },

  async getOldestDate() {
    await connectDB();
    return ticketRepository.findOldestDate();
  },

  /**
   * Eksport CSV za okres [from, to] (YYYY-MM-DD, oba dni włącznie),
   * opcjonalnie zawężony do listy klientów (pusta lista = wszyscy),
   * statusu i filtra „Faktura” (puste = wszystkie).
   */
  async exportCsv({ from, to, clientIds = [], status = '', needsInvoice = '' }) {
    await connectDB();
    const parse = (s) => {
      const [y, m, d] = s.split('-').map(Number);
      return new Date(y, m - 1, d);
    };
    const start = parse(from);
    const endDay = parse(to);
    if (start > endDay)
      throw Object.assign(
        new Error('Początek okresu nie może być późniejszy niż koniec'),
        { statusCode: 400 },
      );
    const end = new Date(
      endDay.getFullYear(),
      endDay.getMonth(),
      endDay.getDate() + 1,
    );
    const match = { date: { $gte: start, $lt: end } };
    if (clientIds.length) {
      if (!clientIds.every((id) => mongoose.isValidObjectId(id)))
        throw Object.assign(new Error('Nieprawidłowy identyfikator klienta'), {
          statusCode: 400,
        });
      match.client = {
        $in: clientIds.map((id) => new mongoose.Types.ObjectId(id)),
      };
    }
    if (status) {
      if (!STATUSES.includes(status))
        throw Object.assign(new Error('Nieprawidłowy status'), {
          statusCode: 400,
        });
      match.status = status;
    }
    applyInvoiceFilter(match, needsInvoice);
    const tickets = await ticketRepository.findForExport(match);

    const esc = (v) => {
      const s = String(v ?? '').replace(/\r\n|\r|\n/g, ' ');
      return s.includes(';') || s.includes('"')
        ? `"${s.replace(/"/g, '""')}"`
        : s;
    };

    const fmt = (d) => {
      const dt = new Date(d);
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, '0');
      const day = String(dt.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    const header =
      'Klient;Notatka klienta;Data;Czas (w minutach);Kto zlecił;Kto zrobił;Opis;Uwagi;Notatka wewnętrzna;Cena;Kategoria;Dojazd;Typ usługi;Wystawiona faktura';
    const rows = tickets.map((t) =>
      [
        t.client?.name,
        t.client?.notes,
        fmt(t.date),
        t.duration,
        t.orderedBy,
        [t.executor?.name, t.executor?.surname].filter(Boolean).join(' '),
        t.description,
        t.note,
        t.internalNote,
        t.priceType,
        t.category,
        t.commute ? 'Tak' : 'Nie',
        t.service_type,
        t.invoiced ? 'Tak' : 'Nie',
      ]
        .map(esc)
        .join(';'),
    );

    return '﻿' + [header, ...rows].join('\n');
  },

  async delete(id) {
    await connectDB();
    const ticket = await ticketRepository.deleteById(id);
    if (!ticket)
      throw Object.assign(new Error('Zlecenie nie znalezione'), {
        statusCode: 404,
      });
    return { message: 'Zlecenie usunięte' };
  },
};
