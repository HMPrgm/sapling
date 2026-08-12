'use client';

import { useState, useEffect } from 'react';
import VideoPlayer from './VideoPlayer'; // Adjust the import path as needed

interface Video {
    id: string;
    title: string;
    description: string;
    thumbnail: string;
    channel: string;
    duration: string;
    views: number;
    likes: number;
    dislikes: number;
    comments: string[];
    date: string;
    url: string;
    level: string;
    tags: string[];
    dialect: string;
}

export default function SingleVideoView({ videoId }: { videoId: string }) {
    const [video, setVideo] = useState<Video | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const fetchVideo = async () => {
            try {
                // Fetching the specific video by ID
                const response = await fetch(`/api/videos/${videoId}`);
                if (response.ok) {
                    const data = await response.json();
                    setVideo(data);
                }
            } catch (error) {
                console.error("Failed to fetch video:", error);
            } finally {
                setIsLoading(false);
            }
        };

        if (videoId) {
            fetchVideo();
        }
    }, [videoId]);

    const formatViews = (views: number) => {
        return new Intl.NumberFormat('nl-NL', { notation: "compact", compactDisplay: "short" }).format(views);
    };

    const formatDate = (dateString: string) => {
        return new Date(dateString).toLocaleDateString('nl-NL', { year: 'numeric', month: 'long', day: 'numeric' });
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-[50vh] text-gray-500 dark:text-gray-400">
                Video loading...
            </div>
        );
    }

    if (!video) {
        return (
            <div className="flex items-center justify-center min-h-[50vh] text-red-500">
                Video not found.
            </div>
        );
    }

    return (
        <div className="max-w-6xl mx-auto p-4 md:p-6 flex flex-col lg:flex-row gap-6">
            {/* Main Video & Details Section */}
            <div className="flex-1 w-full">
                {/* Player Container */}
                <div className="rounded-xl overflow-hidden bg-black mb-4 shadow-lg border border-gray-200 dark:border-zinc-800">
                    <VideoPlayer videoUrl={video.url} />
                </div>

                {/* Title */}
                <h1 className="text-xl md:text-2xl font-bold text-gray-900 dark:text-white mb-3">
                    {video.title}
                </h1>

                {/* Channel & Action Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-gray-200 dark:bg-zinc-700 flex-shrink-0 flex items-center justify-center text-gray-600 dark:text-gray-300 font-bold uppercase text-lg">
                            {video.channel.substring(0, 2)}
                        </div>
                        <div>
                            <h3 className="font-semibold text-gray-900 dark:text-white text-[15px]">
                                {video.channel}
                            </h3>
                        </div>
                    </div>

                    {/* Likes/Dislikes */}
                    <div className="flex items-center gap-4 text-sm font-medium text-gray-700 dark:text-gray-300">
                        <div className="flex items-center bg-gray-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                            <button className="flex items-center gap-2 px-4 py-2 hover:bg-gray-200 dark:hover:bg-zinc-700 transition-colors">
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 10h4.764a2 2 0 011.789 2.894l-3.5 7A2 2 0 0115.263 21h-4.017c-.163 0-.326-.02-.485-.06L7 20m7-10V5a2 2 0 00-2-2h-.095c-.5 0-.905.405-.905.905 0 .714-.211 1.412-.608 2.006L7 11v9m7-10h-2M7 20H5a2 2 0 01-2-2v-6a2 2 0 012-2h2.5"></path></svg>
                                {video.likes}
                            </button>
                            <div className="w-[1px] h-6 bg-gray-300 dark:bg-zinc-600"></div>
                            <button className="flex items-center gap-2 px-4 py-2 hover:bg-gray-200 dark:hover:bg-zinc-700 transition-colors">
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 14H5.236a2 2 0 01-1.789-2.894l3.5-7A2 2 0 018.736 3h4.018a2 2 0 01.485.06l3.76.94m-7 10v5a2 2 0 002 2h.096c.5 0 .905-.405.905-.904 0-.715.211-1.413.608-2.008L17 13V4m-7 10h2m5-10h2a2 2 0 012 2v6a2 2 0 01-2 2h-2.5"></path></svg>
                            </button>
                        </div>
                    </div>
                </div>

                {/* Description & Metadata Box */}
                <div className="bg-gray-100 dark:bg-zinc-800/80 rounded-xl p-4 mb-6 transition-colors">
                    <div className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white mb-3">
                        <span>{formatViews(video.views)} weergaven</span>
                        <span>•</span>
                        <span>{formatDate(video.date)}</span>
                    </div>
                    
                    {/* Learning Badges */}
                    <div className="flex flex-wrap gap-2 mb-4">
                        <span className="bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 text-xs px-2.5 py-1 rounded-md font-medium">
                            Level: {video.level}
                        </span>
                        {video.dialect === 'fl' && (
                            <span className="bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 text-xs px-2.5 py-1 rounded-md font-medium">
                                Flemish
                            </span>
                        )}
                        {video.tags.map(tag => (
                            <span key={tag} className="bg-gray-200 dark:bg-zinc-700 text-gray-700 dark:text-gray-300 text-xs px-2.5 py-1 rounded-md font-medium">
                                #{tag}
                            </span>
                        ))}
                    </div>

                    <p className="text-[15px] text-gray-800 dark:text-gray-200 whitespace-pre-wrap leading-relaxed">
                        {video.description}
                    </p>
                </div>

                {/* Comments Section */}
                <div className="mt-8">
                    <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-6">
                        {video.comments.length} Reacties
                    </h3>
                    <div className="space-y-6">
                        {video.comments.map((comment, index) => (
                            <div key={index} className="flex gap-4">
                                <div className="w-10 h-10 rounded-full bg-gray-200 dark:bg-zinc-700 flex-shrink-0 flex items-center justify-center text-gray-500 dark:text-gray-400">
                                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd"></path></svg>
                                </div>
                                <div className="flex flex-col">
                                    <span className="text-sm font-semibold text-gray-900 dark:text-white mb-1">
                                        Gebruiker {index + 1}
                                    </span>
                                    <p className="text-[15px] text-gray-800 dark:text-gray-200">
                                        {comment}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}