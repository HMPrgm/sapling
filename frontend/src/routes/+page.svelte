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
        const response = await fetch('/api/videos');
        videos = await response.json();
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