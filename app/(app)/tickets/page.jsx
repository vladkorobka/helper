'use client';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import Link from 'next/link';
import moment from 'moment';
import Layout from '../../../components/layout/Layout.jsx';
import SortableHeader from '../../../components/shared/SortableHeader.jsx';
import StatusBadge from '../../../components/shared/StatusBadge.jsx';
import MonthYearPicker from '../../../components/shared/MonthYearPicker.jsx';
import CustomSelect from '../../../components/ui/CustomSelect.jsx';
import {
  STATUS_FILTER_OPTIONS,
  INVOICE_FILTER_OPTIONS,
} from '../../../lib/ticketFilters.js';
import ExportCsvModal from '../../../components/shared/ExportCsvModal.jsx';
import api from '../../../lib/api.js';
import { TICKETS_SCROLL_KEY } from '../../../lib/ticketsView.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import { formatDateDisplay, formatDuration } from '../../../lib/utils.js';
import {
  PlusIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
  ChevronDoubleDownIcon,
  ChevronDoubleUpIcon,
  EllipsisHorizontalIcon,
  ArrowDownTrayIcon,
  DocumentArrowDownIcon,
  PlusCircleIcon,
} from '@heroicons/react/24/outline';

const SORT_KEY = 'helper_tickets_sort_v2';
const FILTER_KEY = 'helper_tickets_filters';
const MONTH_KEY = 'helper_tickets_month';
const WHOLE_YEAR_KEY = 'helper_tickets_whole_year';

const DEFAULT_FILTERS = {
  search: '',
  client: '',
  executor: '',
  status: '',
  needsInvoice: '',
};

function getSaved(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch {
    return fallback;
  }
}

function getSavedFilters() {
  return { ...DEFAULT_FILTERS, ...getSaved(FILTER_KEY, {}) };
}

function getSavedMonth() {
  try {
    const raw = localStorage.getItem(MONTH_KEY);
    const m = raw && moment(raw, 'MM-YYYY', true);
    return m && m.isValid() ? m.toDate() : new Date();
  } catch {
    return new Date();
  }
}

