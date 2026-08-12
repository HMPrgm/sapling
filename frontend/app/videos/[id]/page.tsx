import { Suspense } from 'react';
import SingleVideoView from './components/SingleVideoView';

// 1. Create an async helper component to unwrap the params
async function VideoLoader({ params }: { params: Promise<{ id: string }> }) {
  const unwrappedParams = await params;
  
  return <SingleVideoView videoId={unwrappedParams.id} />;
}

// 2. Render the helper inside a Suspense boundary
export default function VideoRoute({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main>
      {/* The fallback UI will display until the params promise resolves */}
      <Suspense fallback={<div>Loading video...</div>}>
        <VideoLoader params={params} />
      </Suspense>
    </main>
  );
}