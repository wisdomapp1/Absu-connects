import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { supabase } from '../../lib/supabase.ts';
import { safeStorage } from '../../utils/safeStorage.ts';
import { Avatar } from '../common/Avatar.tsx';
import { PostCard } from '../home/PostCard.tsx';
import { PostComposer } from '../home/PostComposer.tsx';
import { MrAnonymousPageView } from '../pages/MrAnonymousPageView.tsx';
import { UserFriendsModal } from './UserFriendsModal.tsx';
import { ProfilePhotoModal } from './ProfilePhotoModal.tsx';
import { ProfileHeader } from './ProfileHeader.tsx';
import { ProfileFriendsPreview } from './ProfileFriendsPreview.tsx';
import { ProfileAboutSection } from './ProfileAboutSection.tsx';
import { CreatePageModal } from '../pages/CreatePageModal.tsx';
import { CreateStoryModal } from '../stories/CreateStoryModal.tsx';
import { MR_ANONYMOUS_PAGE_ID } from '../../lib/pageService.ts';
import { EXCLUDED_STUDENT_IDS, fetchProfileById } from '../../lib/profileService.ts';
import { fetchUserPosts, fetchSavedPosts } from '../../lib/postService.ts';
import { fetchAcceptedFriends } from '../../lib/friendService.ts';
import { isVideoPost } from '../../lib/reelsService.ts';
import {
  computeMutualFriends,
  extractProfilePhotos,
  extractProfileReels,
} from '../../lib/profileViewUtils.ts';
import type { User, Post } from '../../types/index.ts';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Bookmark,
  Heart,
  Image as ImageIcon,
  Loader2,
  Play,
  ShieldBan,
  UserMinus,
  UserX,
  X,
} from 'lucide-react';
import { ReelsIcon } from '../common/ReelsIcon.tsx';
import { VerifiedBadge } from '../common/VerifiedBadge.tsx';
import { formatPageCategoryLabel } from '../../types/pages.ts';
import { formatPageRoleLabel } from '../../lib/pageUtils.ts';

interface ProfileViewProps {
  isAnotherUser?: boolean;
}

type ProfileTab = 'posts' | 'photos' | 'reels' | 'about' | 'saved';

