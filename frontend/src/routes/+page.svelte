<script lang="ts">
    import { onMount } from 'svelte';

    interface Video {
        id: number;
        title: string;
        description: string;
        url: string;
        level: string;
    }

    let videos: Video[] = $state([]);

    onMount(async () => {
        // const response = await fetch('/api/videos');
        // videos = await response.json();

        videos = [
            { id: 1, title: 'Video 1', description: 'Description 1', url: 'http://example.com', level: 'A1' },
            { id: 2, title: 'Video 2', description: 'Description 2', url: 'http://example.com', level: 'A2' },
            { id: 3, title: 'Video 3', description: 'Description 3', url: 'http://example.com', level: 'B1' },
        ];
    });
</script>

<h1>Welcome to SvelteKit</h1>
Video List:
<ul>    
    {#each videos as video}
        <li>
            <h2>{video.title}</h2>
            <p>{video.description}</p>
            <a href={video.url} target="_blank">Watch Video</a>
        </li>
    {/each}
</ul>