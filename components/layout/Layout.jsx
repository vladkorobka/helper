'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Navigation from './Navigation.jsx';
import { TICKETS_SCROLL_KEY } from '../../lib/ticketsView.js';

export default function Layout({ children }) {
  const pathname = usePathname();

  // Pozycja przewijania listy zleceń przeżywa tylko nawigację w obrębie /tickets
  useEffect(() => {
    if (!pathname?.startsWith('/tickets')) {
      sessionStorage.removeItem(TICKETS_SCROLL_KEY);
    }
  }, [pathname]);

  return (
    <div className="flex flex-col min-h-screen relative">
      <div className="bg-blob bg-blob-1" />
      <div className="bg-blob bg-blob-2" />
      <div className="bg-blob bg-blob-3" />
      <Navigation />
      <main className="relative z-10 flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full">
        {children}
      </main>
    </div>
  );
}
