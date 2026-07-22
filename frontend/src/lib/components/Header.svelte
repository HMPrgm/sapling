<script lang="ts">
    let searchQuery = $state('');
</script>

<header class="sticky top-0 z-50 flex items-center justify-between px-6 py-3 bg-white dark:bg-zinc-900 shadow-sm h-16">
    <div class="flex items-center gap-4">
        <!-- Hamburger Menu Icon -->
        <button
            class="p-2 hover:bg-gray-100 dark:hover:bg-zinc-800 rounded-full"
            aria-label="Open menu"
            type="button"
        >
            <svg class="w-6 h-6 text-gray-700 dark:text-gray-200" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path></svg>
        </button>
        <!-- Logo -->
        <a href="/" class="text-xl font-bold tracking-tight text-green-600 dark:text-green-400 flex items-center gap-1">
            Sapling
        </a>
    </div>

    <!-- Search Bar -->
    <div class="hidden sm:flex flex-1 max-w-2xl px-6">
        <div class="flex w-full border border-gray-300 dark:border-zinc-700 rounded-full overflow-hidden bg-gray-50 dark:bg-zinc-950 focus-within:border-blue-500">
            <input 
                type="text" 
                bind:value={searchQuery}
                placeholder="Zoeken naar video's..." 
                class="w-full px-4 py-2 bg-transparent outline-none dark:text-white"
            />
            <button
                type="button"
                aria-label="Search videos"
                title="Search videos"
                class="px-5 bg-gray-100 dark:bg-zinc-800 border-l border-gray-300 dark:border-zinc-700 hover:bg-gray-200 dark:hover:bg-zinc-700"
            >
                <svg class="w-5 h-5 text-gray-600 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path></svg>
            </button>
        </div>
    </div>

    <!-- Right Actions -->
    <div class="flex items-center gap-2">
        <div class="w-9 h-9 rounded-full bg-green-600 text-white flex items-center justify-center font-bold text-sm cursor-pointer">
            MS
        </div>
    </div>
</header>