'use client';
import { useState, useMemo, useRef, useLayoutEffect } from 'react';
import { ArrowDownTrayIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import api from '../../lib/api.js';
import { getErrorMessage } from '../../lib/utils.js';
import Switch from '../ui/Switch.jsx';

export default function ProgramsZestawienieModal({ programs = [], onClose }) {
  const [selected, setSelected] = useState({});
  const [loading, setLoading] = useState(false);
  const listRef = useRef(null);
  // width taken by the list scrollbar — mirrored as padding on the "Wszystkie"
  // row so its toggle stays aligned with the ones inside the scrolled list
  const [scrollbarWidth, setScrollbarWidth] = useState(0);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const update = () => setScrollbarWidth(el.offsetWidth - el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [programs.length]);

  const selectedIds = useMemo(
    () => programs.filter((p) => selected[p._id]).map((p) => p._id),
    [programs, selected]
  );
  const allChecked = programs.length > 0 && selectedIds.length === programs.length;

  const toggle = (id, value) => setSelected((prev) => ({ ...prev, [id]: value }));

  const toggleAll = (value) =>
    setSelected(value ? Object.fromEntries(programs.map((p) => [p._id, true])) : {});

  const handleOk = async () => {
    if (!selectedIds.length) {
      toast.error('Wybierz co najmniej jeden program');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post(
        '/programs/zestawienie',
        { ids: selectedIds },
        { responseType: 'blob' }
      );
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Zestawienie ${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onClose();
    } catch (err) {
      // server errors come back as a blob when responseType is 'blob'
      let message = getErrorMessage(err);
      if (err.response?.data instanceof Blob) {
        try {
          const parsed = JSON.parse(await err.response.data.text());
          if (parsed?.message) message = parsed.message;
        } catch {
          /* keep default message */
        }
      }
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{
        background: 'rgba(15, 23, 42, 0.3)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="glass-auth-card p-6 w-full max-w-md flex flex-col max-h-[80vh]">
        <div className="flex justify-between items-center mb-1">
          <h2 className="text-lg font-bold text-gray-800">Zestawienie</h2>
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-600 transition rounded-md hover:bg-white/50"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-gray-500 mb-4">Wybierz programy do zestawienia</p>

        {programs.length > 0 && (
          <div
            className="flex items-center justify-between pb-2 mb-2 border-b border-gray-200/70"
            style={{ paddingRight: scrollbarWidth }}
          >
            <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">
              Wszystkie
            </span>
            <Switch checked={allChecked} onChange={toggleAll} />
          </div>
        )}

        <div ref={listRef} className="flex-1 overflow-auto custom-scrollbar -mx-1 px-1">
          {programs.length === 0 ? (
            <p className="text-sm text-gray-400 py-6 text-center">Brak programów</p>
          ) : (
            <ul className="divide-y divide-gray-100/80">
              {programs.map((p) => (
                <li key={p._id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <div className="font-mono text-sm font-medium text-gray-900">{p.code}</div>
                    <div className="text-xs text-gray-500 truncate">{p.name}</div>
                  </div>
                  <Switch
                    checked={!!selected[p._id]}
                    onChange={(v) => toggle(p._id, v)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex gap-2 justify-end mt-5">
          <button onClick={onClose} className="btn-ghost" disabled={loading}>
            Anuluj
          </button>
          <button onClick={handleOk} disabled={loading} className="btn-primary">
            <ArrowDownTrayIcon className="h-4 w-4" />
            {loading ? 'Pobieranie...' : 'OK'}
          </button>
        </div>
      </div>
    </div>
  );
}
