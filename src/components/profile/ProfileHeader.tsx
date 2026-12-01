import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Bookmark,
  Building2,
  Camera,
  Check,
  Clock,
  Edit3,
  GraduationCap,
  MapPin,
  MessageSquare,
  MoreVertical,
  Plus,
  Settings,
  Share2,
  ShieldAlert,
  ShieldBan,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type { User } from '../../types/index.ts';
import type { ManagedPageEntry } from '../../types/pages.ts';
import { Avatar } from '../common/Avatar.tsx';
import { LinkifiedText } from '../common/LinkifiedText.tsx';
import { VerifiedBadge } from '../common/VerifiedBadge.tsx';
import {
  calculateProfileCompletion,
  isPlaceholderDepartment,
  isPlaceholderFaculty,
  isRealCoverPhoto,
  isRealUploadedAvatar,
} from '../../lib/profileCompletion.ts';

interface ProfileHeaderProps {
  profileUser: User;
  isMe: boolean;
  isOnline: boolean;
  isBlocked: boolean;
  isSuperAdmin: boolean;
  isLegacyIncompleteProfile: boolean;
  activeManagedPages: ManagedPageEntry[];
  friendsCount: number | null;
  friendsPrivate?: boolean;
  postsCount: number;
  reelsCount: number;
  mutualCount: number;
  incomingRequestId?: string;
  onEditProfile: () => void;
  onAddStory: () => void;
  onOpenPhotoModal: () => void;
  onOpenLightbox: (url: string) => void;
  onOpenFriends: () => void;
  onSelectTab: (tab: 'posts' | 'photos' | 'reels' | 'about' | 'saved') => void;
  onOpenPageSelector: () => void;
  onOpenAdminDashboard: () => void;
  onOpenCreatePage: () => void;
  onOpenSettings: () => void;
  onShareProfile: () => void;
  onOpenDeleteAccount: () => void;
  onSendFriendRequest: () => void;
  onCancelFriendRequest: () => void;
  onAcceptFriendRequest: (requestId: string) => void;
  onDeclineFriendRequest: (requestId: string) => void;
  onRequestUnfriend: () => void;
  onMessageUser: () => void;
  onRequestBlockToggle: () => void;
}

