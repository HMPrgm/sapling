'use client';

function getInitials(name: string, email: string): string {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

interface UserAvatarProps {
  name: string;
  email: string;
  avatarUrl?: string;
  sizeClassName?: string;
  textClassName?: string;
}

/** Displays the user's profile image or falls back to initials. */
export default function UserAvatar({
  name,
  email,
  avatarUrl,
  sizeClassName = 'w-8 h-8',
  textClassName = 'text-xs',
}: UserAvatarProps) {
  if (avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizeClassName} rounded-full object-cover border border-gray-200 dark:border-zinc-700 flex-shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClassName} ${textClassName} rounded-full bg-green-600 text-white flex items-center justify-center font-bold flex-shrink-0`}
    >
      {getInitials(name, email)}
    </div>
  );
}