export const ProfileView: React.FC<ProfileViewProps> = ({ isAnotherUser = false }) => {
  const {
    currentUser,
    selectedUserId,
    selectedUser,
    posts,
    friends: myFriends,
    friendRequests,
    setEditProfileModalOpen,
    sendFriendRequest,
    cancelFriendRequest,
    acceptFriendRequest,
    declineFriendRequest,
    removeFriend,
    blockUser,
    unblockUser,
    blockedUserIds,
    startConversationWithUser,
    goBack,
    addToast,
    isUserOnline,
    isSuperAdmin,
    openAdminDashboard,
    navigateTo,
    managedPages,
    switchIdentity,
    setImageLightboxUrl,
  } = useApp();
  const { user, signOut, isLegacyIncompleteProfile } = useAuth();

  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');
  const [savedFilter, setSavedFilter] = useState<'all' | 'reels'>('all');
  const [fetchedSavedPosts, setFetchedSavedPosts] = useState<Post[] | null>(null);
  const [loadingSaved, setLoadingSaved] = useState(false);

  const [friendsModalOpen, setFriendsModalOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [storyModalOpen, setStoryModalOpen] = useState(false);
  const [createPageModalOpen, setCreatePageModalOpen] = useState(false);
  const [pageSelectorOpen, setPageSelectorOpen] = useState(false);
  const [switchingPageId, setSwitchingPageId] = useState<string | null>(null);

  const [confirmModal, setConfirmModal] = useState<
    null | { kind: 'unfriend' | 'block' | 'unblock'; target: User }
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const [fetchedUser, setFetchedUser] = useState<User | null>(null);
  const [loadingProfile, setLoadingProfile] = useState<boolean>(false);
  const [fetchedUserPosts, setFetchedUserPosts] = useState<Post[] | null>(null);
  const [loadingUserPosts, setLoadingUserPosts] = useState<boolean>(false);

  const [targetFriends, setTargetFriends] = useState<User[]>([]);
  const [loadingFriendsPreview, setLoadingFriendsPreview] = useState<boolean>(false);
  const [friendsPrivacyBlocked, setFriendsPrivacyBlocked] = useState<boolean>(false);
  const [friendsPrivacyReason, setFriendsPrivacyReason] = useState<string | null>(null);

  // Reset tab & transient modals when switching target user
  useEffect(() => {
    setActiveTab('posts');
    setFetchedUserPosts(null);
    setConfirmModal(null);
  }, [isAnotherUser, selectedUserId]);

  // Resiliently resolve another user's profile from selectedUser, posts cache, or Supabase
  useEffect(() => {
    if (!isAnotherUser || !selectedUserId) {
      setFetchedUser(null);
      setLoadingProfile(false);
      return;
    }

    if (selectedUser && selectedUser.id === selectedUserId) {
      setFetchedUser(selectedUser);
    } else {
      const cachedAuthor = posts.find((p) => p.author.id === selectedUserId)?.author;
      if (cachedAuthor) {
        setFetchedUser(cachedAuthor);
      }
    }

    let isCancelled = false;
    if (!selectedUser || selectedUser.id !== selectedUserId) {
      setLoadingProfile(true);
    }

    fetchProfileById(selectedUserId)
      .then((prof) => {
        if (!isCancelled && prof) {
          setFetchedUser(prof);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!isCancelled) setLoadingProfile(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [isAnotherUser, selectedUserId, selectedUser, posts]);

  // Identify target profile user — NEVER fall back to currentUser when viewing another student
  const profileUser: User | null = isAnotherUser
    ? selectedUser?.id === selectedUserId
      ? selectedUser
      : fetchedUser || posts.find((p) => p.author.id === selectedUserId)?.author || null
    : currentUser;

  const isMe = !isAnotherUser || (profileUser ? profileUser.id === currentUser.id : false);
  const profileId = profileUser?.id || '';

  // Load up-to-date posts & fresh signed media URLs for the viewed profile
  useEffect(() => {
    if (!profileId) return;
    let cancelled = false;
    setLoadingUserPosts(true);
    fetchUserPosts(profileId, currentUser.id)
      .then((loaded) => {
        if (!cancelled) {
          setFetchedUserPosts(loaded);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingUserPosts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profileId, currentUser.id, posts.length]);

  // Load real accepted friends list (and privacy status) for the profile preview & stats
  useEffect(() => {
    if (!profileId) return;
    let cancelled = false;

    if (isMe) {
      setTargetFriends(myFriends);
      setFriendsPrivacyBlocked(false);
      setFriendsPrivacyReason(null);
      setLoadingFriendsPreview(false);
      return;
    }

    setLoadingFriendsPreview(true);
    setFriendsPrivacyBlocked(false);
    setFriendsPrivacyReason(null);

    fetchAcceptedFriends(profileId, user?.id || currentUser.id)
      .then((res) => {
        if (cancelled) return;
        if (res.allowed) {
          setTargetFriends(res.friends);
          setFriendsPrivacyBlocked(false);
          setFriendsPrivacyReason(null);
        } else {
          setTargetFriends([]);
          setFriendsPrivacyBlocked(true);
          setFriendsPrivacyReason(res.privacyReason || 'This student keeps their friend list private.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTargetFriends([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFriendsPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [profileId, isMe, myFriends, user?.id, currentUser.id, profileUser?.relationshipState]);

  // Guard saved tab if switching away from own profile
  useEffect(() => {
    if (!isMe && activeTab === 'saved') {
      setActiveTab('posts');
    }
  }, [isMe, activeTab]);

  // Load saved posts for own profile when Saved tab is opened or bookmark state changes
  const loadProfileSavedPosts = useCallback(async () => {
    if (!isMe || !currentUser.id) return;
    setLoadingSaved(true);
    try {
      const loaded = await fetchSavedPosts(currentUser.id);
      setFetchedSavedPosts(loaded);
    } catch {
      // keep existing
    } finally {
      setLoadingSaved(false);
    }
  }, [isMe, currentUser.id]);

  useEffect(() => {
    if (!isMe || !currentUser.id || activeTab !== 'saved') return;
    void loadProfileSavedPosts();
  }, [isMe, currentUser.id, activeTab, loadProfileSavedPosts]);

  useEffect(() => {
    const handleSavedChange = (evt: Event) => {
      const detail = (evt as CustomEvent<{ postId?: string; isSaved?: boolean }>).detail;
      if (!detail?.postId || typeof detail.isSaved !== 'boolean') return;
      if (!detail.isSaved) {
        setFetchedSavedPosts((prev) => (prev ? prev.filter((p) => p.id !== detail.postId) : prev));
      } else if (activeTab === 'saved') {
        void loadProfileSavedPosts();
      }
    };
    window.addEventListener('absu:saved-posts-changed', handleSavedChange);
    return () => window.removeEventListener('absu:saved-posts-changed', handleSavedChange);
  }, [activeTab, loadProfileSavedPosts]);

  const mySavedPosts = useMemo(() => {
    if (!isMe) return [];
    const contextSaved = posts.filter((p) => p.isSaved);
    const contextMap = new Map(posts.map((p) => [p.id, p]));
    const merged = new Map<string, Post>();

    for (const dbPost of fetchedSavedPosts || []) {
      const liveVersion = contextMap.get(dbPost.id);
      if (liveVersion) {
        if (liveVersion.isSaved) merged.set(liveVersion.id, liveVersion);
      } else {
        merged.set(dbPost.id, dbPost);
      }
    }
    for (const p of contextSaved) {
      if (!merged.has(p.id)) {
        merged.set(p.id, p);
      }
    }
    return Array.from(merged.values());
  }, [isMe, posts, fetchedSavedPosts]);

  const mySavedReels = useMemo(
    () => mySavedPosts.filter((p) => isVideoPost(p)),
    [mySavedPosts]
  );

  const displayedSavedPosts = savedFilter === 'reels' ? mySavedReels : mySavedPosts;

  const cachedUserPosts = useMemo(
    () => (profileId ? posts.filter((p) => p.author.id === profileId) : []),
    [posts, profileId]
  );

  const userPosts = useMemo(() => {
    if (fetchedUserPosts && fetchedUserPosts.length >= cachedUserPosts.length) {
      return fetchedUserPosts;
    }
    return cachedUserPosts;
  }, [fetchedUserPosts, cachedUserPosts]);

  const profilePhotos = useMemo(() => extractProfilePhotos(userPosts), [userPosts]);
  const profileReels = useMemo(() => extractProfileReels(userPosts), [userPosts]);

  const mutualSummary = useMemo(
    () =>
      isMe
        ? { mutualFriends: [], mutualCount: 0 }
        : computeMutualFriends(myFriends, targetFriends),
    [isMe, myFriends, targetFriends]
  );

  const mutualFriendIds = useMemo(
    () => new Set(mutualSummary.mutualFriends.map((f) => f.id)),
    [mutualSummary.mutualFriends]
  );

  const incomingRequest = useMemo(
    () =>
      profileId
        ? friendRequests.find((r) => r.type === 'received' && r.user.id === profileId)
        : undefined,
    [friendRequests, profileId]
  );

  const profileAudience = useMemo<'campus' | 'friends' | 'public'>(() => {
    if (!profileId) return 'campus';
    const raw = safeStorage.getItem(`absu_profile_audience_${profileId}`);
    if (raw === 'friends' || raw === 'public' || raw === 'campus') {
      return raw;
    }
    return 'campus';
  }, [profileId]);

  // Loading state while another user's profile resolves
  if (isAnotherUser && !profileUser && loadingProfile) {
    return (
      <div className="flex flex-col gap-4">
        <button
          type="button"
          onClick={goBack}
          className="self-start min-h-[40px] flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <div className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl overflow-hidden shadow-sm p-10 text-center flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 text-[var(--color-primary)] animate-spin" />
          <p className="text-sm font-semibold text-[var(--color-text-secondary)]">
            Loading student profile...
          </p>
        </div>
      </div>
    );
  }

  // Profile not found state
  if (!profileUser) {
    return (
      <div className="flex flex-col gap-4">
        <button
          type="button"
          onClick={goBack}
          className="self-start min-h-[40px] flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <div className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl overflow-hidden shadow-sm p-8 text-center flex flex-col items-center justify-center gap-3">
          <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center">
            <UserX className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[var(--color-text-primary)]">
              Student Profile Not Found
            </h3>
            <p className="text-xs text-[var(--color-text-secondary)] mt-1">
              This account may have been renamed or is temporarily unavailable.
            </p>
          </div>
          <button
            type="button"
            onClick={goBack}
            className="mt-2 min-h-[40px] px-4 py-2 rounded-xl bg-[var(--color-primary)] text-white text-xs font-bold hover:bg-[var(--color-primary-hover)] transition-colors"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  // Intercept Mr Anonymous and render page identity
  if (
    profileUser.id === MR_ANONYMOUS_PAGE_ID ||
    EXCLUDED_STUDENT_IDS.includes(profileUser.id) ||
    profileUser.name.toLowerCase().includes('mr anonymous')
  ) {
    return <MrAnonymousPageView />;
  }

  const activeManagedPages = managedPages.filter((entry) => entry.page.status === 'active');
  const isBlocked = !isMe && blockedUserIds.has(profileUser.id);
  const friendsCountDisplay = isMe
    ? myFriends.length
    : friendsPrivacyBlocked
    ? null
    : loadingFriendsPreview
    ? profileUser.mutualFriendsCount ?? null
    : targetFriends.length;

  const handleShareProfile = async () => {
    const profileUrl = `${window.location.origin}/?view=user-profile&userId=${encodeURIComponent(
      profileUser.id
    )}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${profileUser.name} · ABSU Connect`,
          text: `Connect with ${profileUser.name} on ABSU Connect.`,
          url: profileUrl,
        });
        return;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
    }

    try {
      await navigator.clipboard.writeText(profileUrl);
      addToast('Profile link copied to clipboard.', 'success');
    } catch {
      addToast(`Profile link: ${profileUrl}`, 'info');
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmModal) return;
    setConfirmBusy(true);
    try {
      if (confirmModal.kind === 'unfriend') {
        await removeFriend(confirmModal.target.id);
      } else if (confirmModal.kind === 'block') {
        await blockUser(confirmModal.target.id);
      } else if (confirmModal.kind === 'unblock') {
        await unblockUser(confirmModal.target.id);
      }
      setConfirmModal(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const tabs: Array<{ id: ProfileTab; label: string; count?: number }> = [
    { id: 'posts', label: 'Posts', count: userPosts.length },
    { id: 'photos', label: 'Photos', count: profilePhotos.length },
    { id: 'reels', label: 'Reels', count: profileReels.length },
    { id: 'about', label: 'About' },
    ...(isMe ? [{ id: 'saved' as const, label: 'Saved', count: mySavedPosts.length }] : []),
  ];

  return (
    <div className="flex flex-col gap-4 pb-6">
      {isAnotherUser && (
        <button
          type="button"
          onClick={goBack}
          className="self-start min-h-[40px] flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
      )}

      {/* 1. Profile Header Card */}
      <ProfileHeader
        profileUser={profileUser}
        isMe={isMe}
        isOnline={isUserOnline(profileUser.id)}
        isBlocked={isBlocked}
        isSuperAdmin={isSuperAdmin}
        isLegacyIncompleteProfile={isLegacyIncompleteProfile}
        activeManagedPages={activeManagedPages}
        friendsCount={friendsCountDisplay}
        friendsPrivate={friendsPrivacyBlocked}
        postsCount={userPosts.length}
        reelsCount={profileReels.length}
        mutualCount={mutualSummary.mutualCount}
        incomingRequestId={incomingRequest?.id}
        onEditProfile={() => setEditProfileModalOpen(true)}
        onAddStory={() => setStoryModalOpen(true)}
        onOpenPhotoModal={() => setPhotoModalOpen(true)}
        onOpenLightbox={(url) => setImageLightboxUrl(url)}
        onOpenFriends={() => {
          if (isMe) {
            navigateTo('friends');
          } else {
            setFriendsModalOpen(true);
          }
        }}
        onSelectTab={(tab) => setActiveTab(tab)}
        onOpenPageSelector={() => setPageSelectorOpen(true)}
        onOpenAdminDashboard={openAdminDashboard}
        onOpenCreatePage={() => setCreatePageModalOpen(true)}
        onOpenSettings={() => navigateTo('settings')}
        onShareProfile={handleShareProfile}
        onOpenDeleteAccount={() => setDeleteModalOpen(true)}
        onSendFriendRequest={() => sendFriendRequest(profileUser.id)}
        onCancelFriendRequest={() => cancelFriendRequest(profileUser.id)}
        onAcceptFriendRequest={(reqId) => acceptFriendRequest(reqId)}
        onDeclineFriendRequest={(reqId) => declineFriendRequest(reqId)}
        onRequestUnfriend={() => setConfirmModal({ kind: 'unfriend', target: profileUser })}
        onMessageUser={() => startConversationWithUser(profileUser)}
        onRequestBlockToggle={() =>
          setConfirmModal({
            kind: isBlocked ? 'unblock' : 'block',
            target: profileUser,
          })
        }
      />

      {/* 2. Friends & Connections Preview */}
      <ProfileFriendsPreview
        friends={targetFriends}
        mutualFriendIds={mutualFriendIds}
        mutualCount={mutualSummary.mutualCount}
        loading={loadingFriendsPreview}
        privacyBlocked={friendsPrivacyBlocked}
        privacyReason={friendsPrivacyReason}
        isMe={isMe}
        isOnline={isUserOnline}
        onSelectFriend={(friendId) => navigateTo('user-profile', { userId: friendId })}
        onSeeAll={() => {
          if (isMe) {
            navigateTo('friends');
          } else {
            setFriendsModalOpen(true);
          }
        }}
        onFindFriends={() => navigateTo('friends')}
      />

      {/* 3. Content Navigation Tabs */}
      <nav
        aria-label="Profile sections"
        className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl px-2 sm:px-4 shadow-sm flex items-center overflow-x-auto no-scrollbar"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] py-3 px-3.5 sm:px-4 text-xs font-bold border-b-2 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                isActive
                  ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                  : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <span className="text-[11px] font-semibold opacity-75 tabular-nums">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 4. Active Tab Content */}
      {activeTab === 'posts' && (
        <div className="flex flex-col gap-4">
          {isMe && <PostComposer />}

          {loadingUserPosts && userPosts.length === 0 ? (
            <div className="p-10 flex flex-col items-center justify-center gap-2 bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--color-primary)]" />
              <p className="text-xs text-[var(--color-text-secondary)]">Loading posts...</p>
            </div>
          ) : userPosts.length === 0 ? (
            <div className="p-8 text-center bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl">
              <p className="text-sm font-bold text-[var(--color-text-primary)]">No posts yet</p>
              <p className="text-xs text-[var(--color-text-secondary)] mt-1">
                {isMe
                  ? 'Share your first campus update right above.'
                  : `${profileUser.name} hasn't shared any posts yet.`}
              </p>
            </div>
          ) : (
            userPosts.map((post) => <PostCard key={post.id} post={post} />)
          )}
        </div>
      )}

      {activeTab === 'photos' && (
        <section className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="text-sm font-extrabold text-[var(--color-text-primary)]">Photos</h2>
              <p className="text-xs text-[var(--color-text-secondary)] mt-0.5 tabular-nums">
                {profilePhotos.length} {profilePhotos.length === 1 ? 'photo' : 'photos'} from posts
              </p>
            </div>
          </div>

          {profilePhotos.length === 0 ? (
            <div className="py-10 px-4 text-center flex flex-col items-center gap-2.5 bg-[var(--color-bg-main)] rounded-xl">
              <ImageIcon className="w-8 h-8 text-[var(--color-text-secondary)] opacity-45" />
              <p className="text-sm font-bold text-[var(--color-text-primary)]">No photos yet</p>
              <p className="text-xs text-[var(--color-text-secondary)] max-w-xs">
                {isMe
                  ? 'Photos you attach to posts will automatically appear in your gallery.'
                  : `${profileUser.name} hasn't posted any photos yet.`}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {profilePhotos.map((photo) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setImageLightboxUrl(photo.url)}
                  className="aspect-square rounded-xl overflow-hidden bg-[var(--color-bg-main)] group focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                  aria-label={photo.caption ? `View photo: ${photo.caption}` : 'View photo'}
                >
                  <img
                    src={photo.url}
                    alt={photo.caption || `${profileUser.name} photo`}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'reels' && (
        <section className="bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="text-sm font-extrabold text-[var(--color-text-primary)]">Reels</h2>
              <p className="text-xs text-[var(--color-text-secondary)] mt-0.5 tabular-nums">
                {profileReels.length} {profileReels.length === 1 ? 'video reel' : 'video reels'}
              </p>
            </div>
          </div>

          {profileReels.length === 0 ? (
            <div className="py-10 px-4 text-center flex flex-col items-center gap-2.5 bg-[var(--color-bg-main)] rounded-xl">
              <ReelsIcon className="w-8 h-8 text-[var(--color-text-secondary)] opacity-45" />
              <p className="text-sm font-bold text-[var(--color-text-primary)]">No Reels yet</p>
              <p className="text-xs text-[var(--color-text-secondary)] max-w-xs">
                {isMe
                  ? 'Short videos you publish appear here and in the shared ABSU Reels feed.'
                  : `${profileUser.name} hasn't shared any Reels yet.`}
              </p>
              <button
                type="button"
                onClick={() => navigateTo('reels')}
                className="mt-1 min-h-[40px] px-4 rounded-xl bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <ReelsIcon className="w-3.5 h-3.5" />
                <span>Explore Reels</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {profileReels.map((reel) => {
                const videoSrc =
                  reel.mediaUrl ||
                  reel.mediaItems?.find((m) => m.kind === 'video')?.secure_url ||
                  '';

                return (
                  <button
                    key={reel.id}
                    type="button"
                    onClick={() => navigateTo('reels', { postId: reel.id })}
                    className="aspect-[9/14] rounded-xl overflow-hidden bg-slate-950 relative group text-left focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                  >
                    {videoSrc ? (
                      <video
                        src={videoSrc}
                        muted
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-slate-900 text-slate-400">
                        <ReelsIcon className="w-7 h-7" />
                      </div>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />

                    <div className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center backdrop-blur-xs">
                      <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                    </div>

                    <div className="absolute inset-x-2.5 bottom-2.5 text-white">
                      {reel.content?.trim() && (
                        <p className="text-[11px] font-semibold line-clamp-2 leading-snug mb-1">
                          {reel.content.trim()}
                        </p>
                      )}
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-white/85 tabular-nums">
                        <Heart className="w-3 h-3" />
                        <span>{reel.likesCount}</span>
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'about' && (
        <ProfileAboutSection
          profileUser={profileUser}
          isMe={isMe}
          profileAudience={profileAudience}
          onEditProfile={() => setEditProfileModalOpen(true)}
        />
      )}

      {isMe && activeTab === 'saved' && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl p-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSavedFilter('all')}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                  savedFilter === 'all'
                    ? 'bg-[var(--color-primary)] text-white'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                All Saved ({mySavedPosts.length})
              </button>
              <button
                type="button"
                onClick={() => setSavedFilter('reels')}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  savedFilter === 'reels'
                    ? 'bg-[var(--color-primary)] text-white'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                <ReelsIcon className="w-3.5 h-3.5" />
                <span>Saved Reels ({mySavedReels.length})</span>
              </button>
            </div>
          </div>

          {loadingSaved && displayedSavedPosts.length === 0 ? (
            <div className="p-10 flex items-center justify-center bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--color-primary)]" />
            </div>
          ) : displayedSavedPosts.length === 0 ? (
            <div className="p-8 text-center bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl flex flex-col items-center gap-2.5">
              <div className="w-11 h-11 rounded-2xl bg-[var(--color-bg-main)] border border-[var(--color-border)] flex items-center justify-center text-[var(--color-text-secondary)]">
                {savedFilter === 'reels' ? (
                  <ReelsIcon className="w-5 h-5" />
                ) : (
                  <Bookmark className="w-5 h-5" />
                )}
              </div>
              <p className="text-sm font-bold text-[var(--color-text-primary)]">
                {savedFilter === 'reels' ? 'No saved Reels yet' : 'No saved posts yet'}
              </p>
              <p className="text-xs text-[var(--color-text-secondary)] max-w-sm">
                {savedFilter === 'reels'
                  ? 'Bookmark any video in Reels to keep it right here for replay.'
                  : 'Save campus updates, notes, or Reels from your feed to revisit them here.'}
              </p>
              {savedFilter === 'reels' && (
                <button
                  type="button"
                  onClick={() => navigateTo('reels')}
                  className="mt-1 min-h-[40px] px-4 rounded-xl bg-[var(--color-primary)] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <ReelsIcon className="w-3.5 h-3.5" />
                  <span>Explore Reels</span>
                </button>
              )}
            </div>
          ) : (
            displayedSavedPosts.map((post) => {
              const hasVideo = isVideoPost(post);
              return (
                <div key={post.id} className="flex flex-col gap-1.5">
                  {hasVideo && (
                    <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)]">
                      <span className="text-[11px] font-bold text-[var(--color-text-secondary)] flex items-center gap-1.5">
                        <ReelsIcon className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                        <span>Saved Video Reel</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => navigateTo('reels', { postId: post.id })}
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <ReelsIcon className="w-3.5 h-3.5" />
                        <span>Watch in Reels</span>
                      </button>
                    </div>
                  )}
                  <PostCard
                    post={post}
                    onOpenPost={(p) =>
                      navigateTo(isVideoPost(p) ? 'reels' : 'post-detail', { postId: p.id })
                    }
                  />
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Friends List Modal */}
      <UserFriendsModal
        isOpen={friendsModalOpen}
        onClose={() => setFriendsModalOpen(false)}
        targetUser={profileUser}
      />

      {/* Profile Photo Modal */}
      <ProfilePhotoModal
        isOpen={photoModalOpen}
        onClose={() => setPhotoModalOpen(false)}
      />

      {/* Create Story Modal (Add to Story action) */}
      {isMe && (
        <CreateStoryModal
          isOpen={storyModalOpen}
          onClose={() => setStoryModalOpen(false)}
          userId={currentUser.id}
          onStoryCreated={() => {
            window.dispatchEvent(new CustomEvent('absu:refresh-home'));
          }}
          onShowToast={(msg, type) =>
            addToast(msg, type === 'error' ? 'warning' : type || 'info')
          }
        />
      )}

      {/* Create Campus Page Modal */}
      <CreatePageModal
        isOpen={createPageModalOpen}
        onClose={() => setCreatePageModalOpen(false)}
      />

      {/* Switch to Page Selector Modal */}
      {pageSelectorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setPageSelectorOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-t-3xl sm:rounded-2xl max-h-[80vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3.5 border-b border-[var(--color-border)] flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[var(--color-text-primary)]">
                  Switch to a Page
                </h3>
                <p className="text-[11px] text-[var(--color-text-secondary)]">
                  Select a Page you own or administer
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPageSelectorOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-main)]"
                aria-label="Close Page selector"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {activeManagedPages.map(({ page, role, unreadNotificationsCount, unreadInboxCount }) => {
                const busy = switchingPageId === page.id;
                const badgeTotal = (unreadNotificationsCount ?? 0) + (unreadInboxCount ?? 0);
                return (
                  <button
                    key={page.id}
                    type="button"
                    disabled={switchingPageId !== null}
                    onClick={async () => {
                      setSwitchingPageId(page.id);
                      try {
                        const ok = await switchIdentity(page.id);
                        if (ok) {
                          setPageSelectorOpen(false);
                        }
                      } finally {
                        setSwitchingPageId(null);
                      }
                    }}
                    className="w-full min-h-[60px] p-3 rounded-xl bg-[var(--color-bg-main)] hover:bg-[var(--color-primary-subtle)]/60 border border-[var(--color-border)] flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={page.avatarUrl} name={page.name} size="md" className="shrink-0" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-sm font-bold text-[var(--color-text-primary)] truncate">
                            {page.name}
                          </span>
                          {page.isVerified && <VerifiedBadge size={14} />}
                        </div>
                        <p className="text-[11px] text-[var(--color-text-secondary)] truncate">
                          {formatPageRoleLabel(role)} · {formatPageCategoryLabel(page.category)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {badgeTotal > 0 && (
                        <span className="min-w-[20px] h-[20px] px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                          {badgeTotal > 99 ? '99+' : badgeTotal}
                        </span>
                      )}
                      {busy ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[var(--color-primary)]" />
                      ) : (
                        <ArrowRightLeft className="w-4 h-4 text-[var(--color-primary)]" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Unfriend / Block Student Confirmation Modal */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !confirmBusy && setConfirmModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                {confirmModal.kind === 'unfriend' ? (
                  <UserMinus className="w-5 h-5" />
                ) : (
                  <ShieldBan className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[var(--color-text-primary)]">
                  {confirmModal.kind === 'unfriend'
                    ? `Unfriend ${confirmModal.target.name}?`
                    : confirmModal.kind === 'block'
                    ? `Block ${confirmModal.target.name}?`
                    : `Unblock ${confirmModal.target.name}?`}
                </h3>
                <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                  {confirmModal.kind === 'unfriend'
                    ? 'They will be removed from your ABSU Connect friends list.'
                    : confirmModal.kind === 'block'
                    ? 'They will no longer appear in your feed or be able to message you.'
                    : 'They will be able to interact with you on ABSU Connect again.'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmModal(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={handleConfirmAction}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {confirmModal.kind === 'unfriend'
                    ? 'Unfriend'
                    : confirmModal.kind === 'block'
                    ? 'Block'
                    : 'Unblock'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Account Confirmation Modal */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-md bg-[var(--color-bg-card)] border-2 border-red-500/40 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-red-600 dark:text-red-400">
                  Delete Account Permanently?
                </h3>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  This action cannot be undone.
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
              All your student profile details, posts, messages, and campus friendships will be permanently purged. To confirm, type{' '}
              <strong className="text-red-500 font-mono">DELETE</strong> below:
            </p>

            <input
              type="text"
              value={deleteConfirmationText}
              onChange={(e) => setDeleteConfirmationText(e.target.value)}
              placeholder="DELETE"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="done"
              className="w-full px-3.5 py-2.5 bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl font-mono font-bold text-center tracking-widest text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-red-500 uppercase text-xs"
            />

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteModalOpen(false);
                  setDeleteConfirmationText('');
                }}
                disabled={isDeletingAccount}
                className="px-4 py-2 text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteConfirmationText.trim().toUpperCase() !== 'DELETE' || isDeletingAccount}
                onClick={async () => {
                  setIsDeletingAccount(true);
                  try {
                    const { error } = await supabase
                      .from('profiles')
                      .delete()
                      .eq('id', currentUser.id);
                    if (error) throw error;
                    addToast('Your ABSU Connect account has been deleted.', 'info');
                    await signOut();
                  } catch (err: any) {
                    addToast(
                      err?.message || 'Could not delete account. Please try again.',
                      'warning'
                    );
                  } finally {
                    setIsDeletingAccount(false);
                  }
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 rounded-xl shadow-sm transition-all"
              >
                {isDeletingAccount ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
