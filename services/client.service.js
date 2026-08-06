import { connectDB } from '../lib/db.js';
import { clientRepository } from '../repositories/client.repository.js';
import { normalizeEmails } from '../models/Client.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const clientService = {
  async list(search) {
    await connectDB();
    return clientRepository.findAll(search);
  },

  async forDropdown() {
    await connectDB();
    return clientRepository.findForDropdown();
  },

  async getById(id) {
    await connectDB();
    const client = await clientRepository.findById(id);
    if (!client) throw Object.assign(new Error('Klient nie znaleziony'), { statusCode: 404 });
    return client;
  },

  async create(data) {
    await connectDB();
    return clientRepository.create(data);
  },

  async update(id, data) {
    await connectDB();
    const client = await clientRepository.updateById(id, data);
    if (!client) throw Object.assign(new Error('Klient nie znaleziony'), { statusCode: 404 });
    return client;
  },

  /**
   * Dopisuje pojedynczy adres e-mail do klienta (używane m.in. z formularza
   * zlecenia). Jeśli adres już istnieje — nic nie zapisuje.
   * Zwraca { client, added }.
   */
  async addEmail(id, rawEmail) {
    await connectDB();
    const [email] = normalizeEmails(rawEmail);
    if (!email || !EMAIL_RE.test(email)) {
      throw Object.assign(new Error('Nieprawidłowy adres e-mail'), { statusCode: 400 });
    }

    const existing = await clientRepository.findById(id);
    if (!existing) throw Object.assign(new Error('Klient nie znaleziony'), { statusCode: 404 });

    if (existing.emails?.includes(email)) {
      return { client: existing, added: false };
    }

    const client = await clientRepository.addEmail(id, email);
    return { client, added: true };
  },

  async delete(id) {
    await connectDB();
    const client = await clientRepository.deleteById(id);
    if (!client) throw Object.assign(new Error('Klient nie znaleziony'), { statusCode: 404 });
    return { message: 'Klient usunięty' };
  },
};
