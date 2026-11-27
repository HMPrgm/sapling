import { Suspense } from 'react';
import Header from '../../components/Header';
import Footer from '../../components/Footer';
import SingleVideoView from './components/SingleVideoView';

// 1. Create an async helper component to unwrap the params
async function VideoLoader({ params }: { params: Promise<{ id: string }> }) {
  const unwrappedParams = await params;
  
  return <SingleVideoView videoId={unwrappedParams.id} />;
}

// 2. Render the helper inside a Suspense boundary
export default function VideoRoute({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="bg-white dark:bg-zinc-900 text-gray-900 dark:text-white p-4 flex flex-col min-h-screen">
      <Header />
      <main className="flex-1">
        {/* The fallback UI will display until the params promise resolves */}
        <Suspense
          fallback={
            <div className="flex items-center justify-center min-h-[50vh] text-gray-500 dark:text-gray-400">
              Loading video...
            </div>
          }
        >
          <VideoLoader params={params} />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}