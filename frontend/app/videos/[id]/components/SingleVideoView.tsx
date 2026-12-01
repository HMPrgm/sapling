'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import VideoPlayer, { VideoPlayerHandle } from './VideoPlayer';
import VocabNotesPanel from './VocabNotesPanel';
import VocabReviewModal from './VocabReviewModal';
import VideoBadges from '../../../components/VideoBadges';
import { useAuth } from '../../../components/AuthProvider';
import { Video, formatVideoDate, formatViews } from '../../../lib/videos';
import {
  DEFAULT_USER_SETTINGS,
  fetchUserSettings,
  loadLocalUserSettings,
  subscribeLocalUserSettings,
} from '../../../lib/settings';
import {
  VocabItem,
  addVocabToDeck,
  createVocabNote,
  deleteVocabNote,
  fetchUserVocab,
  loadGuestVocab,
  updateVocabNote,
} from '../../../lib/vocab';

export default function SingleVideoView({ videoId }: { videoId: string }) {
  const { user, isLoading: authLoading } = useAuth();
  const playerControllerRef = useRef<VideoPlayerHandle | null>(null);
  const autoPausedRef = useRef(false);

  const userSettings = useSyncExternalStore(
    subscribeLocalUserSettings,
    loadLocalUserSettings,
    () => DEFAULT_USER_SETTINGS
  );
  const [video, setVideo] = useState<Video | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [pauseOverride, setPauseOverride] = useState<boolean | null>(null);
  const pauseWhileTyping = pauseOverride ?? userSettings.pauseWhileTyping;

  useEffect(() => {
    if (authLoading || !user) return;
    void fetchUserSettings().catch(() => {});
  }, [authLoading, user]);

  const [notes, setNotes] = useState<VocabItem[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(true);
  const [notesError, setNotesError] = useState('');

  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [reviewFromVideoEnd, setReviewFromVideoEnd] = useState(false);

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

  useEffect(() => {
    if (authLoading || !videoId) return;

    let cancelled = false;
    const loadNotes = async () => {
      if (!user) {
        const guestItems = await Promise.resolve(loadGuestVocab(videoId));
        if (!cancelled) {
          setNotes(guestItems);
          setNotesError('');
          setIsLoadingNotes(false);
        }
        return;
      }

      try {
        const items = await fetchUserVocab(videoId);
        if (!cancelled) {
          setNotes(items);
          setNotesError('');
        }
      } catch {
        if (!cancelled) {
          setNotesError('Could not load saved notes for this video.');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingNotes(false);
        }
      }
    };

    void loadNotes();
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, videoId]);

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

  const handleCreateNote = useCallback(
    async (input: {
      term: string;
      translation: string;
      context: string;
      contextTranslation?: string;
      timestampSec: number;
    }) => {
      if (!video) return;
      const created = await createVocabNote({
        isAuthenticated: Boolean(user),
        video,
        ...input,
        currentNotes: notes,
      });
      setNotes((prev) => [created, ...prev]);
    },
    [notes, user, video]
  );

  const handleUpdateNote = useCallback(
    async (
      id: string,
      patch: { term: string; translation: string; context: string; contextTranslation?: string }
    ) => {
      if (!video) return;
      const updated = await updateVocabNote({
        isAuthenticated: Boolean(user),
        videoId: video.id,
        id,
        patch,
        currentNotes: notes,
      });
      setNotes((prev) => prev.map((item) => (item.id === id ? updated : item)));
    },
    [notes, user, video]
  );

  const handleDeleteNote = useCallback(
    async (id: string) => {
      if (!video) return;
      await deleteVocabNote({
        isAuthenticated: Boolean(user),
        videoId: video.id,
        id,
        currentNotes: notes,
      });
      setNotes((prev) => prev.filter((item) => item.id !== id));
    },
    [notes, user, video]
  );

  const handleAddToDeck = useCallback(async (ids: string[]) => {
    const updated = await addVocabToDeck(ids);
    const updatedById = new Map(updated.map((item) => [item.id, item]));
    setNotes((prev) => prev.map((item) => updatedById.get(item.id) ?? item));
    return updated;
  }, []);

  const openReviewModal = useCallback((fromEnd: boolean) => {
    setReviewFromVideoEnd(fromEnd);
    setIsReviewOpen(true);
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
    <>
      <div className="max-w-7xl mx-auto p-4 md:p-6 flex flex-col lg:flex-row gap-6 items-start">
        {/* Main Video & Details Section */}
        <div className="flex-1 w-full min-w-0">
          {/* Player Container */}
          <div className="rounded-xl overflow-hidden bg-black mb-4 shadow-lg border border-gray-200 dark:border-zinc-800">
            <VideoPlayer
              videoUrl={video.url}
              controllerRef={playerControllerRef}
              onTimeChange={setCurrentTime}
              onEnded={() => openReviewModal(true)}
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
          notes={notes}
          isLoadingNotes={isLoadingNotes}
          isAuthenticated={Boolean(user)}
          authLoading={authLoading}
          error={notesError}
          currentTime={currentTime}
          pauseWhileTyping={pauseWhileTyping}
          onTogglePauseWhileTyping={setPauseOverride}
          onSeekTo={handleSeekTo}
          onStartTyping={handleStartTyping}
          onFinishTyping={handleFinishTyping}
          onCreateNote={handleCreateNote}
          onUpdateNote={handleUpdateNote}
          onDeleteNote={handleDeleteNote}
          onOpenReview={() => openReviewModal(false)}
        />
      </div>

      <VocabReviewModal
        isOpen={isReviewOpen}
        triggeredByVideoEnd={reviewFromVideoEnd}
        video={video}
        notes={notes}
        isAuthenticated={Boolean(user)}
        onClose={() => setIsReviewOpen(false)}
        onUpdateNote={handleUpdateNote}
        onAddToDeck={handleAddToDeck}
      />
    </>
  );
}
