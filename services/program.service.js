import { connectDB } from '../lib/db.js';
import { programRepository } from '../repositories/program.repository.js';
import { Client } from '../models/Client.js';

export const programService = {
  async list() {
    await connectDB();
    return programRepository.findAll();
  },

  async forDropdown() {
    await connectDB();
    return programRepository.findForDropdown();
  },

  async getById(id) {
    await connectDB();
    const program = await programRepository.findById(id);
    if (!program) throw Object.assign(new Error('Program nie znaleziony'), { statusCode: 404 });
    return program;
  },

  async create(data) {
    await connectDB();
    return programRepository.create(data);
  },

  async update(id, data) {
    await connectDB();
    const program = await programRepository.updateById(id, data);
    if (!program) throw Object.assign(new Error('Program nie znaleziony'), { statusCode: 404 });
    return program;
  },

  async delete(id) {
    await connectDB();
    const program = await programRepository.deleteById(id);
    if (!program) throw Object.assign(new Error('Program nie znaleziony'), { statusCode: 404 });
    return { message: 'Program usunięty' };
  },

  // CSV list of all clients that have the given program
  async zestawienieCsv(id) {
    await connectDB();
    const program = await programRepository.findById(id);
    if (!program) throw Object.assign(new Error('Program nie znaleziony'), { statusCode: 404 });

    const clients = await Client.find({ 'programs.program': id })
      .select('code name email phone isAccountingFirm programs')
      .sort({ code: 1 })
      .lean();

    const esc = (v) => {
      const s = String(v ?? '').replace(/\r\n|\r|\n/g, ' ');
      return s.includes(';') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const header = 'Kod;Nazwa;Wersja;Pracownik;Email programu;Email klienta;Telefon;Biuro Rachunkowe';
    const rows = clients.map((c) => {
      const entry = (c.programs || []).find((p) => String(p.program) === String(id)) || {};
      return [
        c.code,
        c.name,
        entry.version,
        entry.employee,
        entry.email,
        c.email,
        c.phone,
        c.isAccountingFirm ? 'TRUE' : 'FALSE',
      ]
        .map(esc)
        .join(';');
    });

    return '﻿' + [header, ...rows].join('\n');
  },
};
