'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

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

export default function VideoGrid() {
    const [videos, setVideos] = useState<Video[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const fetchVideos = async () => {
            try {
                const response = await fetch('/api/videos');
                if (response.ok) {
                    const data = await response.json();
                    setVideos(data);
                }
            } catch (error) {
                console.error("Failed to fetch videos:", error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchVideos();
    }, []);

    const formatViews = (views: number) => {
        return new Intl.NumberFormat('nl-NL', { notation: "compact", compactDisplay: "short" }).format(views);
    };

    const formatDate = (dateString: string) => {
        return new Date(dateString).toLocaleDateString('nl-NL', { year: 'numeric', month: 'short', day: 'numeric' });
    };

    if (isLoading || videos.length === 0) {
        return (
            <div className="flex items-center justify-center h-64 text-gray-500 dark:text-gray-400">
                Videos loading...
            </div>
        );
    }

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-x-4 gap-y-8">
            {videos.map((video) => (
                <Link 
                    key={video.id} 
                    href={video.url} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="flex flex-col group cursor-pointer w-full"
                >
                    {/* Thumbnail */}
                    <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-gray-200 dark:bg-zinc-800">
                        <img 
                            src={video.thumbnail} 
                            alt={video.title} 
                            className="object-cover w-full h-full transition-transform duration-200 group-hover:scale-105" 
                        />
                        <span className="absolute bottom-1.5 right-1.5 bg-black/80 text-white text-xs font-semibold px-1.5 py-0.5 rounded">
                            {video.duration}
                        </span>
                    </div>

                    {/* Video Metadata */}
                    <div className="flex gap-3 mt-3">
                        <div className="w-9 h-9 rounded-full bg-gray-200 dark:bg-zinc-700 flex-shrink-0 flex items-center justify-center text-gray-600 dark:text-gray-300 font-bold uppercase mt-0.5 text-sm">
                            {video.channel.substring(0, 2)}
                        </div>
                        
                        <div className="flex flex-col overflow-hidden">
                            <h3 className="text-[15px] font-semibold text-gray-900 dark:text-white line-clamp-2 leading-tight group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                {video.title}
                            </h3>
                            <p className="text-[13px] text-gray-600 dark:text-gray-400 mt-1 hover:text-gray-900 dark:hover:text-white transition-colors">
                                {video.channel}
                            </p>
                            <div className="text-[13px] text-gray-600 dark:text-gray-400 flex items-center gap-1">
                                <span>{formatViews(video.views)} weergaven</span>
                                <span className="text-[10px] leading-none">•</span>
                                <span>{formatDate(video.date)}</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5 mt-2">
                                <span className="bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 text-[11px] px-2 py-0.5 rounded font-medium">
                                    Level: {video.level}
                                </span>
                                {video.dialect === 'fl' && (
                                    <span className="bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 text-[11px] px-2 py-0.5 rounded font-medium">
                                        Flemish
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                </Link>
            ))}
        </div>
    );
}