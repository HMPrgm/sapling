<script lang="ts">
    import { onMount } from 'svelte';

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

    let videos: Video[] = $state([]);

    onMount(async () => {
        const response = await fetch('/api/videos');
        if (response.ok) {
            videos = await response.json();
        }
    });

    const formatViews = (views: number) => {
        return new Intl.NumberFormat('nl-NL', { notation: "compact", compactDisplay: "short" }).format(views);
    };

    const formatDate = (dateString: string) => {
        return new Date(dateString).toLocaleDateString('nl-NL', { year: 'numeric', month: 'short', day: 'numeric' });
    };
</script>

{#if videos.length === 0}
    <div class="flex items-center justify-center h-64 text-gray-500 dark:text-gray-400">
        Video's laden...
    </div>
{:else}
    <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-x-4 gap-y-8">
        {#each videos as video}
            <a href={video.url} target="_blank" class="flex flex-col group cursor-pointer w-full">
                <!-- Thumbnail -->
                <div class="relative w-full aspect-video rounded-xl overflow-hidden bg-gray-200 dark:bg-zinc-800">
                    <img 
                        src={video.thumbnail} 
                        alt={video.title} 
                        class="object-cover w-full h-full transition-transform duration-200 group-hover:scale-105" 
                    />
                    <span class="absolute bottom-1.5 right-1.5 bg-black/80 text-white text-xs font-semibold px-1.5 py-0.5 rounded">
                        {video.duration}
                    </span>
                </div>

                <!-- Video Metadata -->
                <div class="flex gap-3 mt-3">
                    <div class="w-9 h-9 rounded-full bg-gray-200 dark:bg-zinc-700 flex-shrink-0 flex items-center justify-center text-gray-600 dark:text-gray-300 font-bold uppercase mt-0.5 text-sm">
                        {video.channel.substring(0, 2)}
                    </div>
                    
                    <div class="flex flex-col overflow-hidden">
                        <h3 class="text-[15px] font-semibold text-gray-900 dark:text-white line-clamp-2 leading-tight group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {video.title}
                        </h3>
                        <p class="text-[13px] text-gray-600 dark:text-gray-400 mt-1 hover:text-gray-900 dark:hover:text-white transition-colors">
                            {video.channel}
                        </p>
                        <div class="text-[13px] text-gray-600 dark:text-gray-400 flex items-center gap-1">
                            <span>{formatViews(video.views)} weergaven</span>
                            <span class="text-[10px] leading-none">•</span>
                            <span>{formatDate(video.date)}</span>
                        </div>
                        <div class="flex flex-wrap gap-1.5 mt-2">
                            <span class="bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 text-[11px] px-2 py-0.5 rounded font-medium">
                                Level: {video.level}
                            </span>
                            {#if video.dialect === 'fl'}
                                <span class="bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 text-[11px] px-2 py-0.5 rounded font-medium">
                                    Flemish
                                </span>
                            {/if}
                        </div>
                    </div>
                </div>
            </a>
        {/each}
    </div>
{/if}