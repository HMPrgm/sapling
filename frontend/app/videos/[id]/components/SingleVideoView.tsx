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
            <div className="flex items-center justify-center min-h-[50vh] text-gray-500">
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
                <div className="rounded-xl overflow-hidden bg-black mb-4 shadow-lg border border-gray-200">
                    <VideoPlayer videoUrl={video.url} />
                </div>

                {/* Title */}
                <h1 className="text-xl md:text-2xl font-bold text-gray-900 mb-3">
                    {video.title}
                </h1>

                {/* Channel & Action Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-gray-200 flex-shrink-0 flex items-center justify-center text-gray-600 font-bold uppercase text-lg">
                            {video.channel.substring(0, 2)}
                        </div>
                        <div>
                            <h3 className="font-semibold text-gray-900 text-[15px]">
                                {video.channel}
                            </h3>
                        </div>
                    </div>
                </div>

                
            </div>
            {/* Transcript Section */}
            <div className="w-full lg:w-1/3 bg-gray-50 p-4 rounded-xl shadow-lg border border-gray-200">
                <h2 className="text-lg font-semibold text-gray-900 mb-3">Transcript</h2>
                <div className="text-gray-700 text-sm leading-relaxed">
                    {video.description}
                </div>
            </div>
        </div>
    );
}