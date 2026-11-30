'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import VideoPlayer, { VideoPlayerHandle } from './VideoPlayer';
import VocabNotesPanel from './VocabNotesPanel';
import VideoBadges from '../../../components/VideoBadges';
import { Video, formatVideoDate, formatViews } from '../../../lib/videos';

export default function SingleVideoView({ videoId }: { videoId: string }) {
  const playerControllerRef = useRef<VideoPlayerHandle | null>(null);
  const autoPausedRef = useRef(false);

  const [video, setVideo] = useState<Video | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [pauseWhileTyping, setPauseWhileTyping] = useState(true);

  useEffect(() => {
    const fetchVideo = async () => {
      try {
        const response = await fetch(`/api/videos/${videoId}`);
        if (response.ok) {
          const data = await response.json();
          setVideo(data);
        }
      } catch (error) {
        console.error('Failed to fetch video:', error);
      } finally {
        setIsLoading(false);
      }
    };

    if (videoId) {
      void fetchVideo();
    }
  }, [videoId]);

  const handleSeekTo = useCallback((seconds: number) => {
    autoPausedRef.current = false;
    playerControllerRef.current?.seekTo(seconds, true);
  }, []);

  const handleStartTyping = useCallback(() => {
    if (!pauseWhileTyping) return;
    const player = playerControllerRef.current;
    if (player && player.isPlaying()) {
      autoPausedRef.current = true;
      player.pause();
    }
  }, [pauseWhileTyping]);

  const handleFinishTyping = useCallback(() => {
    if (autoPausedRef.current) {
      autoPausedRef.current = false;
      playerControllerRef.current?.play();
    }
  }, []);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-gray-500 dark:text-gray-400">
        Video loading...
      </div>
    );
  }

  if (!video) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-red-500 dark:text-red-400">
        Video not found.
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-6 flex flex-col lg:flex-row gap-6 items-start">
      {/* Main Video & Details Section */}
      <div className="flex-1 w-full min-w-0">
        {/* Player Container */}
        <div className="rounded-xl overflow-hidden bg-black mb-4 shadow-lg border border-gray-200 dark:border-zinc-800">
          <VideoPlayer
            videoUrl={video.url}
            controllerRef={playerControllerRef}
            onTimeChange={setCurrentTime}
          />
        </div>

        {/* Title */}
        <h1 className="text-xl md:text-2xl font-bold text-gray-900 dark:text-white mb-3">
          {video.title}
        </h1>

        {/* Channel & Video Metadata Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gray-200 dark:bg-zinc-700 flex-shrink-0 flex items-center justify-center text-gray-600 dark:text-gray-200 font-bold uppercase text-lg">
              {video.channel.substring(0, 2)}
            </div>
            <div>
              <h3 className="font-semibold text-gray-900 dark:text-white text-[15px]">
                {video.channel}
              </h3>
              <div className="text-xs text-gray-600 dark:text-gray-400 flex items-center gap-1.5 mt-0.5">
                <span>{formatViews(video.views)} weergaven</span>
                <span aria-hidden="true">•</span>
                <span>{formatVideoDate(video.date, 'long')}</span>
              </div>
            </div>
          </div>

          <VideoBadges
            level={video.level}
            dialect={video.dialect}
            tags={video.tags}
            size="md"
          />
        </div>
      </div>

      {/* Vocab Note-Taking Panel */}
      <VocabNotesPanel
        video={video}
        currentTime={currentTime}
        pauseWhileTyping={pauseWhileTyping}
        onTogglePauseWhileTyping={setPauseWhileTyping}
        onSeekTo={handleSeekTo}
        onStartTyping={handleStartTyping}
        onFinishTyping={handleFinishTyping}
      />
    </div>
  );
}
