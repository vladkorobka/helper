'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter, useParams } from 'next/navigation';
import moment from 'moment';
import { toast } from 'sonner';
import Layout from '../../../components/layout/Layout.jsx';
import ConfirmDialog from '../../../components/shared/ConfirmDialog.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import api from '../../../lib/api.js';
import { getErrorMessage } from '../../../lib/utils.js';
import {
  CheckIcon,
  XMarkIcon,
  PlusIcon,
  AtSymbolIcon,
  ArrowUturnLeftIcon,
} from '@heroicons/react/24/outline';
import CustomSelect from '../../../components/ui/CustomSelect.jsx';
import Switch from '../../../components/ui/Switch.jsx';
import FormPageSkeleton from '../../../components/ui/FormPageSkeleton.jsx';
import GlassDatePicker from '../../../components/shared/GlassDatePicker.jsx';

const INITIAL = {
  date: moment().format('YYYY-MM-DD'),
  client: '',
  email: '',
  orderedBy: '',
  duration: 0,
  description: '',
  note: '',
  internalNote: '',
  service_type: '',
  contract: null,
  priceType: 0,
  category: '',
  commute: false,
  needsInvoice: false,
  reportSent: false,
  invoiced: false,
  executor: '',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Zlecenie na umowę: service_type = 'Umowa' + `contract` = _id umowy klienta.
// W selekcie „Rodzaj usługi” umowy mają wartość `contract:<id>`.
const CONTRACT_TYPE = 'Umowa';
const CONTRACT_PREFIX = 'contract:';

const TICKET_SKELETON_ROWS = [
  { cols: 2 },
  { cols: 1 },
  { cols: 2 },
  { cols: 1, type: 'textarea' },
  { cols: 1, type: 'textarea-sm' },
  { cols: 1 },
  { cols: 3 },
];

export default function TicketFormPage() {
  const DEFAULT_PRICE = 250;
  const { id } = useParams();
  const { user } = useAuth();
  const router = useRouter();
  const isEdit = !!id;

  const [form, setForm] = useState({ ...INITIAL, executor: user?._id || '' });
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(0);

  const [clients, setClients] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [settings, setSettings] = useState({
    priceTypes: [],
    serviceTypes: [],
    executionTypes: [],
    categoryPriceDefaults: {},
  });

  // Client autocomplete
  const [clientSearch, setClientSearch] = useState('');
  const [clientDropdown, setClientDropdown] = useState(false);
  const [filteredClients, setFilteredClients] = useState([]);
  const clientRef = useRef(null);

  // orderedBy combobox
  const [orderedByInput, setOrderedByInput] = useState('');
  const [orderedByDropdown, setOrderedByDropdown] = useState(false);
  const orderedByRef = useRef(null);

  // email combobox (lista adresów klienta + dopisanie nowego)
  const [emailDropdown, setEmailDropdown] = useState(false);
  const [addingEmail, setAddingEmail] = useState(false);
  const emailRef = useRef(null);

  // Sync current user as default executor for new tickets
  // (user may arrive after component mounts due to async auth check)
  useEffect(() => {
    if (!isEdit && user?._id) {
      setForm((p) => ({ ...p, executor: p.executor || user._id }));
    }
  }, [user?._id, isEdit]);

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Load form data
  useEffect(() => {
    const load = async () => {
      try {
        const [clientsRes, settingsRes, employeesRes] =
          await Promise.allSettled([
            api.get('/clients/dropdown'),
            api.get('/settings'),
            api.get('/employees/executors'),
          ]);
        if (clientsRes.status === 'fulfilled')
          setClients(clientsRes.value.data);
        if (settingsRes.status === 'fulfilled')
          setSettings(settingsRes.value.data);
        if (employeesRes.status === 'fulfilled')
          setEmployees(employeesRes.value.data);

        if (isEdit) {
          const { data } = await api.get(`/tickets/${id}`);
          setForm({
            date: moment(data.date).format('YYYY-MM-DD'),
            client: data.client?._id || data.client || '',
            email: data.email || '',
            orderedBy: data.orderedBy || '',
            description: data.description || '',
            note: data.note || '',
            internalNote: data.internalNote || '',
            service_type: data.service_type || '',
            contract: data.contract || null,
            priceType: data.priceType || 0,
            category: data.category || '',
            commute: data.commute || false,
            needsInvoice: data.needsInvoice || false,
            reportSent: data.reportSent || false,
            invoiced: data.invoiced || false,
            executor: data.executor?._id || data.executor || user?._id || '',
          });
          if (data.duration) {
            setHours(Math.floor(data.duration / 60));
            setMinutes(data.duration % 60);
          }
          if (data.client?.name) setClientSearch(data.client.name);
          if (data.orderedBy) setOrderedByInput(data.orderedBy);
        } else {
          const sTypes = settingsRes.value?.data?.serviceTypes || [];
          const pTypes = settingsRes.value?.data?.priceTypes || [];
          const eTypes = settingsRes.value?.data?.executionTypes || [];
          const category = user?.preferredCategory || eTypes[0] || '';
          const catDefault =
            settingsRes.value?.data?.categoryPriceDefaults?.[category];
          setForm((p) => ({
            ...p,
            priceType:
              catDefault != null
                ? Number(catDefault)
                : pTypes.includes(DEFAULT_PRICE)
                  ? DEFAULT_PRICE
                  : pTypes[0] || 0,
            service_type: sTypes.includes('Zlecenie')
              ? 'Zlecenie'
              : sTypes[0] || '',
            category,
          }));
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  // Sync client search display after clients loaded
  useEffect(() => {
    if (form.client && clients.length && !clientSearch) {
      const c = clients.find((x) => x._id === form.client);
      if (c) setClientSearch(c.name);
    }
  }, [form.client, clients]);

  // Auto-fill email from client
  useEffect(() => {
    if (form.client && !isEdit) {
      const c = clients.find((x) => x._id === form.client);
      if (c) setForm((p) => ({ ...p, email: c.emails?.[0] || p.email }));
    }
  }, [form.client]);

  // Domyślna cena kategorii — tylko przy ręcznej zmianie kategorii,
  // żeby nie nadpisywać ceny zapisanej w edytowanym zleceniu.
  const handleCategoryChange = (category) => {
    const def = settings.categoryPriceDefaults?.[category];
    setForm((p) => ({
      ...p,
      category,
      ...(def != null && { priceType: Number(def) }),
    }));
  };

  // Outside click handlers
  useEffect(() => {
    const h = (e) => {
      if (clientRef.current && !clientRef.current.contains(e.target))
        setClientDropdown(false);
      if (orderedByRef.current && !orderedByRef.current.contains(e.target))
        setOrderedByDropdown(false);
      if (emailRef.current && !emailRef.current.contains(e.target))
        setEmailDropdown(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((p) => ({ ...p, [name]: type === 'checkbox' ? checked : value }));
  };

  const handleClientSearch = (e) => {
    const q = e.target.value;
    setClientSearch(q);
    setClientDropdown(true);
    if (!q.trim()) {
      setFilteredClients(clients);
      return;
    }
    const lq = q.toLowerCase();
    setFilteredClients(
      clients.filter(
        (c) =>
          c.name?.toLowerCase().includes(lq) ||
          c.code?.toLowerCase().includes(lq) ||
          c.nip?.includes(lq) ||
          c.tags?.some((t) => t.toLowerCase().includes(lq)),
      ),
    );
  };

  const handleClientSelect = (client) => {
    // Nowe zlecenie: rodzaj usługi wg umów klienta — pierwsza umowa z listy,
    // a gdy klient nie ma umów — „Zlecenie”.
    const firstContract = client.contracts?.[0];
    const typeUpdate = (p) => {
      if (!isEdit) {
        if (firstContract)
          return { service_type: CONTRACT_TYPE, contract: firstContract._id };
        if (settings.serviceTypes.includes('Zlecenie'))
          return { service_type: 'Zlecenie', contract: null };
        return { contract: null };
      }
      // Edycja: umowa poprzedniego klienta nie pasuje do nowego.
      if (client._id === p.client) return {};
      return {
        contract:
          p.service_type === CONTRACT_TYPE ? firstContract?._id || null : null,
      };
    };
    setForm((p) => ({
      ...p,
      client: client._id,
      email: client.emails?.[0] || p.email,
      orderedBy: '',
      ...typeUpdate(p),
    }));
    setClientSearch(client.name);
    setClientDropdown(false);
    setOrderedByInput('');
  };

  const handleSubmit = async (sendEmail = false) => {
    if (!form.client) {
      toast.error('Wybierz klienta');
      return;
    }
    if (!form.description) {
      toast.error('Opis jest wymagany');
      return;
    }
    if (!form.service_type) {
      toast.error('Wybierz rodzaj usługi');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        duration: (parseInt(hours) || 0) * 60 + (parseInt(minutes) || 0),
        reportSent: sendEmail ? true : form.reportSent,
        // Explicit signal that the user pressed "wyślij" now.
        // Without this the backend can't tell "send now" from
        // "already sent earlier" and re-sends on every save.
        sendEmail,
      };

      if (isEdit) {
        await api.put(`/tickets/${id}`, payload);
      } else {
        await api.post('/tickets', payload);
      }
      toast.success(isEdit ? 'Zlecenie zaktualizowane' : 'Zlecenie utworzone');
      router.push('/tickets');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.delete(`/tickets/${id}`);
      toast.success('Zlecenie usunięte');
      router.push('/tickets');
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const selectedClient = clients.find((c) => c._id === form.client);

  const clientContracts = selectedClient?.contracts || [];
  const selectedContract =
    form.service_type === CONTRACT_TYPE && form.contract
      ? clientContracts.find((c) => c._id === form.contract)
      : null;

  // Opcje „Rodzaj usługi”: klient z umowami → Zlecenie + nazwy umów;
  // bez umów → typy z ustawień (jak dotychczas).
  const serviceValue = form.contract
    ? `${CONTRACT_PREFIX}${form.contract}`
    : form.service_type;
  const serviceOptions = clientContracts.length
    ? [
        { value: 'Zlecenie', label: 'Zlecenie' },
        ...clientContracts.map((c) => ({
          value: `${CONTRACT_PREFIX}${c._id}`,
          label: c.name,
        })),
      ]
    : settings.serviceTypes.map((t) => ({ value: t, label: t }));
  // Edycja: zachowaj bieżącą wartość, nawet jeśli nie ma jej już na liście
  // (np. umowa usunięta z kartoteki albo inny typ z ustawień).
  if (serviceValue && !serviceOptions.some((o) => o.value === serviceValue))
    serviceOptions.push({
      value: serviceValue,
      label: form.contract ? `${CONTRACT_TYPE} (usunięta)` : form.service_type,
    });

  const handleServiceChange = (val) =>
    setForm((p) =>
      val.startsWith(CONTRACT_PREFIX)
        ? { ...p, service_type: CONTRACT_TYPE, contract: val.slice(CONTRACT_PREFIX.length) }
        : { ...p, service_type: val, contract: null },
    );

  // Wykorzystanie wybranej umowy w miesiącu zlecenia przez inne zlecenia tej umowy.
  const [contractUsed, setContractUsed] = useState(null);
  const selectedContractId = selectedContract?._id || null;
  useEffect(() => {
    if (!selectedContractId) {
      setContractUsed(null);
      return;
    }
    let cancelled = false;
    api
      .get(`/clients/${form.client}/contract-usage`, {
        params: {
          contract: selectedContractId,
          date: form.date,
          ...(isEdit ? { exclude: id } : {}),
        },
      })
      .then(({ data }) => !cancelled && setContractUsed(data.usedMinutes))
      .catch(() => !cancelled && setContractUsed(null));
    return () => {
      cancelled = true;
    };
  }, [selectedContractId, form.client, form.date, isEdit, id]);
  const contractLimit = Math.round((selectedContract?.hoursPerMonth || 0) * 60);

  const emailCandidate = form.email.trim().toLowerCase();
  const canAddEmail =
    !!form.client && EMAIL_RE.test(emailCandidate) && !addingEmail;

  /**
   * Dopisuje adres z pola do listy e-maili klienta.
   * Jeśli klient już go ma — nic nie zapisuje, pole zostaje bez zmian.
   */
  const handleAddClientEmail = async () => {
    if (!canAddEmail) return;

    if (selectedClient?.emails?.includes(emailCandidate)) {
      toast.info('Ten adres jest już przypisany do klienta');
      setEmailDropdown(false);
      return;
    }

    setAddingEmail(true);
    try {
      const { data } = await api.post(`/clients/${form.client}/emails`, {
        email: emailCandidate,
      });
      // Odśwież lokalną listę klientów, żeby dropdown pokazał nowy adres.
      setClients((prev) =>
        prev.map((c) =>
          c._id === form.client ? { ...c, emails: data.emails } : c,
        ),
      );
      setForm((p) => ({ ...p, email: emailCandidate }));
      toast[data.added ? 'success' : 'info'](
        data.added
          ? 'E-mail dodany do klienta'
          : 'Ten adres jest już przypisany do klienta',
      );
      setEmailDropdown(false);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setAddingEmail(false);
    }
  };

  const st = form.invoiced ? 'invoiced' : form.reportSent ? 'sent' : 'waiting';
  const label = {
    waiting: 'Klient oczekuje na raport',
    sent: 'Raport wysłany',
    invoiced: 'Zlecenie zafakturowane',
  }[st];

  const cls = {
    waiting: 'bg-amber-50 text-amber-700 border border-amber-200',
    sent: 'bg-sky-50 text-sky-700 border border-sky-200',
    invoiced: 'bg-teal-50 text-teal-700 border border-teal-200',
  }[st];

  if (loading)
    return (
      <Layout>
        <FormPageSkeleton rows={TICKET_SKELETON_ROWS} scrollable />
      </Layout>
    );

  return (
    <Layout>
      <div className="max-w-3xl mx-auto">
        <div className="card flex flex-col h-[calc(100vh-120px)]">
          {/* Header */}
          <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center">
            <h1 className="text-sm font-medium text-gray-600">
              {isEdit ? 'Edytuj zlecenie' : 'Nowe zlecenie'}
            </h1>
            {isEdit && (
              <span
                className={`text-xs px-3 py-1 rounded-full font-medium ${cls}`}
              >
                {label}
              </span>
            )}
          </div>

          <div className="p-6 space-y-4 flex-1 min-h-0 overflow-y-auto custom-scrollbar">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Date */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Data *
                </label>
                <GlassDatePicker
                  value={form.date}
                  onChange={(val) => setForm((p) => ({ ...p, date: val }))}
                />
              </div>

              {/* Executor */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Wykonawca
                </label>
                <CustomSelect
                  value={form.executor}
                  onChange={(val) => setForm((p) => ({ ...p, executor: val }))}
                  options={employees.map((e) => ({
                    value: e._id,
                    label: `${e.name} ${e.surname}`,
                  }))}
                  placeholder="Wybierz wykonawcę..."
                />
              </div>
            </div>

            {/* Client autocomplete */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Klient *
              </label>
              <div ref={clientRef} className="relative">
                <input
                  className="input"
                  value={clientSearch}
                  onChange={handleClientSearch}
                  onFocus={() => {
                    setClientDropdown(true);
                    setFilteredClients(clients);
                  }}
                  placeholder="Szukaj po nazwie, kodzie, NIP lub tagach..."
                />
                {clientDropdown && filteredClients.length > 0 && (
                  <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-52 overflow-y-auto">
                    {filteredClients.map((c) => (
                      <div
                        key={c._id}
                        onClick={() => handleClientSelect(c)}
                        className="px-4 py-2.5 hover:bg-sky-50 cursor-pointer border-b border-gray-50 last:border-0"
                      >
                        <div className="font-medium text-sm text-gray-900">
                          {c.code}
                        </div>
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
            </div>

            {/* Ordered by — combobox */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Kto zlecił
                </label>
                <div ref={orderedByRef} className="relative">
                  <input
                    className="input"
                    value={orderedByInput}
                    onChange={(e) => {
                      setOrderedByInput(e.target.value);
                      setForm((p) => ({ ...p, orderedBy: e.target.value }));
                      if (form.client) setOrderedByDropdown(true);
                    }}
                    onFocus={() => {
                      if (form.client && selectedClient?.contactPerson?.length)
                        setOrderedByDropdown(true);
                    }}
                    placeholder="Wpisz lub wybierz..."
                    disabled={!form.client}
                  />
                  {orderedByDropdown &&
                    selectedClient?.contactPerson?.length > 0 && (
                      <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-40 overflow-y-auto">
                        {selectedClient.contactPerson
                          .filter(
                            (p) =>
                              !orderedByInput ||
                              p
                                .toLowerCase()
                                .includes(orderedByInput.toLowerCase()),
                          )
                          .map((p, i) => (
                            <div
                              key={i}
                              onClick={() => {
                                setOrderedByInput(p);
                                setForm((f) => ({ ...f, orderedBy: p }));
                                setOrderedByDropdown(false);
                              }}
                              className="px-4 py-2 hover:bg-sky-50 cursor-pointer text-sm text-gray-800 border-b border-gray-50 last:border-0"
                            >
                              {p}
                            </div>
                          ))}
                      </div>
                    )}
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-sm font-medium text-gray-700">
                    E-mail
                  </label>
                  <button
                    type="button"
                    onClick={handleAddClientEmail}
                    disabled={!canAddEmail}
                    title={
                      !form.client
                        ? 'Najpierw wybierz klienta'
                        : !EMAIL_RE.test(emailCandidate)
                          ? 'Wpisz poprawny adres e-mail'
                          : 'Dopisz ten adres do klienta'
                    }
                    className="text-xs text-sky-600 hover:underline flex items-center gap-0.5 disabled:text-gray-300 disabled:no-underline disabled:cursor-not-allowed"
                  >
                    <PlusIcon className="h-3.5 w-3.5" />
                    {addingEmail ? 'Dodaję...' : 'Dodaj e-mail'}
                  </button>
                </div>
                <div ref={emailRef} className="relative">
                  <input
                    type="email"
                    name="email"
                    value={form.email}
                    onChange={(e) => {
                      handleChange(e);
                      if (selectedClient?.emails?.length) setEmailDropdown(true);
                    }}
                    onFocus={() => {
                      if (selectedClient?.emails?.length) setEmailDropdown(true);
                    }}
                    className="input"
                    autoComplete="off"
                  />
                  {emailDropdown && selectedClient?.emails?.length > 0 && (
                    <div className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg max-h-40 overflow-y-auto">
                      {selectedClient.emails.map((em, i) => (
                        <div
                          key={em}
                          onClick={() => {
                            setForm((f) => ({ ...f, email: em }));
                            setEmailDropdown(false);
                          }}
                          className="px-4 py-2 hover:bg-sky-50 cursor-pointer text-sm text-gray-800 border-b border-gray-50 last:border-0 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">{em}</span>
                          {i === 0 && (
                            <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-100 text-[11px] leading-none">
                              Główny
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Description */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Opis *
              </label>
              <textarea
                name="description"
                value={form.description}
                onChange={handleChange}
                rows={4}
                className="input resize-none"
                required
              />
            </div>

            {/* Note */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Uwagi
              </label>
              <textarea
                name="note"
                value={form.note}
                onChange={handleChange}
                rows={2}
                className="input resize-none"
              />
            </div>

            {/* Internal note */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Notatka wewnętrzna
              </label>
              <textarea
                name="internalNote"
                value={form.internalNote}
                onChange={handleChange}
                rows={2}
                className="input resize-none"
              />
            </div>

            {/* Time */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Czas
              </label>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    onBlur={(e) => { if (e.target.value === '') setHours(0); }}
                    className="input w-16 text-center"
                  />
                  <span className="text-sm text-gray-500">godz</span>
                </div>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={59}
                    step={5}
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    onBlur={(e) => { if (e.target.value === '') setMinutes(0); }}
                    className="input w-16 text-center"
                  />
                  <span className="text-sm text-gray-500">min</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Rodzaj usługi *
                </label>
                <CustomSelect
                  value={serviceValue}
                  onChange={handleServiceChange}
                  options={serviceOptions}
                  placeholder="Wybierz..."
                />
                {selectedContract && contractUsed != null && (
                  <p className="text-xs text-sky-600 mt-1">
                    {selectedContract.name}: wykorzystano {contractUsed} min
                    (wyłącznie) z {contractLimit} min
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Cena
                </label>
                <CustomSelect
                  value={form.priceType}
                  onChange={(val) => setForm((p) => ({ ...p, priceType: val }))}
                  options={[
                    ...settings.priceTypes.map((t) => ({
                      value: t,
                      label: `${t} zł/h`,
                    })),
                  ]}
                  placeholder="Wybierz cenę..."
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Kategoria *
                </label>
                <CustomSelect
                  value={form.category}
                  onChange={handleCategoryChange}
                  options={[
                    ...settings.executionTypes.map((t) => ({
                      value: t,
                      label: t,
                    })),
                  ]}
                  placeholder="Wybierz kategorię..."
                />
              </div>
            </div>

            {/* Toggles */}
            <div className="flex flex-wrap gap-6 pt-2">
              <Switch
                checked={form.commute}
                onChange={(v) => setForm((p) => ({ ...p, commute: v }))}
                label="Dojazd"
              />
              <Switch
                checked={form.needsInvoice}
                onChange={(v) => setForm((p) => ({ ...p, needsInvoice: v }))}
                label="Do fakturowania"
              />
              {/* invoiced is irreversible — read-only once true */}
              {form.needsInvoice && (
                <Switch
                  checked={form.invoiced}
                  onChange={(v) => setForm((p) => ({ ...p, invoiced: v }))}
                  disabled={form.invoiced}
                  label={
                    <>
                      Zafakturowane
                      {form.invoiced && (
                        <span className="ml-1 text-xs text-gray-400">
                          (nieodwracalne)
                        </span>
                      )}
                    </>
                  }
                />
              )}
            </div>

            <div>
              <div>
                {isEdit && (
                  <button
                    onClick={() => setDeleteDialog(true)}
                    className="btn-danger text-sm"
                  >
                    <XMarkIcon className="h-4 w-4" />
                    Usuń
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="px-6 py-4 border-t border-gray-100 flex justify-end items-center gap-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() => router.push('/tickets')}
                className="btn-ghost"
              >
                <ArrowUturnLeftIcon className="h-4 w-4" />
                Anuluj
              </button>
              <button
                onClick={() => handleSubmit(true)}
                disabled={saving}
                className="btn bg-teal-500 text-white hover:bg-teal-600"
                title="Zapisz i wyślij email"
              >
                <AtSymbolIcon className="h-4 w-4" />
              </button>
              <button
                onClick={() => handleSubmit(false)}
                disabled={saving}
                className="btn-primary"
              >
                <CheckIcon className="h-4 w-4" />
                {saving ? 'Zapisuję...' : 'Zapisz'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deleteDialog}
        title="Usuń zlecenie"
        message="Tej operacji nie można cofnąć."
        onConfirm={handleDelete}
        onCancel={() => setDeleteDialog(false)}
        loading={deleting}
      />
    </Layout>
  );
}
