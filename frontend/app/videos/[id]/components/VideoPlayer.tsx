"use client";

import { lazy, Suspense, useCallback, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react';
import type { Ref } from 'react';
import type { Config } from 'react-player/types';
import { formatTimestamp } from '../../../lib/vocab';

const ReactPlayer = lazy(() => import('react-player'));

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5];
const HIDE_CONTROLS_DELAY_MS = 3000;

const emptySubscribe = () => () => {};

export interface VideoPlayerHandle {
  getCurrentTime: () => number;
  seekTo: (seconds: number, autoPlay?: boolean) => void;
  pause: () => void;
  play: () => void;
  isPlaying: () => boolean;
}

interface VideoPlayerProps {
  videoUrl: string;
  controllerRef?: Ref<VideoPlayerHandle>;
  onTimeChange?: (seconds: number) => void;
  onEnded?: () => void;
}

export default function VideoPlayer({
  videoUrl,
  controllerRef,
  onTimeChange,
  onEnded,
}: VideoPlayerProps) {
  return (
    <VideoPlayerContent
      key={videoUrl}
      videoUrl={videoUrl}
      controllerRef={controllerRef}
      onTimeChange={onTimeChange}
      onEnded={onEnded}
    />
  );
}

function VideoPlayerContent({
  videoUrl,
  controllerRef,
  onTimeChange,
  onEnded,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<HTMLVideoElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentTimeRef = useRef(0);

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [hasStarted, setHasStarted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // YouTube-like visibility state
  const [isActivityVisible, setIsActivityVisible] = useState(true);
  const [isControlsHovered, setIsControlsHovered] = useState(false);
  const [isControlsFocused, setIsControlsFocused] = useState(false);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const showControlsTemporarily = useCallback(() => {
    setIsActivityVisible(true);
    clearHideTimer();
    hideTimerRef.current = setTimeout(() => {
      setIsActivityVisible(false);
    }, HIDE_CONTROLS_DELAY_MS);
  }, [clearHideTimer]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => clearHideTimer();
  }, [clearHideTimer]);

  // Keep fullscreen icon synced if user exits via Esc
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  // Poll playback progress while playing so the timeline stays smooth across YouTube embeds
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      const player = playerRef.current;
      if (!player || isSeeking) return;
      if (Number.isFinite(player.currentTime)) {
        currentTimeRef.current = player.currentTime;
        setCurrentTime(player.currentTime);
        onTimeChange?.(player.currentTime);
      }
      if (Number.isFinite(player.duration) && player.duration > 0) {
        setDuration(player.duration);
      }
    }, 250);
    return () => clearInterval(timer);
  }, [isPlaying, isSeeking, onTimeChange]);

  const syncTimeAndDuration = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (!isSeeking && Number.isFinite(player.currentTime)) {
      currentTimeRef.current = player.currentTime;
      setCurrentTime(player.currentTime);
      onTimeChange?.(player.currentTime);
    }
    if (Number.isFinite(player.duration) && player.duration > 0) {
      setDuration(player.duration);
    }
  }, [isSeeking, onTimeChange]);

  const togglePlay = () => {
    const player = playerRef.current;
    if (!player) return;
    showControlsTemporarily();
    if (player.paused) {
      void player.play();
    } else {
      player.pause();
    }
  };

  const seekTo = useCallback((nextTime: number, autoPlay = false) => {
    const player = playerRef.current;
    const clamped = Math.max(0, duration > 0 ? Math.min(nextTime, duration) : nextTime);
    currentTimeRef.current = clamped;
    setCurrentTime(clamped);
    onTimeChange?.(clamped);
    if (player) {
      player.currentTime = clamped;
      if (autoPlay && player.paused) {
        void player.play();
      }
    }
    showControlsTemporarily();
  }, [duration, onTimeChange, showControlsTemporarily]);

  useImperativeHandle(controllerRef, () => ({
    getCurrentTime: () => {
      const player = playerRef.current;
      if (player && Number.isFinite(player.currentTime)) {
        return player.currentTime;
      }
      return currentTimeRef.current;
    },
    seekTo: (seconds: number, autoPlay = false) => seekTo(seconds, autoPlay),
    pause: () => {
      const player = playerRef.current;
      if (player && !player.paused) {
        player.pause();
      }
    },
    play: () => {
      const player = playerRef.current;
      if (player && player.paused) {
        void player.play();
      }
    },
    isPlaying: () => Boolean(playerRef.current && !playerRef.current.paused),
  }), [seekTo]);

  const handleSeekInput = (value: number) => {
    setIsSeeking(true);
    setCurrentTime(value);
    showControlsTemporarily();
  };

  const handleSeekCommit = (value: number) => {
    seekTo(value);
    setIsSeeking(false);
  };

  const toggleMute = () => {
    setIsMuted((prev) => !prev);
    showControlsTemporarily();
  };

  const handleVolumeChange = (nextVolume: number) => {
    setVolume(nextVolume);
    if (nextVolume > 0 && isMuted) {
      setIsMuted(false);
    } else if (nextVolume === 0 && !isMuted) {
      setIsMuted(true);
    }
    showControlsTemporarily();
  };

  const cyclePlaybackRate = () => {
    const currentIndex = PLAYBACK_RATES.indexOf(playbackRate);
    const nextRate = PLAYBACK_RATES[(currentIndex + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(nextRate);
    showControlsTemporarily();
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    showControlsTemporarily();
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void containerRef.current.requestFullscreen();
    }
  };

  const handleContainerMouseMove = () => {
    if (isPlaying) {
      showControlsTemporarily();
    }
  };

  const handleContainerMouseLeave = () => {
    clearHideTimer();
    if (isPlaying && !isSeeking) {
      setIsActivityVisible(false);
    }
  };

  // Match YouTube behavior: stay visible when paused/seeking/interacting, auto-hide during idle playback
  const areControlsVisible =
    !isPlaying || isSeeking || isControlsHovered || isControlsFocused || isActivityVisible;

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  // Hide YouTube's built-in bottom bar so our overlay controls don't collide with it
  const playerConfig: Config = {
    youtube: {
      fs: 0,
      rel: 0,
      disablekb: 0,
      controls: 0,
    } as Config['youtube'],
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handleContainerMouseMove}
      onMouseLeave={handleContainerMouseLeave}
      onTouchStart={showControlsTemporarily}
      className="relative aspect-video w-full bg-black select-none overflow-hidden"
    >
      {isClient && (
        <Suspense fallback={<div className="w-full h-full bg-black" />}>
          <ReactPlayer
            ref={playerRef}
            src={videoUrl}
            width="100%"
            height="100%"
            controls={false}
            volume={volume}
            muted={isMuted}
            playbackRate={playbackRate}
            config={playerConfig}
            onReady={syncTimeAndDuration}
            onLoadedMetadata={syncTimeAndDuration}
            onDurationChange={syncTimeAndDuration}
            onTimeUpdate={syncTimeAndDuration}
            onPlay={() => {
              setHasStarted(true);
              setIsPlaying(true);
              showControlsTemporarily();
            }}
            onPause={() => {
              setIsPlaying(false);
              clearHideTimer();
              setIsActivityVisible(true);
            }}
            onEnded={() => {
              setIsPlaying(false);
              clearHideTimer();
              setIsActivityVisible(true);
              onEnded?.();
            }}
            onVolumeChange={() => {
              const player = playerRef.current;
              if (!player) return;
              if (typeof player.muted === 'boolean') {
                setIsMuted(player.muted);
              }
              if (Number.isFinite(player.volume)) {
                setVolume(player.volume);
              }
            }}
            onRateChange={() => {
              const player = playerRef.current;
              if (player && Number.isFinite(player.playbackRate)) {
                setPlaybackRate(player.playbackRate);
              }
            }}
          />
        </Suspense>
      )}

      {/* Captures mouse movement and click-to-play/pause over the cross-origin YouTube iframe once started */}
      {hasStarted && (
        <div
          onClick={togglePlay}
          onDoubleClick={toggleFullscreen}
          onMouseMove={handleContainerMouseMove}
          className="absolute inset-0 z-10 cursor-pointer"
        />
      )}

      {/* YouTube-style bottom overlay control bar */}
      <div
        onMouseEnter={() => setIsControlsHovered(true)}
        onMouseLeave={() => setIsControlsHovered(false)}
        onFocus={() => setIsControlsFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsControlsFocused(false);
          }
        }}
        className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/60 to-transparent text-white px-4 pt-10 pb-3 flex flex-col gap-2 transition-opacity duration-200 ${
          areControlsVisible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Timeline scrubber */}
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-zinc-200 tabular-nums min-w-[40px]">
            {formatTimestamp(currentTime)}
          </span>
          <input
            type="range"
            aria-label="Video timeline"
            min={0}
            max={duration > 0 ? duration : 100}
            step={0.1}
            value={duration > 0 ? Math.min(currentTime, duration) : 0}
            disabled={duration <= 0}
            onChange={(e) => handleSeekInput(parseFloat(e.target.value))}
            onMouseUp={(e) => handleSeekCommit(parseFloat((e.target as HTMLInputElement).value))}
            onTouchEnd={(e) => handleSeekCommit(parseFloat((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => handleSeekCommit(parseFloat((e.target as HTMLInputElement).value))}
            style={{
              background: `linear-gradient(to right, #22c55e ${progressPercent}%, rgba(255,255,255,0.28) ${progressPercent}%)`,
            }}
            className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-green-500 disabled:opacity-50 disabled:cursor-not-allowed"
          />
          <span className="text-xs font-mono text-zinc-300 tabular-nums min-w-[40px] text-right">
            {formatTimestamp(duration)}
          </span>
        </div>

        {/* Transport, volume, speed, fullscreen */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              title={isPlaying ? 'Pause' : 'Play'}
              className="p-1.5 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>

            <button
              type="button"
              onClick={() => seekTo(currentTime - 5)}
              aria-label="Rewind 5 seconds"
              title="Rewind 5 seconds"
              className="px-2 py-1 text-xs font-medium rounded-md hover:bg-white/15 text-zinc-100 transition-colors cursor-pointer"
            >
              -5s
            </button>
            <button
              type="button"
              onClick={() => seekTo(currentTime + 5)}
              aria-label="Forward 5 seconds"
              title="Forward 5 seconds"
              className="px-2 py-1 text-xs font-medium rounded-md hover:bg-white/15 text-zinc-100 transition-colors cursor-pointer"
            >
              +5s
            </button>

            <div className="flex items-center gap-1.5 ml-2">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
                title={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
                className="p-1.5 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                  </svg>
                )}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                className="w-20 h-1 rounded-lg appearance-none bg-white/30 cursor-pointer accent-green-500 hidden sm:block"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={cyclePlaybackRate}
              aria-label="Playback speed"
              title="Change playback speed"
              className="px-2 py-1 text-xs font-medium rounded-md bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
            >
              {playbackRate}x
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="p-1.5 rounded-md hover:bg-white/15 transition-colors cursor-pointer"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
