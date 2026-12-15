// Opcje filtrów zleceń — wspólne dla listy Zlecenia i eksportu CSV.

export const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'Wszystkie statusy' },
  { value: 'waiting', label: 'Oczekujące' },
  { value: 'invoiced', label: 'Zafakturowane' },
  { value: 'sent', label: 'Wysłane' },
];

export const INVOICE_FILTER_OPTIONS = [
  { value: '', label: 'Faktura: wszystkie' },
  { value: 'true', label: 'Do fakturowania' },
  { value: 'true_uninvoiced', label: 'Do fakturowania (bez faktury)' },
  { value: 'false', label: 'Bez fakturowania' },
];
