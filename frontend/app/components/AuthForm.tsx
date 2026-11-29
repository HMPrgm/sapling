'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    'Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable Google authentication.',
  google_cancelled: 'Google sign-in was cancelled.',
  invalid_oauth_state: 'Security check failed during Google sign-in. Please try again.',
  google_unverified_email: 'Your Google account email must be verified before signing in.',
  google_oauth_failed: 'Could not complete Google sign-in. Please try again.',
};

interface AuthFormProps {
  mode: 'login' | 'register';
}

export default function AuthForm({ mode }: AuthFormProps) {
  const searchParams = useSearchParams();

  const oauthErrorKey = searchParams.get('error') || '';
  const displayError = OAUTH_ERROR_MESSAGES[oauthErrorKey] || '';
  const nextPath = searchParams.get('next') || '/';

  const isRegister = mode === 'register';
  const googleHref = `/api/auth/google/login?intent=${mode}&next=${encodeURIComponent(nextPath)}`;

  return (
    <div className="w-full max-w-md mx-auto bg-white dark:bg-zinc-800/80 border border-gray-200 dark:border-zinc-700 rounded-2xl shadow-lg p-6 sm:p-8">
      <div className="text-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          {isRegister ? 'Create your Sapling account' : 'Welcome back to Sapling'}
        </h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
          {isRegister
            ? 'Register with Google to track Dutch & Flemish videos and save vocabulary.'
            : 'Sign in with Google to continue your Dutch & Flemish practice.'}
        </p>
      </div>

      {displayError && (
        <div
          role="alert"
          className="mb-5 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {displayError}
        </div>
      )}

      <a
        href={googleHref}
        className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-gray-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 hover:bg-gray-50 dark:hover:bg-zinc-700/60 text-sm font-semibold text-gray-800 dark:text-gray-100 transition-colors shadow-sm"
      >
        <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        {isRegister ? 'Register with Google' : 'Sign in with Google'}
      </a>

      <p className="mt-6 text-center text-sm text-gray-600 dark:text-gray-400">
        {isRegister ? (
          <>
            Already have an account?{' '}
            <Link href="/login" className="text-green-600 dark:text-green-400 font-medium hover:underline">
              Log in
            </Link>
          </>
        ) : (
          <>
            New to Sapling?{' '}
            <Link href="/register" className="text-green-600 dark:text-green-400 font-medium hover:underline">
              Register
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
