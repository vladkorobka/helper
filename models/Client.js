import mongoose from 'mongoose';

const clientProgramSchema = new mongoose.Schema(
  {
    program: { type: mongoose.Schema.Types.ObjectId, ref: 'Program', required: true },
    version: { type: String, default: '' },
    employee: { type: String, default: '' },
    email: { type: String, default: '' },
  },
  { _id: false }
);

// Umowa serwisowa z klientem — pula godzin na miesiąc. Klient może mieć kilka
// umów; `_id` umowy zapisywany jest w zleceniu (`Ticket.contract`).
const contractSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },  // Nazwa umowy
  hoursPerMonth: { type: Number, min: 0, default: 0 }, // Liczba godzin w umowie (miesięcznie)
  hourlyRate: { type: Number, min: 0, default: 0 },    // Stawka za godzinę
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** trim + lowercase, odrzuca puste, usuwa duplikaty zachowując kolejność. */
export function normalizeEmails(value) {
  const arr = Array.isArray(value) ? value : value == null ? [] : [value];
  const out = [];
  for (const raw of arr) {
    const e = String(raw ?? '').trim().toLowerCase();
    if (e && !out.includes(e)) out.push(e);
  }
  return out;
}

const clientSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    nip: { type: String, trim: true, default: '' },
    name: { type: String, required: true, trim: true },
    contactPerson: { type: [String], validate: [(v) => v.length >= 1, 'At least one contact person required'] },
    // Pierwszy adres = główny (podstawiany domyślnie w nowym zleceniu).
    emails: {
      type: [String],
      required: true,
      set: normalizeEmails,
      validate: [
        { validator: (v) => v.length >= 1, message: 'Wymagany co najmniej jeden e-mail' },
        { validator: (v) => v.every((e) => EMAIL_RE.test(e)), message: 'Nieprawidłowy format e-mail' },
      ],
    },
    phone: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    notes: { type: String, default: '' },
    tags: { type: [String], default: [] },
    isAccountingFirm: { type: Boolean, default: false },
    programs: { type: [clientProgramSchema], default: [] },
    contracts: { type: [contractSchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Zgodność wsteczna: `client.email` = główny adres. Uwaga — wirtuale NIE działają
// przy `.lean()`, więc konsumenci pracujący na lean() muszą czytać `emails[0]`.
clientSchema.virtual('email').get(function () {
  return this.emails?.[0] || '';
});

// Indexes for common query patterns
clientSchema.index({ name: 1 });
clientSchema.index({ nip: 1 });
clientSchema.index({ tags: 1 });
clientSchema.index({ emails: 1 });
clientSchema.index({ 'programs.program': 1 });

// Przy HMR w dev mongoose trzyma model skompilowany ze STAREJ wersji schematu
// (cache `mongoose.models` żyje tyle, co proces). Po zmianie schematu dawało to
// walidację na nieistniejących już polach — dlatego w dev rejestrujemy od nowa.
if (process.env.NODE_ENV !== 'production' && mongoose.models.Client) {
  mongoose.deleteModel('Client');
}

export const Client = mongoose.models.Client || mongoose.model('Client', clientSchema);
