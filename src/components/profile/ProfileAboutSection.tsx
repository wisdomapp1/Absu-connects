import React from 'react';
import {
  Briefcase,
  Edit3,
  ExternalLink,
  GraduationCap,
  Heart,
  Link as LinkIcon,
  Lock,
  User as UserIcon,
} from 'lucide-react';
import type { User } from '../../types/index.ts';
import {
  getStructuredAboutSections,
  type ProfileAboutGroup,
} from '../../lib/profileViewUtils.ts';

interface ProfileAboutSectionProps {
  profileUser: User;
  isMe: boolean;
  profileAudience: 'campus' | 'friends' | 'public';
  onEditProfile: () => void;
}

const GROUP_ICONS: Record<ProfileAboutGroup['id'], React.ReactNode> = {
  personal: <UserIcon className="w-4 h-4 text-[var(--color-primary)]" />,
  education: <GraduationCap className="w-4 h-4 text-[var(--color-primary)]" />,
  work: <Briefcase className="w-4 h-4 text-[var(--color-primary)]" />,
  interests: <Heart className="w-4 h-4 text-[var(--color-primary)]" />,
  contact: <LinkIcon className="w-4 h-4 text-[var(--color-primary)]" />,
};

export const ProfileAboutSection: React.FC<ProfileAboutSectionProps> = ({
  profileUser,
  isMe,
  profileAudience,
  onEditProfile,
}) => {
  const sections = getStructuredAboutSections(profileUser, {
    isMe,
    profileAudience,
  });

  if (sections.length === 0) {
    return (
      <section className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl p-6 shadow-sm text-center flex flex-col items-center gap-2.5">
        <div className="w-11 h-11 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
          <Lock className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-extrabold text-[var(--color-text-primary)]">
          About Information is Friends-Only
        </h3>
        <p className="text-xs text-[var(--color-text-secondary)] max-w-sm leading-relaxed">
          {profileUser.name} shares full personal and academic details with accepted ABSU Connect friends.
        </p>
      </section>
    );
  }

  return (
    <section className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl p-5 shadow-sm transition-colors">
      <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--color-border)]">
        <div>
          <h2 className="text-sm font-extrabold text-[var(--color-text-primary)] tracking-tight">
            About {isMe ? 'You' : profileUser.name.split(' ')[0]}
          </h2>
          <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
            Personal details, university background, and links
          </p>
        </div>

        {isMe && (
          <button
            type="button"
            onClick={onEditProfile}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--color-primary-subtle)] text-[var(--color-primary)] hover:bg-[var(--color-primary)] hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit Info</span>
          </button>
        )}
      </div>

      <div className="divide-y divide-[var(--color-border)]">
        {sections.map((group) => (
          <div key={group.id} className="py-5 first:pt-4 last:pb-1 space-y-3">
            <div className="flex items-center gap-2">
              {GROUP_ICONS[group.id]}
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-text-secondary)]">
                {group.title}
              </h3>
            </div>

            {group.id === 'interests' && group.interests ? (
              <div className="flex flex-wrap gap-2">
                {group.interests.map((interest) => (
                  <span
                    key={interest}
                    className="px-2.5 py-1 rounded-md bg-[var(--color-bg-main)] text-xs font-medium text-[var(--color-text-primary)]"
                  >
                    #{interest}
                  </span>
                ))}
              </div>
            ) : (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5">
                {group.entries.map((entry) => (
                  <div
                    key={entry.id}
                    className={
                      entry.id === 'work_desc' ? 'sm:col-span-2 min-w-0' : 'min-w-0'
                    }
                  >
                    <dt className="text-[11px] font-semibold text-[var(--color-text-secondary)] flex items-center gap-1.5">
                      <span>{entry.label}</span>
                      {entry.privacyNote && (
                        <span className="text-[10px] font-medium text-[var(--color-primary)]">
                          · {entry.privacyNote}
                        </span>
                      )}
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-[var(--color-text-primary)] break-words">
                      {entry.href ? (
                        <a
                          href={entry.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[var(--color-primary)] hover:underline break-all"
                        >
                          <span>{entry.value}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </a>
                      ) : (
                        <span className="whitespace-pre-line">{entry.value}</span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        ))}
      </div>
    </section>
  );
};
