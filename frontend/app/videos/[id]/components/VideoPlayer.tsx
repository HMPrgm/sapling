"use client";

import dynamic from 'next/dynamic';

// Next.js handles the import entirely on the client, avoiding the ESM errors
const ReactPlayer = dynamic(() => import('react-player'), { ssr: false });

export default function VideoPlayer({ videoUrl }: { videoUrl: string }) {
  return (
    <div style={{ aspectRatio: '16/9', width: '100%' }}>
      <ReactPlayer 
        src={videoUrl}
        width="100%"
        height="100%"
        controls={true}
        onEnded={() => console.log('Video finished playing!')}
      />
    </div>
  );
}