export default function TicketsPage() {
  const { user } = useAuth();
  const canExport = user?.role === 'superadmin' || !!user?.canExportCsv;
  const [tickets, setTickets] = useState([]);
  const [clients, setClients] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState(getSavedFilters);
  const [sort, setSort] = useState(() =>
    getSaved(SORT_KEY, { field: 'date', order: 'desc' }),
  );
  const [month, setMonth] = useState(getSavedMonth);
  const [wholeYear, setWholeYear] = useState(
    () => getSaved(WHOLE_YEAR_KEY, false) === true,
  );
  const [filterOpen, setFilterOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const scrollRef = useRef(null);
  const scrollRestored = useRef(false);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  // Load dropdowns once
  useEffect(() => {
    Promise.all([
      api.get('/clients/dropdown'),
      api.get('/employees/executors'),
    ]).then(([c, e]) => {
      setClients(c.data);
      setEmployees(e.data);
    });
  }, []);

  // Fetch tickets when filters/sort/month change
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({
      sortField: sort.field,
      sortOrder: sort.order,
    });
    if (wholeYear) params.set('year', String(month.getFullYear()));
    else params.set('date', moment(month).format('MM-YYYY'));
    if (filters.search) params.set('search', filters.search);
    if (filters.client) params.set('client', filters.client);
    if (filters.executor) params.set('executor', filters.executor);
    if (filters.status) params.set('status', filters.status);
    if (filters.needsInvoice) params.set('needsInvoice', filters.needsInvoice);

    api
      .get(`/tickets?${params}`, { signal: controller.signal })
      .then(({ data }) => setTickets(data))
      .catch(() => {})
      .finally(() => setLoading(false));

    localStorage.setItem(FILTER_KEY, JSON.stringify(filters));
    localStorage.setItem(SORT_KEY, JSON.stringify(sort));
    localStorage.setItem(MONTH_KEY, moment(month).format('MM-YYYY'));
    localStorage.setItem(WHOLE_YEAR_KEY, JSON.stringify(wholeYear));

    return () => controller.abort();
  }, [filters, sort, month, wholeYear]);

  // Restore scroll position once the list is rendered (same session only)
  useLayoutEffect(() => {
    if (loading || scrollRestored.current) return;
    scrollRestored.current = true;
    const saved = Number(sessionStorage.getItem(TICKETS_SCROLL_KEY));
    if (saved && scrollRef.current) scrollRef.current.scrollTop = saved;
  }, [loading, tickets]);

  // Remember scroll position while browsing the list
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      sessionStorage.setItem(TICKETS_SCROLL_KEY, String(el.scrollTop));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  const handleSort = (field) => {
    setSort((prev) => ({
      field,
      order: prev.field === field && prev.order === 'desc' ? 'asc' : 'desc',
    }));
  };

  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSort({ field: 'date', order: 'desc' });
    setMonth(new Date());
    setWholeYear(false);
  };

  const hasActiveFilters =
    Object.values(filters).some(Boolean) ||
    wholeYear ||
    moment(month).format('MM-YYYY') !== moment().format('MM-YYYY');

  return (
    <Layout>
      {/* <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Zlecenia</h1>
        <div className="flex items-center gap-2">
          <button onClick={() => setExportOpen(true)} className="btn-ghost">
            <ArrowDownTrayIcon className="h-4 w-4" />
            Eksport do CSV
          </button>
          <Link href="/tickets/new" className="btn-success">
            <PlusIcon className="h-4 w-4" />
            Nowe zlecenie
          </Link>
        </div>
      </div> */}
      {exportOpen && <ExportCsvModal onClose={() => setExportOpen(false)} />}

      <div className="card flex flex-col h-[calc(100vh-120px)]">
        {/* Search + filter toggle */}
        <div className="flex-none p-4 border-b border-gray-100/60">
          <div className="flex justify-between items-center gap-3 mx-auto mb-3">
            <h2 className="w-100 text-sm font-semibold text-gray-700">
              Zlecenia
            </h2>

            <div className="w-110 flex items-center gap-2">
              {/* Search */}
              <div className="relative flex-1">
                <MagnifyingGlassIcon className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  className="input pl-9"
                  placeholder="Szukaj po opisie, kliencie, wykonawcy..."
                  value={filters.search}
                  onChange={(e) =>
                    setFilters((p) => ({ ...p, search: e.target.value }))
                  }
                />
              </div>

              {/* Filtry */}
              <button
                onClick={() => setFilterOpen((v) => !v)}
                className={`btn text-sm border px-3 py-1.5 rounded-xl gap-1 transition ${filterOpen ? 'bg-sky-50 border-sky-300 text-sky-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}
              >
                {filterOpen ? (
                  <ChevronDoubleUpIcon className="h-4 w-4" />
                ) : (
                  <ChevronDoubleDownIcon className="h-4 w-4" />
                )}
                Filtry
                {hasActiveFilters && (
                  <span className="w-2 h-2 rounded-full bg-sky-500 ml-0.5" />
                )}
              </button>
            </div>

            {/* Export + New ticket buttons */}
            <div className="w-100 flex justify-end items-center gap-2">
              {canExport && (
                <button onClick={() => setExportOpen(true)} className="btn-ghost">
                  <ArrowDownTrayIcon className="h-4 w-4" />
                  Eksport
                </button>
              )}
              <Link href="/tickets/new" className="btn-success">
                <PlusIcon className="h-4 w-4" />
                Nowe zlecenie
              </Link>
            </div>
          </div>

          {/* Expandable filters */}
          <div
            className={`${filterOpen ? 'max-h-40 opacity-100' : 'max-h-0 opacity-0 overflow-hidden'} transition-all duration-300`}
          >
            <div className="flex flex-wrap gap-3 justify-center pt-2 pb-1">
              {/* Month picker */}
              {/* Okres: miesiąc / cały rok — jedna grupa.
                  z-30: backdrop-filter tworzy własny kontekst nakładania,
                  bez tego popup kalendarza chowa się pod nagłówkiem tabeli. */}
              <div
                className="relative z-30 flex items-stretch rounded-lg"
                style={{
                  background: 'rgba(255,255,255,0.55)',
                  border: '1px solid rgba(203,213,225,0.6)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                }}
              >
                <MonthYearPicker
                  value={month}
                  onChange={setMonth}
                  yearOnly={wholeYear}
                  bare
                />
                <div className="w-px my-1.5 bg-slate-300/60" />
                <label className="flex items-center gap-1.5 px-3 text-[13px] leading-none text-gray-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    className="m-0 h-3.5 w-3.5 accent-blue-600 cursor-pointer"
                    checked={wholeYear}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setWholeYear(on);
                      // Lata dostępne od 2026 — wcześniejszy rok przesuwamy.
                      if (on && month.getFullYear() < 2026)
                        setMonth(new Date(2026, month.getMonth(), 1));
                    }}
                  />
                  Cały rok
                </label>
              </div>

              {/* <select className="input w-auto px-3 py-1.5 rounded-xl" value={filters.client}
                onChange={(e) => setFilters((p) => ({ ...p, client: e.target.value }))}>
                <option value="">Wszyscy klienci</option>
                {clients.map((c) => <option key={c._id} value={c._id}>{c.code}</option>)}
              </select> */}

              <div className="w-56">
                <CustomSelect
                  value={filters.executor}
                  onChange={(val) =>
                    setFilters((p) => ({ ...p, executor: val }))
                  }
                  options={[
                    { value: '', label: 'Wszyscy wykonawcy' },
                    ...employees.map((e) => ({
                      value: e._id,
                      label: `${e.name} ${e.surname}`,
                    })),
                  ]}
                  placeholder="Wszyscy wykonawcy"
                />
              </div>

              <div className="w-56">
                <CustomSelect
                  value={filters.status}
                  onChange={(val) =>
                    setFilters((p) => ({ ...p, status: val }))
                  }
                  options={STATUS_FILTER_OPTIONS}
                  placeholder="Wszystkie statusy"
                />
              </div>

              <div className="w-56">
                <CustomSelect
                  value={filters.needsInvoice}
                  onChange={(val) =>
                    setFilters((p) => ({ ...p, needsInvoice: val }))
                  }
                  options={INVOICE_FILTER_OPTIONS}
                  placeholder="Faktura: wszystkie"
                />
              </div>

              <button
                onClick={resetFilters}
                className="text-sm text-red-500 hover:text-red-700 flex items-center gap-1"
              >
                <XMarkIcon className="h-4 w-4" /> Resetuj
              </button>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-hidden">
          <div ref={scrollRef} className="overflow-auto h-full custom-scrollbar">
            <table className="w-full">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-gray-100">
                <tr>
                  <SortableHeader
                    field="status"
                    sort={sort}
                    onSort={handleSort}
                    className="w-[90px] text-center"
                  >
                    Status
                  </SortableHeader>
                  <SortableHeader
                    field="date"
                    sort={sort}
                    onSort={handleSort}
                    className="w-[110px] text-center"
                  >
                    Data
                  </SortableHeader>
                  <SortableHeader
                    field="client"
                    sort={sort}
                    onSort={handleSort}
                    className="w-[22ch] max-w-[22ch]"
                  >
                    Klient
                  </SortableHeader>
                  <SortableHeader
                    field="description"
                    sort={sort}
                    onSort={handleSort}
                  >
                    Opis
                  </SortableHeader>
                  <SortableHeader
                    field="executor"
                    sort={sort}
                    onSort={handleSort}
                    className="hidden lg:table-cell w-[150px]"
                  >
                    Wykonawca
                  </SortableHeader>
                  <th className="table-header w-[50px]" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {loading ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="table-cell text-center py-12 text-gray-400"
                    >
                      <div className="flex justify-center">
                        <div className="w-6 h-6 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
                      </div>
                    </td>
                  </tr>
                ) : tickets.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="table-cell text-center py-12 text-gray-400"
                    >
                      Brak zleceń dla wybranych filtrów
                    </td>
                  </tr>
                ) : (
                  tickets.map((t) => (
                    <tr
                      key={t._id}
                      className="hover:bg-gray-50 transition [&>td]:!py-2"
                    >
                      <td className="table-cell text-center">
                        <div className="flex flex-col items-center gap-1">
                          <StatusBadge status={t.status} compact />
                          {t.needsInvoice && (
                            <span className="text-[10px] font-bold leading-4 px-1 rounded bg-violet-50 text-violet-600">
                              FV
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="table-cell text-center text-gray-500 whitespace-nowrap text-xs">
                        {formatDateDisplay(t.date)}
                      </td>
                      <td className="table-cell font-medium text-gray-900 w-[22ch] max-w-[22ch]">
                        <div
                          className="truncate max-w-[22ch]"
                          title={t.client?.code}
                        >
                          {t.client?.code}
                        </div>
                      </td>
                      <td className="table-cell text-gray-600 max-w-0 truncate">
                        <div className="truncate">{t.description}</div>
                        {/* <div className="text-xs text-gray-400 mt-0.5">
                        {formatDuration(t.duration)}
                      </div> */}
                      </td>
                      <td className="hidden lg:table-cell table-cell text-gray-500 whitespace-nowrap">
                        {t.executor?.name} {t.executor?.surname}
                      </td>
                      <td className="table-cell">
                        <Link
                          href={`/tickets/${t._id}`}
                          className="p-1.5 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition inline-flex"
                        >
                          <EllipsisHorizontalIcon className="h-5 w-5" />
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Layout>
  );
}
