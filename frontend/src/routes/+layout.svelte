<script lang="ts">
	import Header from '$lib/components/Header.svelte';
    import Footer from '$lib/components/Footer.svelte';
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';

	let { children } = $props();
</script>

<div class="min-h-screen bg-gray-50 dark:bg-zinc-950 font-sans flex flex-col">
    <Header />
    
    <!-- main takes up remaining space and flex-1 pushes footer to the bottom -->
    <main class="flex-1 w-full max-w-screen-2xl mx-auto p-6">
        {@render children()}
    </main>

    <Footer />
</div>
