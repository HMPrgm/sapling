import Link from 'next/link';

export default function Footer() {
    return (
        <footer className="bg-white dark:bg-zinc-900 border-t border-gray-200 dark:border-zinc-800 p-6 text-center text-sm text-gray-500 dark:text-gray-400 mt-auto">
            <div className="flex flex-col items-center gap-2">
                <p>&copy; {new Date().getFullYear()} Sapling.</p>
                <div className="flex gap-4 text-xs">
                    <Link href="/privacy" className="hover:underline">
                        Privacy
                    </Link>
                    <Link href="/terms" className="hover:underline">
                        Terms
                    </Link>
                    <Link href="/about" className="hover:underline">
                        About us
                    </Link>
                </div>
            </div>
        </footer>
    );
}