export const ProfileHeader: React.FC<ProfileHeaderProps> = ({
  profileUser,
  isMe,
  isOnline,
  isBlocked,
  isSuperAdmin,
  isLegacyIncompleteProfile,
  activeManagedPages,
  friendsCount,
  friendsPrivate = false,
  postsCount,
  reelsCount,
  mutualCount,
  incomingRequestId,
  onEditProfile,
  onAddStory,
  onOpenPhotoModal,
  onOpenLightbox,
  onOpenFriends,
  onSelectTab,
  onOpenPageSelector,
  onOpenAdminDashboard,
  onOpenCreatePage,
  onOpenSettings,
  onShareProfile,
  onOpenDeleteAccount,
  onSendFriendRequest,
  onCancelFriendRequest,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onRequestUnfriend,
  onMessageUser,
  onRequestBlockToggle,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [friendActionsOpen, setFriendActionsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const friendMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !friendActionsOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuOpen && menuRef.current && !menuRef.current.contains(target)) {
        setMenuOpen(false);
      }
      if (friendActionsOpen && friendMenuRef.current && !friendMenuRef.current.contains(target)) {
        setFriendActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [menuOpen, friendActionsOpen]);

  const hasRealCover = isRealCoverPhoto(profileUser.coverUrl, { allowBlobPreview: false });
  const hasRealAvatar = isRealUploadedAvatar(profileUser.avatar, { allowBlobPreview: false });

  const cleanDepartment =
    profileUser.department && !isPlaceholderDepartment(profileUser.department)
      ? profileUser.department.trim()
      : '';
  const cleanFaculty =
    profileUser.faculty && !isPlaceholderFaculty(profileUser.faculty)
      ? profileUser.faculty.trim()
      : '';
  const cleanCampus = profileUser.campus?.trim() || '';
  const academicHeadline = [cleanDepartment, cleanFaculty].filter(Boolean).join(' · ');

  const completion = isMe
    ? calculateProfileCompletion(profileUser, { allowBlobPreview: false })
    : null;
  const showCompletionGuide =
    Boolean(isMe && completion && (isLegacyIncompleteProfile || completion.percentage < 100));
  const missingFields = completion
    ? [...completion.missingBasicFields, ...completion.missingOptionalFields]
    : [];

  return (
    <section className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl overflow-hidden shadow-sm transition-colors">
      {/* Cover Photo Banner */}
      <div className="relative h-40 sm:h-52 bg-gradient-to-br from-[var(--color-primary)] via-[#4338ca] to-[#1e1b4b] overflow-hidden">
        {hasRealCover ? (
          <button
            type="button"
            onClick={() => onOpenLightbox(profileUser.coverUrl!)}
            className="w-full h-full block text-left focus:outline-none group"
            aria-label="View cover photo"
          >
            <img
              src={profileUser.coverUrl}
              alt={`${profileUser.name} cover`}
              className="w-full h-full object-cover group-hover:scale-[1.01] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent pointer-events-none" />
          </button>
        ) : (
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:18px_18px]" />
            <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-white/10 blur-2xl" />
            <div className="absolute -left-10 bottom-0 w-44 h-44 rounded-full bg-indigo-300/15 blur-2xl" />
          </div>
        )}

        {isMe && (
          <button
            type="button"
            onClick={onEditProfile}
            className="absolute bottom-3 right-3 min-h-[36px] px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold backdrop-blur-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{hasRealCover ? 'Edit Cover' : 'Add Cover'}</span>
          </button>
        )}
      </div>

      {/* Main Header Content */}
      <div className="px-4 sm:px-6 pb-5 pt-0 relative">
        {/* Avatar Row */}
        <div className="-mt-13 sm:-mt-14 mb-3 flex items-end justify-between gap-3">
          <div className="relative shrink-0">
            <div className="w-[104px] h-[104px] rounded-full p-1 flex items-center justify-center bg-[var(--color-bg-card)] shadow-md ring-1 ring-[var(--color-border)]">
              {hasRealAvatar ? (
                <button
                  type="button"
                  onClick={() => onOpenLightbox(profileUser.avatar)}
                  className="rounded-full block focus:outline-none"
                  aria-label="View profile picture"
                >
                  <Avatar
                    src={profileUser.avatar}
                    name={profileUser.name}
                    size="xl"
                    showOnline={!isMe && isOnline}
                  />
                </button>
              ) : isMe ? (
                <button
                  type="button"
                  onClick={onOpenPhotoModal}
                  className="rounded-full block focus:outline-none"
                  aria-label="Upload profile picture"
                >
                  <Avatar
                    src={profileUser.avatar}
                    name={profileUser.name}
                    size="xl"
                    showOnline={false}
                  />
                </button>
              ) : (
                <Avatar
                  src={profileUser.avatar}
                  name={profileUser.name}
                  size="xl"
                  showOnline={isOnline}
                />
              )}
            </div>

            {isMe && (
              <button
                type="button"
                onClick={onOpenPhotoModal}
                className="absolute bottom-1 right-1 w-9 h-9 rounded-full bg-[var(--color-primary)] text-white shadow-md hover:bg-[var(--color-primary-hover)] active:scale-95 transition-all border-2 border-[var(--color-bg-card)] flex items-center justify-center"
                title="Update profile picture"
                aria-label="Update profile picture"
              >
                <Camera className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Identity & Bio Stack */}
        <div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--color-text-primary)] leading-tight">
              {profileUser.name}
            </h1>
            {profileUser.isVerified && <VerifiedBadge size={18} />}
          </div>

          <p className="text-xs font-semibold text-[var(--color-text-secondary)] mt-0.5">
            {[profileUser.handle, profileUser.level].filter(Boolean).join(' · ')}
          </p>

          {(academicHeadline || cleanCampus) && (
            <div className="mt-2.5 space-y-1 text-xs text-[var(--color-text-secondary)]">
              {academicHeadline && (
                <p className="flex items-start gap-1.5 leading-snug">
                  <GraduationCap className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" />
                  <span className="font-medium text-[var(--color-text-primary)]">
                    {academicHeadline}
                  </span>
                </p>
              )}
              {cleanCampus && (
                <p className="flex items-center gap-1.5 leading-snug">
                  <MapPin className="w-3.5 h-3.5 text-[var(--color-text-secondary)] shrink-0" />
                  <span>{cleanCampus}</span>
                </p>
              )}
            </div>
          )}

          {profileUser.bio?.trim() && (
            <p className="text-xs sm:text-sm text-[var(--color-text-primary)] mt-3 leading-relaxed max-w-2xl whitespace-pre-line">
              <LinkifiedText text={profileUser.bio.trim()} />
            </p>
          )}
        </div>

        {/* Primary & Secondary Action Bar */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {isMe ? (
            <>
              <button
                type="button"
                onClick={onEditProfile}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>

              <button
                type="button"
                onClick={onAddStory}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--color-primary-subtle)] text-[var(--color-primary)] hover:bg-[var(--color-primary)] hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Add to Story</span>
              </button>

              {activeManagedPages.length > 0 && (
                <button
                  type="button"
                  onClick={onOpenPageSelector}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-main)] hover:border-[var(--color-primary)] text-[var(--color-text-primary)] text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
                  title="Switch to one of your managed Pages"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                  <span>Switch to Page</span>
                </button>
              )}

              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdminDashboard}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
                  title="Access Super Admin Dashboard"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Switch to Admin</span>
                </button>
              )}

              <div className="relative ml-auto sm:ml-0" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="min-w-[44px] min-h-[44px] rounded-xl border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-main)] flex items-center justify-center transition-colors"
                  aria-label="Profile actions menu"
                  title="More profile actions"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 top-12 w-56 bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl shadow-xl py-1.5 z-40">
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenAdminDashboard();
                        }}
                        className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-2.5 transition-colors"
                      >
                        <ShieldAlert className="w-4 h-4" />
                        <span>Super Admin Dashboard</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onSelectTab('saved');
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-main)] flex items-center gap-2.5 transition-colors"
                    >
                      <Bookmark className="w-4 h-4 text-[var(--color-primary)]" />
                      <span>Saved Posts & Reels</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenCreatePage();
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-main)] flex items-center gap-2.5 transition-colors"
                    >
                      <Building2 className="w-4 h-4 text-[var(--color-primary)]" />
                      <span>Create Page</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onShareProfile();
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-main)] flex items-center gap-2.5 transition-colors"
                    >
                      <Share2 className="w-4 h-4 text-[var(--color-text-secondary)]" />
                      <span>Share Profile</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenSettings();
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-main)] flex items-center gap-2.5 transition-colors"
                    >
                      <Settings className="w-4 h-4 text-[var(--color-text-secondary)]" />
                      <span>Settings</span>
                    </button>

                    <div className="my-1 border-t border-[var(--color-border)]" />

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenDeleteAccount();
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2.5 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete Account</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {profileUser.relationshipState === 'friends' ? (
                <div className="relative" ref={friendMenuRef}>
                  <button
                    type="button"
                    onClick={() => setFriendActionsOpen((prev) => !prev)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>Friends</span>
                  </button>

                  {friendActionsOpen && (
                    <div className="absolute left-0 top-12 w-48 bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl shadow-xl py-1.5 z-40">
                      <button
                        type="button"
                        onClick={() => {
                          setFriendActionsOpen(false);
                          onOpenFriends();
                        }}
                        className="w-full min-h-[40px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-main)] flex items-center gap-2"
                      >
                        <UserCheck className="w-4 h-4 text-[var(--color-primary)]" />
                        <span>View Friends</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFriendActionsOpen(false);
                          onRequestUnfriend();
                        }}
                        className="w-full min-h-[40px] px-3.5 py-2 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2"
                      >
                        <UserMinus className="w-4 h-4" />
                        <span>Unfriend</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : profileUser.relationshipState === 'request_sent' ? (
                <button
                  type="button"
                  onClick={onCancelFriendRequest}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-main)] text-xs font-semibold text-[var(--color-text-secondary)] hover:text-rose-600 dark:hover:text-rose-400 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Clock className="w-4 h-4" />
                  <span>Cancel Request</span>
                </button>
              ) : profileUser.relationshipState === 'request_received' && incomingRequestId ? (
                <>
                  <button
                    type="button"
                    onClick={() => onAcceptFriendRequest(incomingRequestId)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
                  >
                    <Check className="w-4 h-4" />
                    <span>Accept</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeclineFriendRequest(incomingRequestId)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <X className="w-4 h-4" />
                    <span>Decline</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onSendFriendRequest}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all active:scale-95 whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Add Friend</span>
                </button>
              )}

              <button
                type="button"
                onClick={onMessageUser}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--color-primary-subtle)] text-[var(--color-primary)] hover:bg-[var(--color-primary)] hover:text-white text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Message</span>
              </button>

              <div className="relative ml-auto sm:ml-0" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="min-w-[44px] min-h-[44px] rounded-xl border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-main)] flex items-center justify-center transition-colors"
                  aria-label="More student actions"
                  title="More actions"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                {menuOpen && (
                  <div className="absolute right-0 top-12 w-52 bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl shadow-xl py-1.5 z-40">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenFriends();
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-main)] flex items-center gap-2.5"
                    >
                      <UserCheck className="w-4 h-4 text-[var(--color-primary)]" />
                      <span>View Friends</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onShareProfile();
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-main)] flex items-center gap-2.5"
                    >
                      <Share2 className="w-4 h-4 text-[var(--color-text-secondary)]" />
                      <span>Share Profile</span>
                    </button>

                    <div className="my-1 border-t border-[var(--color-border)]" />

                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onRequestBlockToggle();
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2.5"
                    >
                      <ShieldBan className="w-4 h-4" />
                      <span>{isBlocked ? 'Unblock Student' : 'Block Student'}</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Balanced Profile Statistics */}
        <div className="mt-4 pt-3.5 border-t border-[var(--color-border)] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <button
            type="button"
            onClick={onOpenFriends}
            className="min-h-[36px] flex items-baseline gap-1.5 text-left group hover:opacity-85 transition-opacity focus:outline-none"
          >
            {friendsPrivate ? (
              <span className="font-semibold text-xs text-[var(--color-text-secondary)]">
                Friends · Private
              </span>
            ) : friendsCount === null ? (
              <>
                <span className="inline-block w-5 h-3.5 rounded bg-[var(--color-border)] animate-pulse self-center" />
                <span className="text-[var(--color-text-secondary)] font-medium">Friends</span>
              </>
            ) : (
              <>
                <span className="font-extrabold text-sm text-[var(--color-text-primary)] group-hover:text-[var(--color-primary)] transition-colors tabular-nums">
                  {friendsCount}
                </span>
                <span className="text-[var(--color-text-secondary)] group-hover:text-[var(--color-primary)] font-medium">
                  {friendsCount === 1 ? 'Friend' : 'Friends'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('posts')}
            className="min-h-[36px] flex items-baseline gap-1.5 text-left group hover:opacity-85 transition-opacity focus:outline-none"
          >
            <span className="font-extrabold text-sm text-[var(--color-text-primary)] group-hover:text-[var(--color-primary)] transition-colors tabular-nums">
              {postsCount}
            </span>
            <span className="text-[var(--color-text-secondary)] group-hover:text-[var(--color-primary)] font-medium">
              {postsCount === 1 ? 'Post' : 'Posts'}
            </span>
          </button>

          {!isMe && mutualCount > 0 ? (
            <button
              type="button"
              onClick={onOpenFriends}
              className="min-h-[36px] flex items-baseline gap-1.5 text-left group hover:opacity-85 transition-opacity focus:outline-none"
            >
              <span className="font-extrabold text-sm text-[var(--color-primary)] tabular-nums">
                {mutualCount}
              </span>
              <span className="text-[var(--color-text-secondary)] group-hover:text-[var(--color-primary)] font-medium">
                Mutual
              </span>
            </button>
          ) : reelsCount > 0 ? (
            <button
              type="button"
              onClick={() => onSelectTab('reels')}
              className="min-h-[36px] flex items-baseline gap-1.5 text-left group hover:opacity-85 transition-opacity focus:outline-none"
            >
              <span className="font-extrabold text-sm text-[var(--color-text-primary)] group-hover:text-[var(--color-primary)] transition-colors tabular-nums">
                {reelsCount}
              </span>
              <span className="text-[var(--color-text-secondary)] group-hover:text-[var(--color-primary)] font-medium">
                {reelsCount === 1 ? 'Reel' : 'Reels'}
              </span>
            </button>
          ) : null}
        </div>

        {/* Own-Profile Completion Guide (inline hairline band — avoids nested box clutter) */}
        {showCompletionGuide && completion && (
          <div className="mt-4 pt-4 border-t border-[var(--color-border)] space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[var(--color-text-primary)]">
                  {isLegacyIncompleteProfile
                    ? 'Complete your ABSU Connect profile'
                    : `Profile Completion · ${completion.percentage}%`}
                </p>
                <p className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                  {isLegacyIncompleteProfile
                    ? 'Add your core details so ABSU classmates can recognize you.'
                    : 'Add remaining details to reach 100% completeness.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onEditProfile}
                className="shrink-0 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold transition-colors whitespace-nowrap"
              >
                Complete Profile
              </button>
            </div>

            <div className="w-full h-1.5 rounded-full bg-[var(--color-border)] overflow-hidden">
              <div
                className="h-full bg-[var(--color-primary)] rounded-full transition-all duration-300"
                style={{ width: `${completion.percentage}%` }}
              />
            </div>

            {missingFields.length > 0 && (
              <p className="text-[11px] text-[var(--color-text-secondary)]">
                Next up: {missingFields.map((m) => `${m.label} (+${m.weight}%)`).join(' · ')}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
