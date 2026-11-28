import { Suspense } from 'react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import AuthForm from '../components/AuthForm';

export default function RegisterPage() {
  return (
    <div className="bg-white dark:bg-zinc-900 text-gray-900 dark:text-white p-4 flex flex-col min-h-screen">
      <Header />
      <main className="flex-1 flex items-center justify-center py-10 px-4">
        <Suspense fallback={<div className="text-gray-500 dark:text-gray-400">Loading...</div>}>
          <AuthForm mode="register" />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
