import { connectDB } from '../lib/db.js';
import { programRepository } from '../repositories/program.repository.js';
import { Client } from '../models/Client.js';
import { Program } from '../models/Program.js';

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
      .select('code name emails phone isAccountingFirm programs')
      .sort({ code: 1 })
      .lean();

    const esc = (v) => {
      const s = String(v ?? '').replace(/\r\n|\r|\n/g, ' ');
      return s.includes(';') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const header = 'Kod;Nazwa;Wersja;Pracownik;Email klienta;Telefon;Biuro Rachunkowe';
    const rows = clients.map((c) => {
      const entry = (c.programs || []).find((p) => String(p.program) === String(id)) || {};
      return [
        c.code,
        c.name,
        entry.version,
        entry.employee,
        c.emails?.[0] || '',
        c.phone,
        c.isAccountingFirm ? 'TRUE' : 'FALSE',
      ]
        .map(esc)
        .join(';');
    });

    return '﻿' + [header, ...rows].join('\n');
  },

  // CSV list of clients for several programs at once (with program code/name columns)
  async zestawienieCsvMulti(ids) {
    await connectDB();
    if (!Array.isArray(ids) || ids.length === 0)
      throw Object.assign(new Error('Wybierz co najmniej jeden program'), { statusCode: 400 });

    const programs = await Program.find({ _id: { $in: ids } })
      .select('code name')
      .sort({ code: 1 })
      .lean();
    if (!programs.length)
      throw Object.assign(new Error('Program nie znaleziony'), { statusCode: 404 });

    const esc = (v) => {
      const s = String(v ?? '').replace(/\r\n|\r|\n/g, ' ');
      return s.includes(';') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const header =
      'Kod;Nazwa;Kod programu;Nazwa programu;Wersja;Pracownik;Email klienta;Telefon;Biuro Rachunkowe';

    const rows = [];
    for (const program of programs) {
      const pid = String(program._id);
      const clients = await Client.find({ 'programs.program': program._id })
        .select('code name emails phone isAccountingFirm programs')
        .sort({ code: 1 })
        .lean();

      for (const c of clients) {
        const entry = (c.programs || []).find((p) => String(p.program) === pid) || {};
        rows.push(
          [
            c.code,
            c.name,
            program.code,
            program.name,
            entry.version,
            entry.employee,
            c.emails?.[0] || '',
            c.phone,
            c.isAccountingFirm ? 'TRUE' : 'FALSE',
          ]
            .map(esc)
            .join(';')
        );
      }
    }

    return '﻿' + [header, ...rows].join('\n');
  },
};
