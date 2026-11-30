import Header from '../components/Header';
import Footer from '../components/Footer';
import VocabDeckView from './components/VocabDeckView';

export default function VocabPage() {
  return (
    <div className="bg-white dark:bg-zinc-900 text-gray-900 dark:text-white p-4 flex flex-col min-h-screen">
      <Header />
      <main className="flex-1">
        <VocabDeckView />
      </main>
      <Footer />
    </div>
  );
}
