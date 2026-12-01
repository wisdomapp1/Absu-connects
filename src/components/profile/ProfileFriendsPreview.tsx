import React from 'react';
import { ChevronRight, Lock, Users } from 'lucide-react';
import type { User } from '../../types/index.ts';
import { Avatar } from '../common/Avatar.tsx';
import { isPlaceholderDepartment } from '../../lib/profileCompletion.ts';

interface ProfileFriendsPreviewProps {
  friends: User[];
  mutualFriendIds: Set<string>;
  mutualCount: number;
  loading: boolean;
  privacyBlocked: boolean;
  privacyReason?: string | null;
  isMe: boolean;
  isOnline: (userId: string) => boolean;
  onSelectFriend: (userId: string) => void;
  onSeeAll: () => void;
  onFindFriends: () => void;
}

export const ProfileFriendsPreview: React.FC<ProfileFriendsPreviewProps> = ({
  friends,
  mutualFriendIds,
  mutualCount,
  loading,
  privacyBlocked,
  privacyReason,
  isMe,
  isOnline,
  onSelectFriend,
  onSeeAll,
  onFindFriends,
}) => {
  const previewFriends = friends.slice(0, 6);

  return (
    <section className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5 shadow-sm transition-colors">
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <div className="min-w-0">
          <h2 className="text-sm font-extrabold text-[var(--color-text-primary)] tracking-tight">
            Friends
          </h2>
          {!loading && !privacyBlocked && (
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5 tabular-nums">
              {friends.length} {friends.length === 1 ? 'connection' : 'connections'}
              {!isMe && mutualCount > 0 ? ` · ${mutualCount} mutual` : ''}
            </p>
          )}
        </div>

        {(friends.length > 0 || isMe) && !privacyBlocked && (
          <button
            type="button"
            onClick={friends.length > 0 ? onSeeAll : onFindFriends}
            className="min-h-[38px] px-2.5 -mr-1.5 rounded-xl text-xs font-bold text-[var(--color-primary)] hover:bg-[var(--color-primary-subtle)] flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
          >
            <span>{friends.length > 0 ? 'See All' : 'Find Friends'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-3 gap-2.5">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-xl p-2.5 bg-[var(--color-bg-main)] animate-pulse flex flex-col items-center gap-2"
            >
              <div className="w-12 h-12 rounded-full bg-[var(--color-border)]" />
              <div className="w-16 h-2.5 rounded bg-[var(--color-border)]" />
            </div>
          ))}
        </div>
      ) : privacyBlocked ? (
        <div className="py-4 px-3 rounded-xl bg-[var(--color-bg-main)] flex items-center gap-3 text-xs text-[var(--color-text-secondary)]">
          <div className="w-9 h-9 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <p className="leading-relaxed">
            {privacyReason || 'This student keeps their friend list private.'}
          </p>
        </div>
      ) : previewFriends.length === 0 ? (
        <div className="py-5 px-3 rounded-xl bg-[var(--color-bg-main)] flex flex-col items-center text-center gap-2">
          <Users className="w-6 h-6 text-[var(--color-text-secondary)] opacity-50" />
          <p className="text-xs text-[var(--color-text-secondary)]">
            {isMe
              ? 'Connect with classmates across ABSU faculties and departments.'
              : 'No public connections listed yet.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2.5">
          {previewFriends.map((friend) => {
            const isMutual = !isMe && mutualFriendIds.has(friend.id);
            const subtitle = isMutual
              ? 'Mutual friend'
              : friend.department && !isPlaceholderDepartment(friend.department)
              ? friend.department
              : friend.level || '';

            return (
              <button
                key={friend.id}
                type="button"
                onClick={() => onSelectFriend(friend.id)}
                className="p-2.5 rounded-xl bg-[var(--color-bg-main)] hover:bg-[var(--color-primary-subtle)]/45 transition-colors flex flex-col items-center text-center min-w-0 group focus:outline-none"
              >
                <Avatar
                  src={friend.avatar}
                  name={friend.name}
                  size="md"
                  showOnline={isOnline(friend.id)}
                />
                <span className="mt-2 text-xs font-bold text-[var(--color-text-primary)] group-hover:text-[var(--color-primary)] transition-colors truncate w-full">
                  {friend.name}
                </span>
                {subtitle && (
                  <span
                    className={`mt-0.5 text-[10px] truncate w-full ${
                      isMutual
                        ? 'font-semibold text-[var(--color-primary)]'
                        : 'text-[var(--color-text-secondary)]'
                    }`}
                  >
                    {subtitle}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
