'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Header from './Header';
import Footer from './Footer';
import VideoGrid from './VideoGrid';

export default function HomeCatalog() {
  const searchParams = useSearchParams();
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') || '');

  return (
    <div className="dark:bg-zinc-900 p-4 flex flex-col min-h-screen">
      <Header searchQuery={searchQuery} onSearchChange={setSearchQuery} />
      <main className="flex-1">
        <VideoGrid searchQuery={searchQuery} onSearchChange={setSearchQuery} />
      </main>
      <Footer />
    </div>
  );
}
