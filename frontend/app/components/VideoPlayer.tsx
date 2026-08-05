import ReactPlayer from 'react-player/youtube';

export default function VideoPlayer({ videoUrl }: { videoUrl: string }) {
  return (
    <div style={{ aspectRatio: '16/9', width: '100%' }}>
      <ReactPlayer 
        url={videoUrl}
        width="100%"
        height="100%"
        controls={true}
        onEnded={() => console.log('Video finished playing!')}
      />
    </div>
  );
}