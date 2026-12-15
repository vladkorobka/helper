'use client';
import { useState, useEffect, useRef, useMemo } from 'react';
import {
  ArrowDownTrayIcon,
  XMarkIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import api from '../../lib/api.js';
import { getErrorMessage } from '../../lib/utils.js';
import GlassDatePicker from './GlassDatePicker.jsx';
import CustomSelect from '../ui/CustomSelect.jsx';
import {
  STATUS_FILTER_OPTIONS,
  INVOICE_FILTER_OPTIONS,
} from '../../lib/ticketFilters.js';

function formatYMD(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatPL(ymd) {
  const [y, m, d] = ymd.split('-');
  return `${d}.${m}.${y}`;
}

export default function ExportCsvModal({ onClose }) {
  const now = new Date();
  const [from, setFrom] = useState(
    formatYMD(new Date(now.getFullYear(), now.getMonth(), 1)),
  );
  const [to, setTo] = useState(
    formatYMD(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  );
  const [status, setStatus] = useState(''); // '' = wszystkie
  const [needsInvoice, setNeedsInvoice] = useState(''); // '' = wszystkie
  const [oldest, setOldest] = useState(null); // YYYY-MM-DD
  const [loading, setLoading] = useState(false);

  // Klienci (pusta lista wybranych = wszyscy)
  const [clients, setClients] = useState([]);
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState('');
  const [dropdown, setDropdown] = useState(false);
  const clientRef = useRef(null);

  useEffect(() => {
    api
      .get('/clients/dropdown')
      .then(({ data }) => setClients(data))
      .catch(() => {});
    api
      .get('/tickets/export/oldest')
      .then(({ data }) => {
        if (data.oldest) setOldest(formatYMD(new Date(data.oldest)));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const h = (e) => {
      if (clientRef.current && !clientRef.current.contains(e.target))
        setDropdown(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const selectedIds = useMemo(
    () => new Set(selected.map((c) => c._id)),
    [selected],
  );

  const filteredClients = useMemo(() => {
    const lq = search.trim().toLowerCase();
    return clients.filter(
      (c) =>
        !selectedIds.has(c._id) &&
        (!lq ||
          c.name?.toLowerCase().includes(lq) ||
          c.code?.toLowerCase().includes(lq) ||
          c.nip?.includes(lq) ||
          c.tags?.some((t) => t.toLowerCase().includes(lq))),
    );
  }, [clients, search, selectedIds]);

  const addClient = (c) => {
    setSelected((p) => [...p, c]);
    setSearch('');
  };
  const removeClient = (id) =>
    setSelected((p) => p.filter((c) => c._id !== id));

  const rangeInvalid = !!from && !!to && from > to;
  const beforeOldest = !!oldest && !!from && from < oldest;

  const handleExport = async () => {
    if (!from || !to || rangeInvalid) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ from, to });
      if (selected.length)
        params.set('clients', selected.map((c) => c._id).join(','));
      if (status) params.set('status', status);
      if (needsInvoice) params.set('needsInvoice', needsInvoice);
      const res = await api.get(`/tickets/export?${params}`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `raport ${from}_${to}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onClose();
    } catch (err) {
      // Przy responseType 'blob' treść błędu przychodzi jako Blob z JSON-em.
      const data = err?.response?.data;
      if (data instanceof Blob) {
        try {
          const json = JSON.parse(await data.text());
          toast.error(json.message || getErrorMessage(err));
          return;
        } catch {
          /* fallthrough */
        }
      }
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(15, 23, 42, 0.3)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="glass-auth-card p-6 w-full max-w-md">
        <div className="flex justify-between items-center mb-1">
          <h2 className="text-lg font-bold text-gray-800">Eksport do CSV</h2>
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-600 transition rounded-md hover:bg-white/50"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-gray-500 mb-5">Wybierz okres, filtry i klientów raportu</p>

        {/* Okres */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Od</label>
            <GlassDatePicker value={from} onChange={setFrom} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Do</label>
            <GlassDatePicker value={to} onChange={setTo} align="right" />
          </div>
        </div>
        {rangeInvalid && (
          <p className="mt-2 text-xs text-red-600">
            Data początkowa nie może być późniejsza niż data końcowa.
          </p>
        )}
        {!rangeInvalid && beforeOldest && (
          <p className="mt-2 text-xs text-amber-700 flex items-start gap-1.5">
            <ExclamationTriangleIcon className="h-4 w-4 flex-shrink-0" />
            <span>
              Najstarsze zlecenie w bazie pochodzi z dnia {formatPL(oldest)} —
              wcześniejszych zleceń nie ma.
            </span>
          </p>
        )}

        {/* Status i faktura */}
        <div className="grid grid-cols-2 gap-3 mt-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Status</label>
            <CustomSelect
              value={status}
              onChange={setStatus}
              options={STATUS_FILTER_OPTIONS}
              placeholder="Wszystkie statusy"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1.5">Faktura</label>
            <CustomSelect
              value={needsInvoice}
              onChange={setNeedsInvoice}
              options={INVOICE_FILTER_OPTIONS}
              placeholder="Faktura: wszystkie"
            />
          </div>
        </div>

        {/* Klienci */}
        <div className="mt-4 mb-6">
          <label className="block text-xs font-medium text-gray-500 mb-1.5">
            Klienci
          </label>
          {selected.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {selected.map((c) => (
                <span
                  key={c._id}
                  className="inline-flex items-center gap-1 text-xs bg-sky-100 text-sky-800 rounded-full pl-2.5 pr-1 py-1"
                >
                  {c.code || c.name}
                  <button
                    type="button"
                    onClick={() => removeClient(c._id)}
                    className="rounded-full p-0.5 hover:bg-sky-200"
                    title="Usuń"
                  >
                    <XMarkIcon className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div ref={clientRef} className="relative">
            <input
              className="input"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setDropdown(true);
              }}
              onFocus={() => setDropdown(true)}
              placeholder="Szukaj po nazwie, kodzie, NIP lub tagach..."
            />
            {dropdown && filteredClients.length > 0 && (
              <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-52 overflow-y-auto">
                {filteredClients.map((c) => (
                  <div
                    key={c._id}
                    onClick={() => addClient(c)}
                    className="px-4 py-2.5 hover:bg-sky-50 cursor-pointer border-b border-gray-50 last:border-0"
                  >
                    <div className="font-medium text-sm text-gray-900">{c.code}</div>
                    <div className="text-xs text-gray-500">
                      {c.name} {c.nip && `· NIP: ${c.nip}`}
                    </div>
                    {c.tags?.length > 0 && (
                      <div className="flex gap-1 mt-0.5 flex-wrap">
                        {c.tags.map((tag, i) => (
                          <span
                            key={i}
                            className="text-xs bg-gray-100 text-gray-600 rounded-full px-1.5 py-0.5"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <p className="mt-1.5 text-xs text-gray-400">
            {selected.length
              ? `Wybrano klientów: ${selected.length}`
              : 'Brak wyboru — eksport obejmie wszystkich klientów'}
          </p>
        </div>

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="btn-ghost">Anuluj</button>
          <button
            onClick={handleExport}
            disabled={loading || !from || !to || rangeInvalid}
            className="btn-primary"
          >
            <ArrowDownTrayIcon className="h-4 w-4" />
            {loading ? 'Pobieranie...' : 'Pobierz CSV'}
          </button>
        </div>
      </div>
    </div>
  );
}
