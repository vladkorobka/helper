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
 * Wykorzystanie umowy klienta w miesiącu zlecenia: suma czasu bieżącego
 * zlecenia i wszystkich wcześniejszych zleceń typu „Umowa” tego klienta
 * (wcześniejsze = data mniejsza, a przy tej samej dacie — utworzone wcześniej).
 * Zwraca null, gdy zlecenie nie jest typu „Umowa” lub klient nie ma
 * włączonej umowy — wtedy raport wygląda jak dotychczas.
 */
async function getContractUsage(ticket) {
  const client = ticket.client;
  if (ticket.service_type !== CONTRACT_SERVICE_TYPE || !client?.contract?.enabled)
    return null;

  const date = new Date(ticket.date);
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  const usedMinutes = await ticketRepository.sumDuration({
    client: client._id,
    service_type: CONTRACT_SERVICE_TYPE,
    date: { $gte: start, $lte: date },
    $or: [
      { date: { $lt: date } },
      { createdAt: { $lte: ticket.createdAt } },
    ],
  });

  return {
    usedMinutes,
    limitMinutes: Math.round((client.contract.hoursPerMonth || 0) * 60),
  };
}

async function sendReport(ticket) {
  const contractUsage = await getContractUsage(ticket);
  return sendTicketReportEmail({ ticket, contractUsage });
}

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
      sortField = 'date',
      sortOrder = 'desc',
    } = query;

    const match = {};

    if (date) {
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

    if (needsInvoice === 'true') match.needsInvoice = true;
    else if (needsInvoice === 'true_uninvoiced') {
      match.needsInvoice = true;
      match.invoiced = { $ne: true };
    } else if (needsInvoice === 'false') match.needsInvoice = { $ne: true };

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

    return ticketRepository.findFiltered({ match, sort });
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

  async exportCsv(date) {
    await connectDB();
    const [mm, yyyy] = date.split('-');
    const start = new Date(parseInt(yyyy), parseInt(mm) - 1, 1);
    const end = new Date(parseInt(yyyy), parseInt(mm), 1);
    const tickets = await ticketRepository.findForExport({
      date: { $gte: start, $lt: end },
    });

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
