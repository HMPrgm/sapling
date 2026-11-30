import { Suspense } from 'react';
import HomeCatalog from './components/HomeCatalog';

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="dark:bg-zinc-900 p-4 flex items-center justify-center min-h-screen text-gray-500 dark:text-gray-400">
          Loading videos...
        </div>
      }
    >
      <HomeCatalog />
    </Suspense>
  );
}
