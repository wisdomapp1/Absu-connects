import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import type {
  User,
  Post,
  PostCategory,
  PostAudience,
  FriendRequest,
  Conversation,
  NotificationItem,
  FeedFilter,
  FriendTab,
  MainNavTab,
  ActiveView,
  ToastMessage,
  AttachedMediaItem,
} from '../types/index.ts';
import { calculateUnreadCount } from '../utils/logic.ts';
import { safeStorage, safePushState, safeReplaceState } from '../utils/safeStorage.ts';
import {
  collectNewPendingPostIds,
  fetchOptionalApi,
  shouldHandlePageRealtimeUpdate,
  shouldTriggerTimedSync,
} from '../lib/realtimeScaling.ts';
import { useAuth } from './AuthContext.tsx';
import { supabase } from '../lib/supabase.ts';
import {
  fetchFeedPostsPage,
  fetchSinglePostById,
  createRealPost,
  updateRealPost,
  deleteRealPost,
  toggleRealPostReaction,
  toggleSavePostInDb,
  createRealComment,
  PostMediaAttachment,
} from '../lib/postService.ts';
import type { ActiveIdentity, ManagedPageEntry } from '../types/pages.ts';
import {
  MR_ANONYMOUS_PAGE_ID,
  fetchManagedPages,
  fetchPageNotifications,
  markAllPageNotificationsRead as markAllPageNotificationsReadService,
  verifyUserManagesPage,
  pinPagePost as pinPagePostService,
} from '../lib/pageService.ts';
import {
  containsHiddenKeyword,
  getPageRoleCapabilities,
  resolveIdentitySwitchRoute,
} from '../lib/pageUtils.ts';
import { validatePagePostAttachments } from '../utils/logic.ts';
import { checkPostHasVideo, isVideoPost } from '../lib/reelsService.ts';
import {
  fetchDiscoverProfilesPage,
  saveProfileToSupabase,
  fetchProfileById,
} from '../lib/profileService.ts';
import {
  fetchUserFriendships,
  sendRealFriendRequest,
  acceptRealFriendRequest,
  declineOrCancelFriendRequest,
  removeRealFriend,
} from '../lib/friendService.ts';
import type { UserStoryGroup, Story } from '../types/stories.ts';
import { fetchStoryById } from '../lib/storyService.ts';
import {
  fetchUserConversations,
  fetchConversationById,
  sendRealMessage,
  getOrCreateDirectConversation,
  markConversationAsRead,
  getMutedConversationIds,
  toggleMuteConversationForUser,
  hideConversationForUser,
} from '../lib/messageService.ts';
import {
  updateMyPresence,
  fetchPresences,
  isOnlineTimestamp,
} from '../lib/presenceService.ts';
import {
  fetchUserNotifications,
  createRealNotification,
  createOrUpdateConversationNotification,
  markRealNotificationAsRead,
  markAllRealNotificationsAsRead,
  checkDiscoveryInactivityReminder,
} from '../lib/notificationService.ts';
import {
  submitRealReport,
  fetchUserBlocks,
  blockRealUser,
  unblockRealUser,
} from '../lib/moderationService.ts';
import {
  uploadMediaToCloudinary,
  uploadPageMediaToCloudinary,
  deleteCloudinaryAssets,
  buildCloudinaryVideoPosterUrl,
  type DeleteCloudinaryAssetInput,
} from '../lib/cloudinaryService.ts';
import {
  compressImageForUpload,
  validatePostVideoFile,
} from '../lib/mediaCompression.ts';
import { adminService } from '../lib/adminService.ts';
import {
  sendPrivacySafePush,
  playNotificationChime,
  getPushPermissionStatus,
} from '../lib/pushService.ts';
import { initAllPushChannels, isNativeAndroidApp } from '../lib/nativePushService.ts';

export interface AppContextType {
  // Super Admin & Platform Control
  isSuperAdmin: boolean;
  adminDbSynced: boolean;
  adminViewOpen: boolean;
  openAdminDashboard: () => void;
  closeAdminDashboard: () => void;
  platformBanner: string | null;
  userRestriction: {
    status: 'suspended' | 'disabled';
    restrictionReason?: string;
    suspendedUntil?: string;
  } | null;

  // Theme
  theme: 'light' | 'dark' | 'system';
  resolvedTheme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
  toggleTheme: () => void;

  // Navigation
  activeTab: MainNavTab;
  activeView: ActiveView;
  setActiveTab: (tab: MainNavTab) => void;
  navigateTo: (
    view: ActiveView,
    options?: {
      userId?: string;
      convId?: string;
      communityId?: string;
      eventId?: string;
      pageId?: string;
      pageTab?: string;
      pageConvId?: string | null;
      postId?: string;
      commentId?: string | null;
      parentCommentId?: string | null;
      openComments?: boolean;
      actorId?: string | null;
    }
  ) => void;
  goBack: () => void;

  // Pages & Account Identity Switcher
  activeIdentity: ActiveIdentity;
  managedPages: ManagedPageEntry[];
  loadingManagedPages: boolean;
  refreshManagedPages: () => Promise<void>;
  switchIdentity: (target: 'personal' | string, options?: { targetView?: ActiveView }) => Promise<boolean>;
  selectedPageId: string | null;
  selectedPageTab: string | null;
  setSelectedPageTab: (tab: string | null) => void;
  selectedPageInboxConvId: string | null;
  setSelectedPageInboxConvId: (convId: string | null) => void;
  activePageNotifications: NotificationItem[];
  loadingPageNotifications: boolean;
  refreshPageNotifications: () => Promise<void>;
  markPageNotificationAsRead: (id: string) => Promise<void>;
  markAllPageNotificationsRead: () => Promise<void>;
  activePageInboxUnreadCount: number;
  activePageNotifsUnreadCount: number;
  createPageModalOpen: boolean;
  setCreatePageModalOpen: (open: boolean) => void;

  // Selected Community, Event & Post Deep-Link Context
  selectedCommunityId: string | null;
  setSelectedCommunityId: (id: string | null) => void;
  selectedEventId: string | null;
  setSelectedEventId: (id: string | null) => void;
  selectedPostId: string | null;
  selectedPostNavContext: {
    commentId?: string | null;
    parentCommentId?: string | null;
    openComments?: boolean;
    actorId?: string | null;
    navToken: number;
  } | null;

  // Current User
  currentUser: User;
  updateCurrentUser: (updated: Partial<User>) => Promise<void>;
  selectedUserId: string | null;
  selectedUser: User | null;

  // Posts
  posts: Post[];
  loadingPosts: boolean;
  loadingMorePosts: boolean;
  hasMorePosts: boolean;
  loadMorePosts: () => Promise<void>;
  refreshPosts: () => Promise<void>;
  pendingNewPostsCount: number;
  applyPendingNewPosts: () => Promise<void>;
  feedFilter: FeedFilter;
  setFeedFilter: (filter: FeedFilter) => void;
  createPost: (
    content: string,
    category: PostCategory,
    audience: PostAudience,
    mediaFileOrUrl?: File | string | AttachedMediaItem | Array<File | string | AttachedMediaItem>,
    callbacks?: {
      onProgress?: (step: string) => void;
      onPercent?: (percent: number) => void;
      onError?: (error: string) => void;
      signal?: AbortSignal;
      pageId?: string;
    }
  ) => Promise<boolean>;
  editPost: (postId: string, newContent: string) => Promise<boolean>;
  pinPagePost: (pageId: string, postId: string | null) => Promise<boolean>;
  toggleLike: (postId: string) => Promise<void>;
  toggleSave: (postId: string, explicitWasSaved?: boolean) => Promise<boolean>;
  addComment: (postId: string, text: string, parentId?: string | null) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  hidePost: (postId: string) => void;
  reportPost: (postId: string, reason: string) => Promise<void>;

  // Friends & Discovery
  users: User[];
  friends: User[];
  discoverUsers: User[];
  discoverHasMore: boolean;
  loadingMoreDiscover: boolean;
  discoverTotalCount: number;
  loadMoreDiscoverUsers: () => Promise<void>;
  loadingUsers: boolean;
  friendRequests: FriendRequest[];
  friendTab: FriendTab;
  setFriendTab: (tab: FriendTab) => void;
  sendFriendRequest: (userId: string, userPreview?: User) => Promise<void>;
  cancelFriendRequest: (userId: string) => Promise<void>;
  acceptFriendRequest: (requestId: string) => Promise<void>;
  declineFriendRequest: (requestId: string) => Promise<void>;
  removeFriend: (userId: string) => Promise<void>;
  refreshFriends: () => Promise<void>;

  // Moderation & Blocks
  blockedUserIds: Set<string>;
  blockUser: (userId: string) => Promise<boolean>;
  unblockUser: (userId: string) => Promise<boolean>;

  // Messages
  conversations: Conversation[];
  loadingConversations: boolean;
  selectedConversationId: string | null;
  selectedConversation: Conversation | null;
  sendMessage: (convId: string, text?: string, files?: File[]) => Promise<boolean>;
  startConversationWithUser: (user: User) => Promise<void>;
  refreshConversations: () => Promise<void>;
  markConversationRead: (convId: string) => Promise<void>;
  markConversationUnread: (convId: string) => void;
  toggleMuteConversation: (convId: string) => void;
  isConversationMuted: (convId: string) => boolean;
  deleteConversationForMe: (convId: string) => Promise<void>;

  // Presence
  userPresenceMap: Record<string, string>;
  isUserOnline: (userId: string) => boolean;

  // Notifications
  notifications: NotificationItem[];
  loadingNotifications: boolean;
  refreshNotifications: () => Promise<void>;
  markNotificationAsRead: (id: string) => Promise<void>;
  markAllNotificationsAsRead: () => Promise<void>;
  unreadNotificationsCount: number;
  unreadMessagesCount: number;
  notificationPromptOpen: boolean;
  setNotificationPromptOpen: (open: boolean) => void;
  openNotificationPrompt: () => void;

  // Modals & Overlays
  createPostModalOpen: boolean;
  setCreatePostModalOpen: (open: boolean) => void;
  openCreatePostWithMedia: (items: AttachedMediaItem[]) => void;
  initialPostMedia: AttachedMediaItem[];
  clearInitialPostMedia: () => void;
  editProfileModalOpen: boolean;
  setEditProfileModalOpen: (open: boolean) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  imageLightboxUrl: string | null;
  setImageLightboxUrl: (url: string | null) => void;
  storyModalState: {
    isOpen: boolean;
    storyGroups: UserStoryGroup[];
    initialGroupIndex: number;
    initialStoryId: string | null;
    initialInsightsOpen: boolean;
    initialInsightsTab: 'viewers' | 'reactions';
  };
  openStoryGroups: (
    storyGroups: UserStoryGroup[],
    initialGroupIndex?: number,
    options?: {
      initialStoryId?: string | null;
      initialInsightsOpen?: boolean;
      initialInsightsTab?: 'viewers' | 'reactions';
    }
  ) => void;
  openStoryById: (
    storyId: string,
    options?: {
      fallbackStory?: Story | null;
      initialInsightsOpen?: boolean;
      initialInsightsTab?: 'viewers' | 'reactions';
    }
  ) => Promise<boolean>;
  closeStoryModal: () => void;

  // Toasts
  toasts: ToastMessage[];
  addToast: (message: string, type?: 'success' | 'info' | 'warning') => void;
  removeToast: (id: string) => void;

  // Global Pull-to-Refresh
  isRefreshingScreen: boolean;
  refreshCurrentScreen: () => Promise<{ success: boolean; message: string }>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export interface NavigationEntry {
  view: ActiveView;
  tab?: MainNavTab;
  userId?: string | null;
  convId?: string | null;
  communityId?: string | null;
  eventId?: string | null;
  pageId?: string | null;
  pageTab?: string | null;
  postId?: string | null;
  commentId?: string | null;
  parentCommentId?: string | null;
  openComments?: boolean;
  actorId?: string | null;
}

// Clean fallback structure when user profile is loading
const defaultEmptyUser: User = {
  id: '',
  name: 'Student',
  avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=ABSU&backgroundColor=6d45d9&textColor=ffffff',
  handle: '@student',
  department: 'Undergraduate',
  faculty: 'Abia State University',
  level: '100 Level',
  campus: 'Uturu (Main Campus)',
  bio: '',
  interests: [],
  relationshipState: 'self',
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Theme state with local persistence (legitimate UI preference)
  const [theme, setThemeState] = useState<'light' | 'dark' | 'system'>(() => {
    const saved = safeStorage.getItem('absu_theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved;
    }
    return 'system';
  });

  const [systemIsDark, setSystemIsDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      try {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
      } catch {
        return false;
      }
    }
    return false;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = (e: MediaQueryListEvent) => setSystemIsDark(e.matches);
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    } catch {}
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    theme === 'system' ? (systemIsDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [resolvedTheme]);

  const setTheme = (newTheme: 'light' | 'dark' | 'system') => {
    setThemeState(newTheme);
    safeStorage.setItem('absu_theme', newTheme);
    addToast(`Theme switched to ${newTheme}`, 'info');
  };

  const toggleTheme = () => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    setTheme(next);
  };

  // Auth & Profile
  const auth = useAuth();
  const authUserId = auth.user?.id || null;
  const refreshAuthProfileRef = useRef(auth.refreshProfile);
  refreshAuthProfileRef.current = auth.refreshProfile;
  const authViewRef = useRef(auth.authView);
  authViewRef.current = auth.authView;
  const requiresMandatorySetupRef = useRef(
    auth.requiresMandatoryProfileSetup || auth.onboardingStage === 'optional'
  );
  requiresMandatorySetupRef.current =
    auth.requiresMandatoryProfileSetup || auth.onboardingStage === 'optional';

  const [currentUser, setCurrentUser] = useState<User>(() => auth.profile || defaultEmptyUser);

  useEffect(() => {
    if (auth.profile) {
      setCurrentUser(auth.profile);
    } else if (!authUserId) {
      setCurrentUser(defaultEmptyUser);
    }
  }, [auth.profile, authUserId]);

  // Super Admin state & live verification
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);
  const [adminDbSynced, setAdminDbSynced] = useState<boolean>(true);
  const [adminViewOpen, setAdminViewOpen] = useState<boolean>(false);
  const [platformBanner, setPlatformBanner] = useState<string | null>(null);
  const [userRestriction, setUserRestriction] = useState<{
    status: 'suspended' | 'disabled';
    restrictionReason?: string;
    suspendedUntil?: string;
  } | null>(null);

  useEffect(() => {
    let isCancelled = false;

    const verifyAdmin = async () => {
      if (auth.loading) {
        return;
      }

      const token = auth.session?.access_token;
      const userId = auth.user?.id;

      if (!token || !userId) {
        setIsSuperAdmin(false);
        setAdminDbSynced(true);
        setAdminViewOpen(false);
        return;
      }

      try {
        const res = await adminService.verifySuperAdmin(token);
        if (!isCancelled) {
          const authorized = Boolean(res.isSuperAdmin);
          setIsSuperAdmin(authorized);
          setAdminDbSynced(res.dbAdminSynced !== false);
          if (!authorized) {
            setAdminViewOpen(false);
          }
        }
      } catch {
        if (!isCancelled) {
          setIsSuperAdmin(false);
          setAdminDbSynced(true);
          setAdminViewOpen(false);
        }
      }
    };

    verifyAdmin();

    return () => {
      isCancelled = true;
    };
  }, [auth.loading, auth.session?.access_token, auth.user?.id]);

  useEffect(() => {
    // Fetch public platform broadcast banner if active
    let isCancelled = false;
    const fetchBanner = async () => {
      try {
        const res = await adminService.getPlatformBanner();
        if (!isCancelled && res.banner) {
          setPlatformBanner(res.banner);
        }
      } catch {
        // quiet ignore
      }
    };
    fetchBanner();

    // Check account restriction status for active session
    const checkUserRestriction = async () => {
      const token = auth.session?.access_token;
      if (!token) {
        setUserRestriction(null);
        return;
      }
      try {
        const res = await fetchOptionalApi('/api/users/me/restriction', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const ct = (res?.headers.get('content-type') || '').toLowerCase();
        if (res && res.ok && ct.includes('application/json') && !isCancelled) {
          const data = await res.json().catch(() => null);
          if (data?.isRestricted && data?.restriction) {
            setUserRestriction(data.restriction);
          } else {
            setUserRestriction(null);
          }
        }
      } catch {}
    };
    checkUserRestriction();

    return () => {
      isCancelled = true;
    };
  }, [auth.session?.access_token]);

  const openAdminDashboard = useCallback(() => {
    if (isSuperAdmin) {
      setAdminViewOpen(true);
      safePushState({ isOverlay: true, type: 'admin' }, '', window.location.pathname);
    }
  }, [isSuperAdmin]);

  const closeAdminDashboard = useCallback(() => {
    setAdminViewOpen(false);
  }, []);

  // Resolve deep link route from URL query on startup (e.g. from Web Push notification clicks)
  const initialRoute = (() => {
    if (typeof window !== 'undefined' && window.location.search) {
      try {
        const params = new URLSearchParams(window.location.search);
        const rawView = params.get('view');
        const storyId = params.get('storyId') || null;
        const storyTabParam = params.get('tab');
        const storyTab: 'viewers' | 'reactions' | undefined =
          storyTabParam === 'reactions'
            ? 'reactions'
            : storyTabParam === 'viewers'
            ? 'viewers'
            : undefined;
        const view = (rawView === 'story' ? 'home' : rawView) as ActiveView;
        const convId = params.get('convId') || null;
        const userId = params.get('userId') || null;
        const communityId = params.get('communityId') || null;
        const eventId = params.get('eventId') || null;
        const pageId = params.get('pageId') || null;
        const pageTab = params.get('tab') || null;
        const postId = params.get('postId') || null;
        const commentId = params.get('commentId') || null;
        const parentCommentId = params.get('parentCommentId') || null;
        const openComments = params.get('openComments') === '1' || Boolean(commentId);
        if (view) {
          const mainTabs: MainNavTab[] = ['home', 'reels', 'friends', 'messages', 'alerts', 'more'];
          const tab: MainNavTab = mainTabs.includes(view as MainNavTab)
            ? (view as MainNavTab)
            : view === 'conversation' || view === 'contact-info'
            ? 'messages'
            : view === 'user-profile'
            ? 'friends'
            : view === 'pages' || view === 'page-profile' || view === 'page-workspace' || view === 'page-inbox' || view === 'page-notifications'
            ? 'more'
            : 'home';
          return {
            view,
            tab,
            convId,
            userId,
            communityId,
            eventId,
            pageId,
            pageTab,
            postId,
            commentId,
            parentCommentId,
            openComments,
            storyId: rawView === 'story' ? storyId : null,
            storyTab,
          };
        }
      } catch {}
    }
    return {
      view: 'home' as ActiveView,
      tab: 'home' as MainNavTab,
      convId: null,
      userId: null,
      communityId: null,
      eventId: null,
      pageId: null as string | null,
      pageTab: null as string | null,
      postId: null,
      commentId: null,
      parentCommentId: null,
      openComments: false,
      storyId: null as string | null,
      storyTab: undefined as 'viewers' | 'reactions' | undefined,
    };
  })();

  // Navigation history & active state
  const [activeTab, setActiveTabState] = useState<MainNavTab>(initialRoute.tab);
  const [activeView, setActiveView] = useState<ActiveView>(initialRoute.view);
  const [navHistory, setNavHistory] = useState<NavigationEntry[]>([
    {
      view: initialRoute.view,
      tab: initialRoute.tab,
      userId: initialRoute.userId,
      convId: initialRoute.convId,
      communityId: initialRoute.communityId,
      eventId: initialRoute.eventId,
      pageId: initialRoute.pageId,
      pageTab: initialRoute.pageTab,
      postId: initialRoute.postId,
      commentId: initialRoute.commentId,
      parentCommentId: initialRoute.parentCommentId,
      openComments: initialRoute.openComments,
    },
  ]);

  // Modals & Overlays
  const [createPostModalOpen, setCreatePostModalOpenState] = useState<boolean>(false);
  const [createPageModalOpen, setCreatePageModalOpenState] = useState<boolean>(false);
  const [initialPostMedia, setInitialPostMedia] = useState<AttachedMediaItem[]>([]);
  const [editProfileModalOpen, setEditProfileModalOpenState] = useState<boolean>(false);
  const [searchOpen, setSearchOpenState] = useState<boolean>(false);
  const [imageLightboxUrl, setImageLightboxUrlState] = useState<string | null>(null);
  const [storyModalState, setStoryModalState] = useState<{
    isOpen: boolean;
    storyGroups: UserStoryGroup[];
    initialGroupIndex: number;
    initialStoryId: string | null;
    initialInsightsOpen: boolean;
    initialInsightsTab: 'viewers' | 'reactions';
  }>({
    isOpen: false,
    storyGroups: [],
    initialGroupIndex: 0,
    initialStoryId: null,
    initialInsightsOpen: false,
    initialInsightsTab: 'viewers',
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Navigation & overlay tracking refs for Android Back / Popstate / Capacitor synchronization
  const activeViewRef = useRef<ActiveView>('home');
  const activeTabRef = useRef<MainNavTab>('home');
  const navHistoryRef = useRef<NavigationEntry[]>([
    {
      view: initialRoute.view,
      tab: initialRoute.tab,
      userId: initialRoute.userId,
      convId: initialRoute.convId,
      communityId: initialRoute.communityId,
      eventId: initialRoute.eventId,
      pageId: initialRoute.pageId,
      pageTab: initialRoute.pageTab,
      postId: initialRoute.postId,
      commentId: initialRoute.commentId,
      parentCommentId: initialRoute.parentCommentId,
      openComments: initialRoute.openComments,
    },
  ]);
  const createPostModalOpenRef = useRef<boolean>(false);
  const createPageModalOpenRef = useRef<boolean>(false);
  const editProfileModalOpenRef = useRef<boolean>(false);
  const searchOpenRef = useRef<boolean>(false);
  const imageLightboxUrlRef = useRef<string | null>(null);
  const storyModalOpenRef = useRef<boolean>(false);
  const adminViewOpenRef = useRef<boolean>(false);
  const lastBackPressRef = useRef<number>(0);

  // Keep refs synchronized
  useEffect(() => { activeViewRef.current = activeView; }, [activeView]);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  useEffect(() => { navHistoryRef.current = navHistory; }, [navHistory]);
  useEffect(() => { createPostModalOpenRef.current = createPostModalOpen; }, [createPostModalOpen]);
  useEffect(() => { createPageModalOpenRef.current = createPageModalOpen; }, [createPageModalOpen]);
  useEffect(() => { editProfileModalOpenRef.current = editProfileModalOpen; }, [editProfileModalOpen]);
  useEffect(() => { searchOpenRef.current = searchOpen; }, [searchOpen]);
  useEffect(() => { imageLightboxUrlRef.current = imageLightboxUrl; }, [imageLightboxUrl]);
  useEffect(() => { storyModalOpenRef.current = storyModalState.isOpen; }, [storyModalState.isOpen]);
  useEffect(() => { adminViewOpenRef.current = adminViewOpen; }, [adminViewOpen]);

  // Dismissible overlay setters that synchronize with browser history
  const setCreatePostModalOpen = useCallback((open: boolean) => {
    setCreatePostModalOpenState(open);
    if (open) {
      safePushState({ isOverlay: true, type: 'createPost' }, '', window.location.pathname);
    }
  }, []);

  const setCreatePageModalOpen = useCallback((open: boolean) => {
    setCreatePageModalOpenState(open);
    if (open) {
      safePushState({ isOverlay: true, type: 'createPage' }, '', window.location.pathname);
    }
  }, []);

  const setEditProfileModalOpen = useCallback((open: boolean) => {
    setEditProfileModalOpenState(open);
    if (open) {
      safePushState({ isOverlay: true, type: 'editProfile' }, '', window.location.pathname);
    }
  }, []);

  const setSearchOpen = useCallback((open: boolean) => {
    setSearchOpenState(open);
    if (open) {
      safePushState({ isOverlay: true, type: 'search' }, '', window.location.pathname);
    }
  }, []);

  const setImageLightboxUrl = useCallback((url: string | null) => {
    setImageLightboxUrlState(url);
    if (url) {
      safePushState({ isOverlay: true, type: 'lightbox' }, '', window.location.pathname);
    }
  }, []);

  const closeStoryModal = useCallback(() => {
    setStoryModalState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const openStoryGroups = useCallback(
    (
      storyGroups: UserStoryGroup[],
      initialGroupIndex = 0,
      options?: {
        initialStoryId?: string | null;
        initialInsightsOpen?: boolean;
        initialInsightsTab?: 'viewers' | 'reactions';
      }
    ) => {
      if (!storyGroups || storyGroups.length === 0) return;
      setStoryModalState({
        isOpen: true,
        storyGroups,
        initialGroupIndex,
        initialStoryId: options?.initialStoryId || null,
        initialInsightsOpen: Boolean(options?.initialInsightsOpen),
        initialInsightsTab: options?.initialInsightsTab || 'viewers',
      });
      safePushState({ isOverlay: true, type: 'storyViewer' }, '', window.location.pathname);
    },
    []
  );

  const openCreatePostWithMedia = useCallback((items: AttachedMediaItem[]) => {
    setInitialPostMedia(items);
    setCreatePostModalOpen(true);
  }, [setCreatePostModalOpen]);

  const clearInitialPostMedia = useCallback(() => {
    setInitialPostMedia([]);
  }, []);

  const lastRetapRefreshRef = useRef<number>(0);

  const setActiveTab = (tab: MainNavTab) => {
    if (tab === 'reels') {
      // Clear any previous deep-link target when user taps the main Reels nav tab directly
      setSelectedPostId(null);
      setSelectedPostNavContext(null);
    }

    const isAlreadyViewingTab =
      activeTabRef.current === tab &&
      activeViewRef.current === tab &&
      !searchOpenRef.current;

    if (isAlreadyViewingTab) {
      if (tab === 'reels' && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('absu:reels-reset-top'));
      } else if (tab === 'home' || tab === 'friends') {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('absu:scroll-top', { detail: { view: tab } })
          );
        }
        const now = Date.now();
        if (!isRefreshingScreenRef.current && now - lastRetapRefreshRef.current > 350) {
          lastRetapRefreshRef.current = now;
          if (typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent(tab === 'home' ? 'absu:refresh-home' : 'absu:refresh-friends')
            );
          }
          refreshCurrentScreen().catch(() => {});
        }
      }
      return;
    }

    if (searchOpenRef.current) {
      setSearchOpenState(false);
    }

    setActiveTabState(tab);
    setActiveView(tab);
    const entry: NavigationEntry = { view: tab, tab };
    setNavHistory((prev) => [...prev, entry]);
    navHistoryRef.current = [...navHistoryRef.current, entry];
    safePushState({ view: tab, tab }, '', window.location.pathname);
  };

  const navigateTo = (
    view: ActiveView,
    options?: {
      userId?: string;
      convId?: string;
      communityId?: string;
      eventId?: string;
      pageId?: string;
      pageTab?: string;
      pageConvId?: string | null;
      postId?: string;
      commentId?: string | null;
      parentCommentId?: string | null;
      openComments?: boolean;
      actorId?: string | null;
    }
  ) => {
    let targetView = view;
    if (view === 'create-page') {
      setCreatePageModalOpen(true);
      return;
    }
    if (view === 'user-profile' && options?.userId) {
      if (
        options.userId === MR_ANONYMOUS_PAGE_ID ||
        options.userId === 'b4f38505-fce6-44be-8727-8ebf04eb2ceb'
      ) {
        targetView = 'page-profile';
        setSelectedPageId(MR_ANONYMOUS_PAGE_ID);
      } else {
        setSelectedUserId(options.userId);
      }
    }
    if (
      (view === 'page-profile' ||
        view === 'page-workspace' ||
        view === 'page-inbox' ||
        view === 'page-notifications' ||
        view === 'page-followers' ||
        view === 'page-settings') &&
      options?.pageId
    ) {
      setSelectedPageId(options.pageId);
    }
    if (options?.pageConvId !== undefined) {
      setSelectedPageInboxConvId(options.pageConvId);
    }
    if (options?.pageTab !== undefined) {
      setSelectedPageTab(options.pageTab);
    } else if (
      view === 'page-profile' ||
      view === 'page-workspace' ||
      !view.startsWith('page-')
    ) {
      setSelectedPageTab(null);
    }
    if (options?.communityId) {
      setSelectedCommunityId(options.communityId);
    }
    if (options?.eventId) {
      setSelectedEventId(options.eventId);
    }
    if (options?.postId) {
      const currentEntry = navHistoryRef.current[navHistoryRef.current.length - 1];
      const isDuplicatePostNav =
        activeViewRef.current === targetView &&
        (targetView === 'post-detail' || targetView === 'reels') &&
        currentEntry?.postId === options.postId &&
        (currentEntry?.commentId || null) === (options.commentId || null) &&
        Boolean(currentEntry?.openComments) === Boolean(options.openComments || options.commentId);

      setSelectedPostId(options.postId);
      setSelectedPostNavContext({
        commentId: options.commentId || null,
        parentCommentId: options.parentCommentId || null,
        openComments: Boolean(options.openComments || options.commentId),
        actorId: options.actorId || null,
        navToken: Date.now(),
      });

      if (isDuplicatePostNav) {
        return;
      }
    } else if (targetView === 'reels') {
      setSelectedPostId(null);
      setSelectedPostNavContext(null);
    }
    if (options?.convId) {
      setSelectedConversationId(options.convId);
      markConversationAsRead(options.convId);
      setConversations((prev) => {
        let changed = false;
        const next = prev.map((c) => {
          if (c.id === options.convId && c.unreadCount > 0) {
            changed = true;
            return { ...c, unreadCount: 0 };
          }
          return c;
        });
        return changed ? next : prev;
      });
    }

    if (searchOpenRef.current) {
      setSearchOpenState(false);
    }

    const mainTabs: MainNavTab[] = ['home', 'reels', 'friends', 'messages', 'alerts', 'more'];
    const nextTab: MainNavTab = mainTabs.includes(targetView as MainNavTab)
      ? (targetView as MainNavTab)
      : activeTabRef.current;

    setActiveView(targetView);
    if (mainTabs.includes(targetView as MainNavTab)) {
      setActiveTabState(targetView as MainNavTab);
    }

    const nextEntry: NavigationEntry = {
      view: targetView,
      tab: nextTab,
      userId: options?.userId || (targetView === 'user-profile' ? options?.userId || null : null),
      convId: options?.convId || (targetView === 'conversation' ? options?.convId || null : null),
      communityId: options?.communityId || (targetView === 'community-detail' ? options?.communityId || null : null),
      eventId: options?.eventId || (targetView === 'event-detail' ? options?.eventId || null : null),
      pageId:
        options?.pageId ||
        (targetView === 'page-profile' ||
        targetView === 'page-workspace' ||
        targetView === 'page-inbox' ||
        targetView === 'page-notifications' ||
        targetView === 'page-followers' ||
        targetView === 'page-settings'
          ? selectedPageId
          : null),
      pageTab: options?.pageTab || null,
      postId: options?.postId || (targetView === 'post-detail' || targetView === 'reels' ? options?.postId || null : null),
      commentId: options?.commentId || null,
      parentCommentId: options?.parentCommentId || null,
      openComments: Boolean(options?.openComments || options?.commentId),
      actorId: options?.actorId || null,
    };

    setNavHistory((prev) => [...prev, nextEntry]);
    navHistoryRef.current = [...navHistoryRef.current, nextEntry];
    safePushState({ view: targetView, options }, '', window.location.pathname);
  };

  const navigateToRef = useRef(navigateTo);
  navigateToRef.current = navigateTo;

  const goBack = useCallback(() => {
    // 1. If any dismissible overlay is open, dismiss it first
    if (imageLightboxUrlRef.current) {
      setImageLightboxUrlState(null);
      return;
    }
    if (storyModalOpenRef.current) {
      setStoryModalState((prev) => ({ ...prev, isOpen: false }));
      return;
    }
    if (createPageModalOpenRef.current) {
      setCreatePageModalOpenState(false);
      return;
    }
    if (createPostModalOpenRef.current) {
      setCreatePostModalOpenState(false);
      setInitialPostMedia([]);
      return;
    }
    if (editProfileModalOpenRef.current) {
      setEditProfileModalOpenState(false);
      return;
    }
    if (searchOpenRef.current) {
      setSearchOpenState(false);
      return;
    }
    if (adminViewOpenRef.current) {
      setAdminViewOpen(false);
      return;
    }

    // 2. In-memory navigation stack popping (reliable across Web and Capacitor APK)
    const history = [...navHistoryRef.current];
    if (history.length > 1) {
      history.pop(); // remove current view
      const prevEntry = history[history.length - 1];
      navHistoryRef.current = history;
      setNavHistory(history);

      setActiveView(prevEntry.view);
      if (prevEntry.tab) {
        setActiveTabState(prevEntry.tab);
      } else if (['home', 'reels', 'friends', 'messages', 'alerts', 'more'].includes(prevEntry.view as any)) {
        setActiveTabState(prevEntry.view as MainNavTab);
      }

      setSelectedUserId(prevEntry.userId ?? null);
      setSelectedConversationId(prevEntry.convId ?? null);
      setSelectedCommunityId(prevEntry.communityId ?? null);
      setSelectedEventId(prevEntry.eventId ?? null);
      setSelectedPageId(prevEntry.pageId ?? null);
      setSelectedPageTab(prevEntry.pageTab ?? null);
      setSelectedPostId(prevEntry.postId ?? null);
      setSelectedPostNavContext(
        prevEntry.postId
          ? {
              commentId: prevEntry.commentId || null,
              parentCommentId: prevEntry.parentCommentId || null,
              openComments: Boolean(prevEntry.openComments || prevEntry.commentId),
              actorId: prevEntry.actorId || null,
              navToken: Date.now(),
            }
          : null
      );
      return;
    }

    // 3. Fallback hierarchical back if entered directly via URL or empty stack
    if (activeViewRef.current !== 'home') {
      setActiveView('home');
      setActiveTabState('home');
      setSelectedUserId(null);
      setSelectedConversationId(null);
      setSelectedCommunityId(null);
      setSelectedEventId(null);
      setSelectedPageId(null);
      setSelectedPageTab(null);
      setSelectedPostId(null);
      setSelectedPostNavContext(null);
    }
  }, []);

  // System PopState and Android Back Button Navigation Controller
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Anchor the root history entry only once the user is inside the main app
    if (authViewRef.current === 'app' && !requiresMandatorySetupRef.current) {
      safeReplaceState({ view: 'home', tab: 'home', root: true }, '', window.location.pathname);
    }

    const handlePopState = () => {
      // Strictly block back-button navigation out of mandatory basic setup / optional enhancement
      if (requiresMandatorySetupRef.current || authViewRef.current === 'profile-setup') {
        safePushState({ view: 'profile-setup' }, '', `${window.location.pathname}?view=profile-setup`);
        return;
      }

      // Step A: Close any dismissible overlay first without changing the underlying screen
      if (imageLightboxUrlRef.current) {
        setImageLightboxUrlState(null);
        return;
      }
      if (storyModalOpenRef.current) {
        setStoryModalState((prev) => ({ ...prev, isOpen: false }));
        return;
      }
      if (createPageModalOpenRef.current) {
        setCreatePageModalOpenState(false);
        return;
      }
      if (createPostModalOpenRef.current) {
        setCreatePostModalOpenState(false);
        setInitialPostMedia([]);
        return;
      }
      if (editProfileModalOpenRef.current) {
        setEditProfileModalOpenState(false);
        return;
      }
      if (searchOpenRef.current) {
        setSearchOpenState(false);
        return;
      }
      if (adminViewOpenRef.current) {
        setAdminViewOpen(false);
        return;
      }

      // Step B: Pop previous view from history stack if available
      if (navHistoryRef.current.length > 1) {
        goBack();
        return;
      }

      // Step C: If not on home, return to home
      if (activeViewRef.current !== 'home') {
        goBack();
        return;
      }

      // Step D: We are on Home! Double-tap back exit protection
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        // Confirmed second press: allow natural browser exit
        return;
      } else {
        lastBackPressRef.current = now;
        // Re-push home state so phone doesn't kick user out to desktop on first tap
        safePushState({ view: 'home', tab: 'home', root: true }, '', window.location.pathname);
        addToast('Press back again to exit ABSU Connect', 'info');
      }
    };

    window.addEventListener('popstate', handlePopState);

    // Capacitor Native Android Hardware Back Button & App URL Deep-Link Integration
    let capBackHandle: { remove: () => Promise<void> } | null = null;
    let capUrlHandle: { remove: () => Promise<void> } | null = null;
    let cancelled = false;

    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('backButton', () => {
        // 0. Block bypassing mandatory profile setup via Android hardware back button
        if (requiresMandatorySetupRef.current || authViewRef.current === 'profile-setup') {
          const now = Date.now();
          if (now - lastBackPressRef.current < 2000) {
            CapacitorApp.exitApp().catch(() => {});
          } else {
            lastBackPressRef.current = now;
            addToast('Complete your basic profile setup first, or press back again to exit.', 'info');
          }
          return;
        }

        // 1. Overlay check
        if (imageLightboxUrlRef.current) {
          setImageLightboxUrlState(null);
          return;
        }
        if (storyModalOpenRef.current) {
          setStoryModalState((prev) => ({ ...prev, isOpen: false }));
          return;
        }
        if (createPageModalOpenRef.current) {
          setCreatePageModalOpenState(false);
          return;
        }
        if (createPostModalOpenRef.current) {
          setCreatePostModalOpenState(false);
          setInitialPostMedia([]);
          return;
        }
        if (editProfileModalOpenRef.current) {
          setEditProfileModalOpenState(false);
          return;
        }
        if (searchOpenRef.current) {
          setSearchOpenState(false);
          return;
        }
        if (adminViewOpenRef.current) {
          setAdminViewOpen(false);
          return;
        }

        // 2. Navigation history stack or internal views
        if (activeViewRef.current !== 'home' || navHistoryRef.current.length > 1) {
          goBack();
          return;
        }

        // 3. Home exit confirmation
        const now = Date.now();
        if (now - lastBackPressRef.current < 2000) {
          CapacitorApp.exitApp().catch(() => {});
        } else {
          lastBackPressRef.current = now;
          addToast('Press back again to exit ABSU Connect', 'info');
        }
      })
        .then((handle) => {
          if (cancelled) {
            handle.remove().catch(() => {});
          } else {
            capBackHandle = handle;
          }
        })
        .catch(() => {});

      CapacitorApp.addListener('appUrlOpen', (event) => {
        if (event?.url) {
          window.dispatchEvent(
            new CustomEvent('absu:notification-navigate', { detail: { url: event.url } })
          );
        }
      })
        .then((handle) => {
          if (cancelled) {
            handle.remove().catch(() => {});
          } else {
            capUrlHandle = handle;
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      window.removeEventListener('popstate', handlePopState);
      capBackHandle?.remove().catch(() => {});
      capUrlHandle?.remove().catch(() => {});
    };
  }, [goBack]);

  // Real Database Collections (Empty by default — NO MOCK ARRAYS)
  const [posts, setPosts] = useState<Post[]>([]);
  const [loadingPosts, setLoadingPosts] = useState<boolean>(true);
  const [loadingMorePosts, setLoadingMorePosts] = useState<boolean>(false);
  const [hasMorePosts, setHasMorePosts] = useState<boolean>(false);
  const nextPostsCursorRef = useRef<string | null>(null);
  const [pendingNewPostsCount, setPendingNewPostsCount] = useState<number>(0);
  const pendingPostIdsRef = useRef<Set<string>>(new Set());
  const postIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    postIdsRef.current = new Set(posts.map((p) => p.id));
  }, [posts]);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('for-you');

  const [users, setUsers] = useState<User[]>([]);
  const [friends, setFriends] = useState<User[]>([]);
  const [loadingUsers, setLoadingUsers] = useState<boolean>(true);
  const [discoverHasMore, setDiscoverHasMore] = useState<boolean>(false);
  const [loadingMoreDiscover, setLoadingMoreDiscover] = useState<boolean>(false);
  const [discoverTotalCount, setDiscoverTotalCount] = useState<number>(0);
  const discoverNextOffsetRef = useRef<number | null>(0);
  const discoverExcludeIdsRef = useRef<string[]>([]);
  const [sessionSentIds, setSessionSentIds] = useState<Set<string>>(new Set());
  const [selectedUserId, setSelectedUserId] = useState<string | null>(initialRoute.userId);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(initialRoute.communityId);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(initialRoute.eventId);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(initialRoute.pageId);
  const selectedPageIdRef = useRef<string | null>(initialRoute.pageId);
  useEffect(() => {
    selectedPageIdRef.current = selectedPageId;
  }, [selectedPageId]);
  const [selectedPageTab, setSelectedPageTab] = useState<string | null>(initialRoute.pageTab);
  const [selectedPageInboxConvId, setSelectedPageInboxConvId] = useState<string | null>(null);
  const [activeIdentity, setActiveIdentity] = useState<ActiveIdentity>({ type: 'personal' });
  const activeIdentityRef = useRef<ActiveIdentity>({ type: 'personal' });
  activeIdentityRef.current = activeIdentity;
  const identitySwitchSeqRef = useRef<number>(0);
  const [managedPages, setManagedPages] = useState<ManagedPageEntry[]>([]);
  const managedPageIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    managedPageIdsRef.current = new Set(managedPages.map((m) => m.page.id));
  }, [managedPages]);
  const [loadingManagedPages, setLoadingManagedPages] = useState<boolean>(false);
  const [activePageNotifications, setActivePageNotifications] = useState<NotificationItem[]>([]);
  const [loadingPageNotifications, setLoadingPageNotifications] = useState<boolean>(false);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(initialRoute.postId);
  const [selectedPostNavContext, setSelectedPostNavContext] = useState<{
    commentId?: string | null;
    parentCommentId?: string | null;
    openComments?: boolean;
    actorId?: string | null;
    navToken: number;
  } | null>(() =>
    initialRoute.postId
      ? {
          commentId: initialRoute.commentId,
          parentCommentId: initialRoute.parentCommentId,
          openComments: initialRoute.openComments,
          actorId: null,
          navToken: Date.now(),
        }
      : null
  );

  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [friendTab, setFriendTab] = useState<FriendTab>('discover');
  const [blockedUserIds, setBlockedUserIds] = useState<Set<string>>(new Set());
  const [inFlightFriendRequests, setInFlightFriendRequests] = useState<Set<string>>(new Set());

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [mutedConvIds, setMutedConvIds] = useState<Set<string>>(new Set());
  const [loadingConversations, setLoadingConversations] = useState<boolean>(true);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(initialRoute.convId);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loadingNotifications, setLoadingNotifications] = useState<boolean>(true);
  const [notificationPromptOpen, setNotificationPromptOpen] = useState<boolean>(false);
  const [userPresenceMap, setUserPresenceMap] = useState<Record<string, string>>({});

  const openNotificationPrompt = useCallback(() => {
    setNotificationPromptOpen(true);
  }, []);

  // When user opens the app, initialize push channels (Android APK + Web FCM) and show onboarding if needed
  useEffect(() => {
    if (!authUserId || auth.loading) return;

    let cancelled = false;

    const syncPushOnStartup = async () => {
      // 1. Initialize Capacitor Android FCM (APK) OR Firebase Web FCM (Browser when permission already granted)
      const channelReady = await initAllPushChannels(authUserId).catch((err) => {
        console.debug('[AppContext] Push channel init note:', err);
        return false;
      });

      if (cancelled) return;

      const isBrowserGranted =
        typeof Notification !== 'undefined' && Notification.permission === 'granted';

      if (isBrowserGranted || (isNativeAndroidApp() && channelReady)) {
        safeStorage.setItem(`absu_push_enabled_${authUserId}`, 'true');
        return;
      }

      // If local storage was mistakenly marked true without real browser permission, reset it
      if (safeStorage.getItem(`absu_push_enabled_${authUserId}`) === 'true') {
        safeStorage.removeItem(`absu_push_enabled_${authUserId}`);
      }

      // Check cooldown if user chose 'Maybe Later' recently
      const dismissedUntil = safeStorage.getItem('absu_notif_prompt_dismissed_until');
      if (dismissedUntil && Number(dismissedUntil) > Date.now()) {
        return;
      }

      setTimeout(() => {
        if (!cancelled) {
          setNotificationPromptOpen(true);
        }
      }, 1200);
    };

    syncPushOnStartup();

    return () => {
      cancelled = true;
    };
  }, [authUserId, auth.loading]);

  // Listen for Service Worker & native Capacitor push notification click navigation messages when app is already open
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const navigateFromTargetUrl = (targetUrl: string) => {
      try {
        const parsed = new URL(targetUrl, window.location.origin);
        const rawView = parsed.searchParams.get('view');
        const storyIdParam = parsed.searchParams.get('storyId');
        const storyTabParam = parsed.searchParams.get('tab');

        if (rawView === 'story' && storyIdParam) {
          const insightsTab: 'viewers' | 'reactions' | undefined =
            storyTabParam === 'reactions'
              ? 'reactions'
              : storyTabParam === 'viewers'
              ? 'viewers'
              : undefined;
          openStoryByIdRef.current(storyIdParam, {
            initialInsightsOpen: Boolean(insightsTab),
            initialInsightsTab: insightsTab,
          });
          return;
        }

        const view = (rawView as ActiveView) || 'alerts';
        navigateToRef.current(view, {
          userId: parsed.searchParams.get('userId') || undefined,
          convId: parsed.searchParams.get('convId') || undefined,
          communityId: parsed.searchParams.get('communityId') || undefined,
          eventId: parsed.searchParams.get('eventId') || undefined,
          pageId: parsed.searchParams.get('pageId') || undefined,
          pageTab: parsed.searchParams.get('tab') || undefined,
          postId: parsed.searchParams.get('postId') || undefined,
          commentId: parsed.searchParams.get('commentId'),
          parentCommentId: parsed.searchParams.get('parentCommentId'),
          openComments:
            parsed.searchParams.get('openComments') === '1' ||
            Boolean(parsed.searchParams.get('commentId')),
        });
      } catch {
        window.location.href = targetUrl;
      }
    };

    const handleSwMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || msg.type !== 'ABSU_NOTIFICATION_NAVIGATE' || typeof msg.url !== 'string') return;
      navigateFromTargetUrl(msg.url);
    };

    const handleCustomNavigate = (event: Event) => {
      const url = (event as CustomEvent<{ url?: string }>)?.detail?.url;
      if (typeof url === 'string' && url.length > 0) {
        navigateFromTargetUrl(url);
      }
    };

    window.addEventListener('absu:notification-navigate', handleCustomNavigate);
    const hasSw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    if (hasSw) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }
    return () => {
      window.removeEventListener('absu:notification-navigate', handleCustomNavigate);
      if (hasSw) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, []);

  // Synchronize muted conversations from local storage
  useEffect(() => {
    if (authUserId) {
      setMutedConvIds(getMutedConversationIds(authUserId));
    }
  }, [authUserId]);

  // Discoverable users: pure non-friends, not requested (except newly sent in-session for immediate feedback), not blocked, not self, prioritized by campus match
  const discoverUsers = React.useMemo(() => {
    const filtered = users.filter((u) => {
      if (!u.id || (authUserId && u.id === authUserId)) return false;
      if (blockedUserIds.has(u.id)) return false;
      if (u.relationshipState === 'none') return true;
      if (u.relationshipState === 'request_sent' && sessionSentIds.has(u.id)) return true;
      return false;
    });

    const myDept = (currentUser.department || '').trim().toLowerCase();
    const myFaculty = (currentUser.faculty || '').trim().toLowerCase();
    const myLevel = (currentUser.level || '').trim().toLowerCase();
    const myInterests = new Set((currentUser.interests || []).map((i) => i.trim().toLowerCase()));
    const isGenericDept = !myDept || myDept === 'student' || myDept === 'undergraduate' || myDept === 'undergraduate student';
    const isGenericFaculty = !myFaculty || myFaculty === 'abia state university';

    const scoreUser = (u: User): number => {
      let score = 0;
      const uDept = (u.department || '').trim().toLowerCase();
      const uFaculty = (u.faculty || '').trim().toLowerCase();
      const uLevel = (u.level || '').trim().toLowerCase();

      if (!isGenericDept && uDept && uDept === myDept) score += 100;
      if (!isGenericFaculty && uFaculty && uFaculty === myFaculty) score += 50;
      if (myLevel && uLevel && uLevel === myLevel) score += 25;
      if (myInterests.size > 0 && Array.isArray(u.interests)) {
        for (const interest of u.interests) {
          if (myInterests.has(interest.trim().toLowerCase())) score += 15;
        }
      }
      if (isOnlineTimestamp(userPresenceMap[u.id])) score += 10;
      return score;
    };

    return [...filtered].sort((a, b) => scoreUser(b) - scoreUser(a));
  }, [users, authUserId, blockedUserIds, sessionSentIds, currentUser.department, currentUser.faculty, currentUser.level, currentUser.interests, userPresenceMap]);

  // Trigger at-most-once 24h discovery inactivity reminder for idle accounts
  const checkedInactivityRef = useRef<string | null>(null);
  useEffect(() => {
    if (!authUserId || !auth.user?.created_at || loadingUsers) return;
    if (checkedInactivityRef.current === authUserId) return;
    checkedInactivityRef.current = authUserId;
    const ageMs = Date.now() - new Date(auth.user.created_at).getTime();
    if (ageMs >= 24 * 60 * 60 * 1000 && friends.length === 0) {
      checkDiscoveryInactivityReminder(authUserId)
        .then(() => loadNotifications())
        .catch(() => {});
    }
  }, [authUserId, auth.user?.created_at, loadingUsers, friends.length]);

  const addToast = useCallback((message: string, type: 'success' | 'info' | 'warning' = 'info') => {
    const id = 'toast_' + Date.now() + Math.random().toString(36).substring(2, 6);
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const openStoryById = useCallback(
    async (
      storyId: string,
      options?: {
        fallbackStory?: Story | null;
        initialInsightsOpen?: boolean;
        initialInsightsTab?: 'viewers' | 'reactions';
      }
    ): Promise<boolean> => {
      if (!storyId) return false;
      const res = await fetchStoryById(storyId, authUserId || undefined);
      const targetStory = res.status === 'ok' ? res.story : (options?.fallbackStory || null);

      if (!targetStory) {
        const reason = res.status === 'unavailable' ? res.reason : 'not_found';
        if (reason === 'restricted') {
          addToast(res.status === 'unavailable' && res.error ? res.error : 'You do not have permission to view this story.', 'warning');
        } else if (reason === 'error') {
          addToast('Could not load this story right now. Please try again.', 'warning');
        } else {
          addToast('This story has been deleted or is no longer available.', 'warning');
        }
        return false;
      }

      const group: UserStoryGroup = {
        user_id: targetStory.user_id,
        user_name: targetStory.user?.name || 'Student',
        user_avatar: targetStory.user?.avatar_url,
        has_unviewed: !targetStory.has_viewed,
        latest_timestamp: targetStory.created_at,
        stories: [targetStory],
      };

      setStoryModalState({
        isOpen: true,
        storyGroups: [group],
        initialGroupIndex: 0,
        initialStoryId: targetStory.id,
        initialInsightsOpen: Boolean(options?.initialInsightsOpen),
        initialInsightsTab: options?.initialInsightsTab || 'viewers',
      });
      safePushState({ isOverlay: true, type: 'storyViewer' }, '', window.location.pathname);
      return true;
    },
    [authUserId, addToast]
  );

  const openStoryByIdRef = useRef(openStoryById);
  openStoryByIdRef.current = openStoryById;

  const handledInitialStoryRef = useRef(false);
  useEffect(() => {
    if (!authUserId || auth.loading || handledInitialStoryRef.current) return;
    if (initialRoute.storyId) {
      handledInitialStoryRef.current = true;
      openStoryByIdRef.current(initialRoute.storyId, {
        initialInsightsOpen: Boolean(initialRoute.storyTab),
        initialInsightsTab: initialRoute.storyTab,
      });
    }
  }, [authUserId, auth.loading]);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Initial-load flags so background refreshes/realtime updates never flash skeletons over rendered data
  const hasLoadedPostsRef = useRef<boolean>(false);
  const hasLoadedUsersRef = useRef<boolean>(false);
  const hasLoadedConversationsRef = useRef<boolean>(false);
  const hasLoadedNotificationsRef = useRef<boolean>(false);
  const lastFocusSyncAtRef = useRef<number>(0);

  // Data Loading from Supabase (via server-authoritative feed route)
  const loadPosts = useCallback(async () => {
    if (!hasLoadedPostsRef.current) {
      setLoadingPosts(true);
    }
    try {
      const result = await fetchFeedPostsPage(authUserId || undefined, { limit: 100 });
      setPosts(result.posts);
      postIdsRef.current = new Set(result.posts.map((p) => p.id));
      pendingPostIdsRef.current = new Set();
      setPendingNewPostsCount(0);
      setHasMorePosts(result.hasMore);
      nextPostsCursorRef.current = result.nextCursor;
      hasLoadedPostsRef.current = true;
    } finally {
      setLoadingPosts(false);
    }
  }, [authUserId]);

  const applyPendingNewPosts = useCallback(async () => {
    await loadPosts();
  }, [loadPosts]);

  const loadMorePosts = useCallback(async () => {
    const cursor = nextPostsCursorRef.current;
    if (loadingMorePosts || !hasMorePosts || !cursor) return;
    setLoadingMorePosts(true);
    try {
      const result = await fetchFeedPostsPage(authUserId || undefined, {
        limit: 100,
        before: cursor,
      });
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const appended = result.posts.filter((p) => !seen.has(p.id));
        return [...prev, ...appended];
      });
      setHasMorePosts(result.hasMore);
      nextPostsCursorRef.current = result.nextCursor;
    } finally {
      setLoadingMorePosts(false);
    }
  }, [authUserId, loadingMorePosts, hasMorePosts]);

  const loadUsersAndFriends = useCallback(async () => {
    if (!authUserId) return;
    if (!hasLoadedUsersRef.current) {
      setLoadingUsers(true);
    }

    try {
      const [friendshipData, blockData] = await Promise.all([
        fetchUserFriendships(authUserId),
        fetchUserBlocks(authUserId),
      ]);

      const friendIdSet = new Set(friendshipData.friends.map((f) => f.id));
      const sentIdSet = new Set(friendshipData.outgoingRequests.map((r) => r.user.id));
      const receivedIdSet = new Set(friendshipData.incomingRequests.map((r) => r.user.id));
      const blockedSet = new Set(blockData.allBlockedIds);
      setBlockedUserIds(blockedSet);

      // Build exclusion list for Discover query: self, accepted friends, pending sent, pending received, and blocked
      const excludeIds = Array.from(
        new Set([
          authUserId,
          ...Array.from(friendIdSet),
          ...Array.from(sentIdSet),
          ...Array.from(receivedIdSet),
          ...Array.from(blockedSet),
        ])
      );

      discoverExcludeIdsRef.current = excludeIds;

      const discoverPage = await fetchDiscoverProfilesPage({
        currentUserId: authUserId,
        offset: 0,
        limit: 30,
        excludeIds,
      });

      const decoratedDiscoverStudents: User[] = discoverPage.users.map((s) => ({
        ...s,
        relationshipState: 'none',
      }));

      const decoratedFriends: User[] = friendshipData.friends.map((f) => ({
        ...f,
        relationshipState: 'friends',
      }));

      setFriends(decoratedFriends);
      setUsers([...decoratedFriends, ...decoratedDiscoverStudents]);
      setDiscoverHasMore(discoverPage.hasMore);
      setDiscoverTotalCount(discoverPage.totalCount);
      discoverNextOffsetRef.current = discoverPage.nextOffset;
      setFriendRequests([
        ...friendshipData.incomingRequests,
        ...friendshipData.outgoingRequests,
      ]);
      hasLoadedUsersRef.current = true;
    } finally {
      setLoadingUsers(false);
    }
  }, [authUserId]);

  const loadMoreDiscoverUsers = useCallback(async () => {
    if (!authUserId) return;
    const nextOffset = discoverNextOffsetRef.current;
    if (loadingMoreDiscover || !discoverHasMore || nextOffset === null) return;
    setLoadingMoreDiscover(true);
    try {
      const page = await fetchDiscoverProfilesPage({
        currentUserId: authUserId,
        offset: nextOffset,
        limit: 30,
        excludeIds: discoverExcludeIdsRef.current,
      });

      setUsers((prev) => {
        const seen = new Set(prev.map((u) => u.id));
        const appended: User[] = page.users
          .filter((u) => !seen.has(u.id))
          .map((u) => ({ ...u, relationshipState: 'none' }));
        return [...prev, ...appended];
      });
      setDiscoverHasMore(page.hasMore);
      if (page.totalCount > 0) setDiscoverTotalCount(page.totalCount);
      discoverNextOffsetRef.current = page.nextOffset;
    } finally {
      setLoadingMoreDiscover(false);
    }
  }, [authUserId, loadingMoreDiscover, discoverHasMore]);

  const loadConversations = useCallback(async () => {
    if (!authUserId) return;
    if (!hasLoadedConversationsRef.current) {
      setLoadingConversations(true);
    }
    try {
      const loaded = await fetchUserConversations(authUserId);
      setConversations(loaded);
      hasLoadedConversationsRef.current = true;
    } finally {
      setLoadingConversations(false);
    }
  }, [authUserId]);

  const loadNotifications = useCallback(async () => {
    if (!authUserId) return;
    if (!hasLoadedNotificationsRef.current) {
      setLoadingNotifications(true);
    }
    try {
      const loaded = await fetchUserNotifications(authUserId);
      setNotifications(loaded);
      hasLoadedNotificationsRef.current = true;
    } finally {
      setLoadingNotifications(false);
    }
  }, [authUserId]);

  const managedPagesInFlightRef = useRef<Promise<void> | null>(null);
  const hasLoadedManagedPagesRef = useRef(false);

  const loadManagedPages = useCallback(async () => {
    if (!authUserId) {
      setManagedPages((prev) => (prev.length === 0 ? prev : []));
      setActiveIdentity((prev) => (prev.type === 'personal' ? prev : { type: 'personal' }));
      hasLoadedManagedPagesRef.current = false;
      return;
    }
    if (managedPagesInFlightRef.current) {
      return managedPagesInFlightRef.current;
    }

    const run = (async () => {
      if (!hasLoadedManagedPagesRef.current) {
        setLoadingManagedPages(true);
      }
      try {
        const entries = await fetchManagedPages(authUserId);
        setManagedPages((prev) => {
          const prevSig = JSON.stringify(
            prev.map((e) => [
              e.page.id,
              e.page.name,
              e.page.avatar_url,
              e.page.isVerified,
              e.page.status,
              e.page.updated_at,
              e.role,
              e.unreadNotificationsCount || 0,
              e.unreadInboxCount || 0,
            ])
          );
          const nextSig = JSON.stringify(
            entries.map((e) => [
              e.page.id,
              e.page.name,
              e.page.avatar_url,
              e.page.isVerified,
              e.page.status,
              e.page.updated_at,
              e.role,
              e.unreadNotificationsCount || 0,
              e.unreadInboxCount || 0,
            ])
          );
          return prevSig === nextSig ? prev : entries;
        });

        // Re-validate persisted identity strictly against live active page_managers rows (fail closed)
        const savedPageId = safeStorage.getItem(`absu_active_identity_${authUserId}`);
        if (savedPageId && savedPageId !== 'personal') {
          const verification = await verifyUserManagesPage(savedPageId, authUserId);
          if (verification.manages && verification.page && verification.role) {
            const nextPage = verification.page;
            const nextRole = verification.role;
            setActiveIdentity((prev) => {
              if (
                prev.type === 'page' &&
                prev.pageId === nextPage.id &&
                prev.role === nextRole &&
                prev.page.name === nextPage.name &&
                prev.page.avatar_url === nextPage.avatar_url &&
                prev.page.cover_url === nextPage.cover_url &&
                prev.page.isVerified === nextPage.isVerified &&
                prev.page.status === nextPage.status &&
                prev.page.updated_at === nextPage.updated_at
              ) {
                return prev;
              }
              return {
                type: 'page',
                pageId: nextPage.id,
                role: nextRole,
                page: nextPage,
              };
            });
          } else {
            safeStorage.removeItem(`absu_active_identity_${authUserId}`);
            setActiveIdentity((prev) => (prev.type === 'personal' ? prev : { type: 'personal' }));
          }
        } else {
          setActiveIdentity((prev) => (prev.type === 'personal' ? prev : { type: 'personal' }));
        }
        hasLoadedManagedPagesRef.current = true;
      } catch {
        // Fail closed to personal identity on error
        setActiveIdentity((prev) => (prev.type === 'personal' ? prev : { type: 'personal' }));
      } finally {
        setLoadingManagedPages(false);
        managedPagesInFlightRef.current = null;
      }
    })();

    managedPagesInFlightRef.current = run;
    return run;
  }, [authUserId]);

  const loadActivePageNotifications = useCallback(
    async (explicitPageId?: string) => {
      const targetPageId =
        explicitPageId ||
        (activeIdentityRef.current.type === 'page' ? activeIdentityRef.current.pageId : '');
      if (!authUserId || !targetPageId) {
        setActivePageNotifications([]);
        return;
      }
      setLoadingPageNotifications(true);
      try {
        const items = await fetchPageNotifications(targetPageId, authUserId);
        // Only apply if this Page is still active
        if (
          activeIdentityRef.current.type === 'page' &&
          activeIdentityRef.current.pageId === targetPageId
        ) {
          setActivePageNotifications(items);
        }
      } finally {
        setLoadingPageNotifications(false);
      }
    },
    [authUserId]
  );

  useEffect(() => {
    if (activeIdentity.type === 'page') {
      loadActivePageNotifications(activeIdentity.pageId);
    } else {
      setActivePageNotifications([]);
    }
  }, [
    activeIdentity.type,
    activeIdentity.type === 'page' ? activeIdentity.pageId : null,
    loadActivePageNotifications,
  ]);

  const switchIdentity = useCallback(
    async (
      target: 'personal' | string,
      options?: { targetView?: ActiveView }
    ): Promise<boolean> => {
      if (!authUserId) return false;
      const switchSeq = ++identitySwitchSeqRef.current;

      // Clear identity-scoped selections before transitioning shells
      setSelectedConversationId(null);
      setSelectedPageInboxConvId(null);
      setSelectedPageTab(null);
      setSelectedPostId(null);
      setSelectedPostNavContext(null);
      setSearchOpenState(false);

      if (target === 'personal') {
        const nextIdentity: ActiveIdentity = { type: 'personal' };
        setActivePageNotifications([]);
        setActiveIdentity(nextIdentity);
        activeIdentityRef.current = nextIdentity;
        safeStorage.removeItem(`absu_active_identity_${authUserId}`);

        const nextView = resolveIdentitySwitchRoute(
          activeViewRef.current,
          nextIdentity,
          options?.targetView || null
        );
        setActiveView(nextView);
        if (['home', 'reels', 'friends', 'messages', 'alerts', 'more'].includes(nextView)) {
          setActiveTabState(nextView as MainNavTab);
        } else {
          setActiveTabState('home');
        }
        addToast('Switched back to your Personal Profile.', 'info');
        loadNotifications();
        return true;
      }

      const verification = await verifyUserManagesPage(target, authUserId);
      if (switchSeq !== identitySwitchSeqRef.current) {
        return false;
      }

      if (!verification.manages || !verification.page || !verification.role) {
        addToast(
          verification.page && verification.page.status !== 'active'
            ? 'This Page is disabled or unavailable.'
            : 'You do not have active manager permissions for this Page.',
          'warning'
        );
        const fallbackIdentity: ActiveIdentity = { type: 'personal' };
        setActivePageNotifications([]);
        setActiveIdentity(fallbackIdentity);
        activeIdentityRef.current = fallbackIdentity;
        safeStorage.removeItem(`absu_active_identity_${authUserId}`);
        return false;
      }

      const nextIdentity: ActiveIdentity = {
        type: 'page',
        pageId: verification.page.id,
        role: verification.role,
        page: verification.page,
      };
      setActivePageNotifications([]);
      setSelectedPageId(verification.page.id);
      setActiveIdentity(nextIdentity);
      activeIdentityRef.current = nextIdentity;
      safeStorage.setItem(`absu_active_identity_${authUserId}`, verification.page.id);

      const nextView = resolveIdentitySwitchRoute(
        activeViewRef.current,
        nextIdentity,
        options?.targetView || null
      );
      setActiveView(nextView);
      if (['home', 'reels'].includes(nextView)) {
        setActiveTabState(nextView as MainNavTab);
      } else {
        setActiveTabState('home');
      }

      addToast(`Switched to ${verification.page.name}`, 'success');
      void loadActivePageNotifications(verification.page.id);
      return true;
    },
    [authUserId, addToast, loadNotifications, loadActivePageNotifications]
  );

  // Initial fetch when authenticated user ID changes
  useEffect(() => {
    if (authUserId) {
      hasLoadedPostsRef.current = false;
      hasLoadedUsersRef.current = false;
      hasLoadedConversationsRef.current = false;
      hasLoadedNotificationsRef.current = false;
      loadPosts();
      loadUsersAndFriends();
      loadConversations();
      loadNotifications();
      loadManagedPages();
    } else {
      hasLoadedPostsRef.current = false;
      hasLoadedUsersRef.current = false;
      hasLoadedConversationsRef.current = false;
      hasLoadedNotificationsRef.current = false;
      nextPostsCursorRef.current = null;
      pendingPostIdsRef.current = new Set();
      setPendingNewPostsCount(0);
      setHasMorePosts(false);
      setPosts([]);
      setUsers([]);
      setFriendRequests([]);
      setConversations([]);
      setNotifications([]);
      setManagedPages([]);
      setActiveIdentity({ type: 'personal' });
      setLoadingPosts(false);
      setLoadingUsers(false);
      setLoadingConversations(false);
      setLoadingNotifications(false);
    }
  }, [authUserId, loadPosts, loadUsersAndFriends, loadConversations, loadNotifications, loadManagedPages]);

  // Refresh posts cleanly when a new user finishes onboarding/profile setup into the app
  const prevAuthViewRef = useRef(auth.authView);
  useEffect(() => {
    const prevView = prevAuthViewRef.current;
    prevAuthViewRef.current = auth.authView;
    if (authUserId && auth.authView === 'app' && prevView !== 'app') {
      loadPosts();
      loadUsersAndFriends();
    }
  }, [auth.authView, authUserId, loadPosts, loadUsersAndFriends]);

  // Realtime Supabase Channel Subscriptions with Scoped Channels & Buffered Feed Updates
  useEffect(() => {
    if (!authUserId) return;

    // 1. Posts table changes: buffer new inserts into a "New posts available" pill instead of reloading feed for all users
    const postChannel = supabase
      .channel(`public:posts:${authUserId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'posts' },
        (payload) => {
          const rec = payload.new as {
            id?: string;
            author_id?: string;
            visibility?: string;
          } | null;
          const res = collectNewPendingPostIds({
            currentPostIds: postIdsRef.current,
            pendingIds: pendingPostIdsRef.current,
            incomingPostId: rec?.id,
            incomingAuthorId: rec?.author_id,
            currentUserId: authUserId,
            visibility: rec?.visibility,
          });
          if (res.added) {
            pendingPostIdsRef.current = res.nextPendingIds;
            setPendingNewPostsCount(res.nextPendingIds.size);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'posts' },
        (payload) => {
          const oldRec = payload.old as { id?: string } | null;
          if (!oldRec?.id) return;
          const deletedId = oldRec.id;
          if (pendingPostIdsRef.current.has(deletedId)) {
            const nextPending = new Set(pendingPostIdsRef.current);
            nextPending.delete(deletedId);
            pendingPostIdsRef.current = nextPending;
            setPendingNewPostsCount(nextPending.size);
          }
          setPosts((prev) =>
            prev.some((p) => p.id === deletedId) ? prev.filter((p) => p.id !== deletedId) : prev
          );
        }
      )
      .subscribe();

    // Debounced conversation loader for rapid Realtime bursts (750ms reduces redundant heavy fetches)
    let convDebounceTimer: ReturnType<typeof setTimeout> | null = null;
    const triggerDebouncedConvLoad = () => {
      if (convDebounceTimer) clearTimeout(convDebounceTimer);
      convDebounceTimer = setTimeout(() => {
        loadConversations();
      }, 750);
    };

    // 2. Conversation members changes (authoritative read-receipt & multi-device sync, scoped to current user)
    // Note: Active open DM threads already subscribe directly to `messages` filtered by `conversation_id` inside `useChat.ts`.
    const cmChannel = supabase
      .channel(`public:conversation_members:${authUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversation_members',
          filter: `user_id=eq.${authUserId}`,
        },
        () => {
          triggerDebouncedConvLoad();
        }
      )
      .subscribe();

    // 3. Notifications table changes (scoped strictly to recipient_id; also keeps inbox previews live)
    const notifChannel = supabase
      .channel(`public:notifications:${authUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${authUserId}`,
        },
        (payload) => {
          const rec = (payload.new || payload.old) as any;
          const isPageScoped = Boolean(rec?.recipient_page_id);

          if (isPageScoped) {
            triggerDebouncedManagedPages();
            if (
              activeIdentityRef.current.type === 'page' &&
              rec.recipient_page_id === activeIdentityRef.current.pageId
            ) {
              if (payload.eventType === 'INSERT') {
                playNotificationChime();
                if (rec?.title || rec?.body) {
                  addToast(
                    `🔔 ${rec.title || activeIdentityRef.current.page.name}: ${rec.body || 'New Page update'}`,
                    'info'
                  );
                }
              }
              loadActivePageNotifications(rec.recipient_page_id);
            }
            return;
          }

          if (payload.eventType === 'INSERT') {
            playNotificationChime();
            if (rec?.title || rec?.body) {
              addToast(`🔔 ${rec.title || 'ABSU Connect'}: ${rec.body}`, 'info');
            }
          }

          const nType = String(rec?.type || '').toLowerCase();
          if (nType === 'message' || nType === 'page_message') {
            triggerDebouncedConvLoad();
          }

          loadNotifications();
        }
      )
      .subscribe();

    // 4. Scoped Pages realtime updates (filtered & gated to avoid global fan-out reloads)
    let pageRealtimeTimer: ReturnType<typeof setTimeout> | null = null;
    let managedPagesReloadTimer: ReturnType<typeof setTimeout> | null = null;
    const dispatchPageRealtime = (table: string, payload?: any) => {
      if (typeof window === 'undefined') return;
      if (pageRealtimeTimer) clearTimeout(pageRealtimeTimer);
      pageRealtimeTimer = setTimeout(() => {
        window.dispatchEvent(new CustomEvent('absu:page-realtime', { detail: { table, payload } }));
      }, 450);
    };
    const triggerDebouncedManagedPages = () => {
      if (managedPagesReloadTimer) clearTimeout(managedPagesReloadTimer);
      managedPagesReloadTimer = setTimeout(() => {
        loadManagedPages();
      }, 650);
    };

    const handleScopedPageEvent = (table: string, payload: any) => {
      const rec = (payload?.new || {}) as Record<string, any>;
      const oldRec = (payload?.old || {}) as Record<string, any>;
      const decision = shouldHandlePageRealtimeUpdate({
        table,
        recordPageId: rec.page_id ?? (table === 'pages' ? rec.id : null),
        oldRecordPageId: oldRec.page_id ?? (table === 'pages' ? oldRec.id : null),
        recordUserId: rec.user_id ?? null,
        oldRecordUserId: oldRec.user_id ?? null,
        managedPageIds: managedPageIdsRef.current,
        currentUserId: authUserId,
        activeView: activeViewRef.current,
        selectedPageId: selectedPageIdRef.current,
      });

      if (decision.dispatchUiEvent) {
        dispatchPageRealtime(table, payload);
      }
      if (decision.reloadManagedPages) {
        triggerDebouncedManagedPages();
      }
    };

    const pagesChannel = supabase
      .channel(`public:pages:${authUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pages' }, (payload) => {
        handleScopedPageEvent('pages', payload);
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'page_followers',
          filter: `user_id=eq.${authUserId}`,
        },
        (payload) => {
          handleScopedPageEvent('page_followers', payload);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'page_managers',
          filter: `user_id=eq.${authUserId}`,
        },
        (payload) => {
          handleScopedPageEvent('page_managers', payload);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'page_conversation_reads' },
        (payload) => {
          handleScopedPageEvent('page_conversation_reads', payload);
        }
      )
      .subscribe();

    // 5. Visibility and Window Focus Sync (throttled to 60s; relies on Realtime while active)
    const onWindowFocusOrVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (!shouldTriggerTimedSync(lastFocusSyncAtRef.current, now, 60_000)) return;
      lastFocusSyncAtRef.current = now;
      loadConversations();
      loadNotifications();
    };
    window.addEventListener('visibilitychange', onWindowFocusOrVisible);
    window.addEventListener('focus', onWindowFocusOrVisible);

    return () => {
      if (convDebounceTimer) clearTimeout(convDebounceTimer);
      if (pageRealtimeTimer) clearTimeout(pageRealtimeTimer);
      if (managedPagesReloadTimer) clearTimeout(managedPagesReloadTimer);
      supabase.removeChannel(postChannel);
      supabase.removeChannel(cmChannel);
      supabase.removeChannel(notifChannel);
      supabase.removeChannel(pagesChannel);
      window.removeEventListener('visibilitychange', onWindowFocusOrVisible);
      window.removeEventListener('focus', onWindowFocusOrVisible);
    };
  }, [
    authUserId,
    loadConversations,
    loadNotifications,
    loadManagedPages,
    loadActivePageNotifications,
  ]);

  // Tracking ref for deduplicating presence peer queries
  const lastPresenceFetchedKeyRef = useRef<string>('');

  // Presence Heartbeat: refresh every 120s while visible (60s write cooldown enforced in presenceService)
  useEffect(() => {
    if (!auth.user || auth.loading) {
      setUserPresenceMap({});
      return;
    }

    const userId = auth.user.id;
    updateMyPresence(userId);

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        updateMyPresence(userId);
      }
    }, 120_000);

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        updateMyPresence(userId);
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [auth.user?.id, auth.loading]);

  // Fetch initial presences for prioritized visible peers in bounded chunks (no global user_presence broadcast channel)
  useEffect(() => {
    if (!auth.user || auth.loading) return;

    const prioritizedIds = Array.from(
      new Set([
        ...conversations.map((c) => c.participant?.id),
        selectedUserId || undefined,
        ...friends.map((f) => f.id),
        ...users.map((u) => u.id),
      ])
    )
      .filter((id): id is string => Boolean(id))
      .slice(0, 240)
      .sort();

    const idsKey = prioritizedIds.join(',');
    if (prioritizedIds.length === 0 || idsKey === lastPresenceFetchedKeyRef.current) {
      return;
    }
    lastPresenceFetchedKeyRef.current = idsKey;

    fetchPresences(prioritizedIds).then((map) => {
      if (map && Object.keys(map).length > 0) {
        setUserPresenceMap((prev) => ({ ...prev, ...map }));
      }
    });
  }, [users, friends, conversations, selectedUserId, auth.user?.id, auth.loading]);

  // Lightweight bounded refresh every 90s ONLY while tab is visible and user is viewing social/messaging screens
  useEffect(() => {
    if (!auth.user || auth.loading) return;
    const isPresenceRelevantView =
      activeView === 'messages' ||
      activeView === 'conversation' ||
      activeView === 'friends' ||
      activeView === 'user-profile';
    if (!isPresenceRelevantView) return;

    const refreshBoundedPresence = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const peerIds = Array.from(
        new Set([
          ...conversations.map((c) => c.participant?.id),
          selectedUserId || undefined,
          ...friends.map((f) => f.id),
        ])
      )
        .filter((id): id is string => Boolean(id))
        .slice(0, 160);
      if (peerIds.length === 0) return;

      fetchPresences(peerIds).then((map) => {
        if (map && Object.keys(map).length > 0) {
          setUserPresenceMap((prev) => ({ ...prev, ...map }));
        }
      });
    };

    const timer = setInterval(refreshBoundedPresence, 90_000);
    return () => clearInterval(timer);
  }, [activeView, selectedUserId, friends, conversations, auth.user?.id, auth.loading]);

  // Post Actions (Connected to Real Backend)
  // Global Pull-to-Refresh across ABSU Connect
  const [isRefreshingScreen, setIsRefreshingScreen] = useState(false);
  const isRefreshingScreenRef = useRef(false);

  const refreshCurrentScreen = useCallback(async (): Promise<{ success: boolean; message: string }> => {
    if (isRefreshingScreenRef.current) {
      return { success: false, message: 'Refresh already in progress' };
    }
    isRefreshingScreenRef.current = true;
    setIsRefreshingScreen(true);
    const currentView = activeViewRef.current;
    try {
      if (currentView === 'home') {
        await Promise.all([loadPosts(), loadUsersAndFriends()]);
        return { success: true, message: 'Campus feed updated' };
      } else if (currentView === 'reels') {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('absu:refresh-reels'));
        }
        await loadPosts();
        return { success: true, message: 'Reels updated' };
      } else if (currentView === 'friends') {
        await loadUsersAndFriends();
        return { success: true, message: 'Friends & requests updated' };
      } else if (currentView === 'messages' || currentView === 'conversation') {
        await loadConversations();
        return { success: true, message: 'Messages refreshed' };
      } else if (currentView === 'alerts') {
        await loadNotifications();
        return { success: true, message: 'Notifications updated' };
      } else if (currentView === 'profile') {
        await Promise.all([refreshAuthProfileRef.current(), loadPosts()]);
        return { success: true, message: 'Profile updated' };
      } else if (currentView === 'user-profile') {
        await Promise.all([loadUsersAndFriends(), loadPosts()]);
        return { success: true, message: 'Student profile updated' };
      } else if (
        currentView === 'pages' ||
        currentView === 'page-profile' ||
        currentView === 'page-workspace' ||
        currentView === 'page-inbox' ||
        currentView === 'page-notifications' ||
        currentView === 'page-followers' ||
        currentView === 'page-settings'
      ) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('absu:page-realtime', { detail: { table: 'manual_refresh' } }));
        }
        await Promise.all([
          loadManagedPages(),
          loadPosts(),
          activeIdentityRef.current.type === 'page'
            ? loadActivePageNotifications(activeIdentityRef.current.pageId)
            : Promise.resolve(),
        ]);
        return { success: true, message: 'Pages updated' };
      } else {
        await Promise.all([loadPosts(), loadNotifications()]);
        return { success: true, message: 'Data refreshed' };
      }
    } catch (err: unknown) {
      console.warn('[PullToRefresh] Error refreshing data:', err);
      return { success: false, message: 'Failed to refresh data' };
    } finally {
      isRefreshingScreenRef.current = false;
      setIsRefreshingScreen(false);
    }
  }, [
    loadPosts,
    loadUsersAndFriends,
    loadConversations,
    loadNotifications,
    loadManagedPages,
    loadActivePageNotifications,
  ]);

  // Post Actions (Connected to Cloudinary `absu-connect/posts` & `absu-connect/pages/<pageId>/posts` + Real Supabase Backend)
  const createPost = async (
    content: string,
    category: PostCategory,
    audience: PostAudience,
    mediaFileOrUrl?: File | string | AttachedMediaItem | Array<File | string | AttachedMediaItem>,
    callbacks?: {
      onProgress?: (step: string) => void;
      onPercent?: (percent: number) => void;
      onError?: (error: string) => void;
      signal?: AbortSignal;
      pageId?: string;
    }
  ): Promise<boolean> => {
    if (!auth.user) {
      const msg = 'Please sign in to publish posts.';
      callbacks?.onError?.(msg);
      addToast(msg, 'warning');
      return false;
    }

    if (userRestriction) {
      const msg =
        userRestriction.status === 'suspended'
          ? `Your account is temporarily suspended${userRestriction.restrictionReason ? `: ${userRestriction.restrictionReason}` : ''}. Posting is restricted.`
          : `Your account is disabled${userRestriction.restrictionReason ? `: ${userRestriction.restrictionReason}` : ''}.`;
      callbacks?.onError?.(msg);
      addToast(msg, 'warning');
      return false;
    }

    if (callbacks?.signal?.aborted) {
      callbacks?.onError?.('Post publishing was cancelled.');
      return false;
    }

    const currentIdentity = activeIdentityRef.current;
    const targetPageId = currentIdentity.type === 'page' ? currentIdentity.pageId : undefined;
    let verifiedPageName: string | undefined;
    let verifiedPageDefaultVisibility: 'public' | 'followers' = 'public';

    if (targetPageId) {
      const mgrCheck = await verifyUserManagesPage(targetPageId, auth.user.id);
      if (!mgrCheck.manages || !mgrCheck.page || !mgrCheck.role) {
        const msg =
          mgrCheck.page && mgrCheck.page.status !== 'active'
            ? 'This Page is disabled or pending deletion and cannot publish posts.'
            : 'You do not have active permission to post as this Page.';
        callbacks?.onError?.(msg);
        addToast(msg, 'warning');
        return false;
      }

      const caps = getPageRoleCapabilities(mgrCheck.role);
      const pubRule = mgrCheck.page.publishing_permission || 'admins_editors';
      const allowedByPubRule =
        mgrCheck.role === 'owner' ||
        (pubRule === 'admins_only' && mgrCheck.role === 'admin') ||
        (pubRule === 'admins_editors' && caps.canPublishPosts);

      if (!caps.canPublishPosts || !allowedByPubRule) {
        const msg =
          pubRule === 'owner_only'
            ? 'Only the Page Owner can publish posts according to this Page’s Content settings.'
            : pubRule === 'admins_only'
            ? 'Only Owners and Admins can publish posts for this Page.'
            : 'Your Moderator role can moderate posts and comments, but cannot publish new posts.';
        callbacks?.onError?.(msg);
        addToast(msg, 'warning');
        return false;
      }

      const blockedWord = containsHiddenKeyword(content, mgrCheck.page.hidden_words);
      if (blockedWord) {
        const msg = `Post contains blocked keyword "${blockedWord}" configured in Page moderation settings.`;
        callbacks?.onError?.(msg);
        addToast(msg, 'warning');
        return false;
      }

      verifiedPageName = mgrCheck.page.name;
      verifiedPageDefaultVisibility =
        mgrCheck.page.default_post_visibility === 'followers' ? 'followers' : 'public';
    }

    const rawInputItems: Array<File | string | AttachedMediaItem> = Array.isArray(mediaFileOrUrl)
      ? mediaFileOrUrl
      : mediaFileOrUrl
      ? [mediaFileOrUrl]
      : [];

    if (targetPageId) {
      const classified = rawInputItems.map((rawItem) => {
        if (rawItem instanceof File) {
          const isVid =
            rawItem.type.startsWith('video/') ||
            Boolean(rawItem.name.match(/\.(mp4|webm|mov|m4v|ogg)$/i));
          return { isVideo: isVid };
        }
        if (rawItem && typeof rawItem === 'object') {
          const isVid =
            rawItem.type === 'video' ||
            Boolean(rawItem.file?.type?.startsWith('video/')) ||
            Boolean(rawItem.name?.match(/\.(mp4|webm|mov|m4v|ogg)$/i));
          return { isVideo: isVid };
        }
        return { isVideo: false };
      });
      const pageLimitCheck = validatePagePostAttachments(classified);
      if (!pageLimitCheck.valid) {
        const msg = pageLimitCheck.error || 'Invalid Page post attachments.';
        callbacks?.onError?.(msg);
        addToast(msg, 'warning');
        return false;
      }
    } else if (rawInputItems.length > 4) {
      const msg = 'You can attach up to 4 photos or videos per post.';
      callbacks?.onError?.(msg);
      addToast(msg, 'warning');
      return false;
    }

    const mediaList: PostMediaAttachment[] = [];
    const uploadedCloudinary: DeleteCloudinaryAssetInput[] = [];

    const rollbackCloudinary = async () => {
      if (uploadedCloudinary.length > 0) {
        await deleteCloudinaryAssets(uploadedCloudinary).catch(() => {});
      }
    };

    for (let i = 0; i < rawInputItems.length; i++) {
      if (callbacks?.signal?.aborted) {
        await rollbackCloudinary();
        const msg = 'Post publishing was cancelled.';
        callbacks?.onError?.(msg);
        return false;
      }

      const rawItem = rawInputItems[i];
      let fileToUpload: File | null = null;
      let attachedMeta: AttachedMediaItem | null = null;

      if (rawItem instanceof File) {
        fileToUpload = rawItem;
      } else if (typeof rawItem === 'string' && rawItem.trim()) {
        const trimmedUrl = rawItem.trim();
        try {
          callbacks?.onProgress?.(`Preparing photo (${i + 1}/${rawInputItems.length})...`);
          const resp = await fetch(trimmedUrl, { signal: callbacks?.signal });
          if (!resp.ok) {
            throw new Error(`Could not load selected campus preset image (${resp.status}).`);
          }
          const blob = await resp.blob();
          const ext = blob.type.includes('webp') ? 'webp' : blob.type.includes('png') ? 'png' : 'jpg';
          fileToUpload = new File([blob], `campus_photo_${i + 1}.${ext}`, {
            type: blob.type || 'image/webp',
            lastModified: Date.now(),
          });
        } catch (presetErr: unknown) {
          await rollbackCloudinary();
          const aborted = callbacks?.signal?.aborted || (presetErr instanceof DOMException && presetErr.name === 'AbortError');
          const msg = aborted
            ? 'Post publishing was cancelled.'
            : presetErr instanceof Error
            ? presetErr.message
            : 'Failed to prepare selected photo.';
          callbacks?.onError?.(msg);
          if (!aborted) addToast(`${msg} Post was not published.`, 'warning');
          return false;
        }
      } else if (rawItem && typeof rawItem === 'object') {
        attachedMeta = rawItem;
        if (rawItem.buffer && rawItem.name) {
          fileToUpload = new File([rawItem.buffer], rawItem.name, {
            type: rawItem.file?.type || (rawItem.type === 'video' ? 'video/mp4' : 'image/jpeg'),
            lastModified: Date.now(),
          });
        } else if (rawItem.file) {
          fileToUpload = rawItem.file;
        } else if (rawItem.previewUrl) {
          try {
            callbacks?.onProgress?.(`Preparing preset photo (${i + 1}/${rawInputItems.length})...`);
            const resp = await fetch(rawItem.previewUrl, { signal: callbacks?.signal });
            if (!resp.ok) throw new Error('Could not load selected preset photo.');
            const blob = await resp.blob();
            const ext = blob.type.includes('webp') ? 'webp' : blob.type.includes('png') ? 'png' : 'jpg';
            fileToUpload = new File([blob], `campus_photo_${i + 1}.${ext}`, {
              type: blob.type || 'image/webp',
              lastModified: Date.now(),
            });
          } catch (presetErr: unknown) {
            await rollbackCloudinary();
            const msg = presetErr instanceof Error ? presetErr.message : 'Failed to prepare selected photo.';
            callbacks?.onError?.(msg);
            return false;
          }
        }
      }

      if (!fileToUpload) continue;

      const isVideo =
        attachedMeta?.type === 'video' ||
        fileToUpload.type.startsWith('video/') ||
        Boolean(fileToUpload.name.match(/\.(mp4|webm|mov|m4v|ogg)$/i));

      let durationSeconds = attachedMeta?.videoSettings?.duration ?? attachedMeta?.duration;

      if (isVideo) {
        callbacks?.onProgress?.(`Checking video (${i + 1}/${rawInputItems.length})...`);
        const vidVal = await validatePostVideoFile(fileToUpload);
        if (!vidVal.valid) {
          await rollbackCloudinary();
          const msg = vidVal.error || 'Video must be 60 seconds or shorter and under 50 MB.';
          callbacks?.onError?.(msg);
          addToast(msg, 'warning');
          return false;
        }
        durationSeconds = vidVal.metadata?.duration ?? durationSeconds;
      } else {
        callbacks?.onProgress?.(`Optimizing photo (${i + 1}/${rawInputItems.length})...`);
        const compressed = await compressImageForUpload(fileToUpload, 2.0, 1920);
        fileToUpload = compressed.file;
      }

      const label = isVideo ? 'video' : 'photo';
      callbacks?.onProgress?.(`Uploading ${label} (${i + 1}/${rawInputItems.length})...`);

      // STRICT CLOUDINARY-ONLY PATH FOR PAGES (absu-connect/pages/<pageId>/posts)
      const cldRes = targetPageId
        ? await uploadPageMediaToCloudinary(
            fileToUpload,
            'page-post',
            targetPageId,
            {
              signal: callbacks?.signal,
              maxBytes: 50 * 1024 * 1024,
              onProgress: (status) => callbacks?.onProgress?.(`${status} (${i + 1}/${rawInputItems.length})`),
              onPercent: (itemPct) => {
                const overallPct = Math.min(95, Math.round(((i + itemPct / 100) / rawInputItems.length) * 90));
                callbacks?.onPercent?.(overallPct);
              },
            }
          )
        : await uploadMediaToCloudinary(fileToUpload, 'post', {
            signal: callbacks?.signal,
            maxBytes: 50 * 1024 * 1024,
            onProgress: (status) => callbacks?.onProgress?.(`${status} (${i + 1}/${rawInputItems.length})`),
            onPercent: (itemPct) => {
              const overallPct = Math.min(95, Math.round(((i + itemPct / 100) / rawInputItems.length) * 90));
              callbacks?.onPercent?.(overallPct);
            },
          });

      if (!cldRes.success || !cldRes.secure_url) {
        await rollbackCloudinary();
        const finalErr = cldRes.aborted
          ? 'Post publishing was cancelled.'
          : cldRes.error || `Failed to upload ${label} to Cloudinary.`;
        callbacks?.onError?.(finalErr);
        if (!cldRes.aborted) {
          addToast(`${finalErr} Post was not published.`, 'warning');
        }
        return false;
      }

      const publicId = cldRes.public_id || cldRes.asset_id;
      if (publicId) {
        uploadedCloudinary.push({
          public_id: publicId,
          resource_type: isVideo ? 'video' : 'image',
          entity_type: 'post',
        });
      }

      let thumbnailUrl: string | undefined = isVideo
        ? buildCloudinaryVideoPosterUrl(cldRes.secure_url, {
            timeOffset: attachedMeta?.videoSettings?.startTime ?? 0,
          }) || undefined
        : undefined;

      // Upload custom captured poster frame if user snapped a thumbnail inside VideoEditorModal
      if (isVideo && attachedMeta?.videoSettings?.posterDataUrl?.startsWith('data:image/')) {
        try {
          const posterResp = await fetch(attachedMeta.videoSettings.posterDataUrl);
          const posterBlob = await posterResp.blob();
          const posterFile = new File([posterBlob], `poster_${i + 1}.jpg`, {
            type: posterBlob.type || 'image/jpeg',
          });
          const posterCld = targetPageId
            ? await uploadPageMediaToCloudinary(posterFile, 'page-post', targetPageId, {
                signal: callbacks?.signal,
              })
            : await uploadMediaToCloudinary(posterFile, 'post', {
                signal: callbacks?.signal,
              });
          if (posterCld.success && posterCld.secure_url) {
            thumbnailUrl = posterCld.secure_url;
            if (posterCld.public_id) {
              uploadedCloudinary.push({
                public_id: posterCld.public_id,
                resource_type: 'image',
                entity_type: 'post',
              });
            }
          }
        } catch {
          // Non-blocking fallback to Cloudinary frame extraction URL
        }
      }

      const vs = attachedMeta?.videoSettings;
      mediaList.push({
        secure_url: cldRes.secure_url,
        asset_id: publicId || cldRes.secure_url,
        cloudinary_public_id: publicId,
        cloudinary_resource_type: isVideo ? 'video' : 'image',
        format: cldRes.format,
        bytes: cldRes.bytes,
        width: cldRes.width,
        height: cldRes.height,
        duration_seconds:
          typeof durationSeconds === 'number' && Number.isFinite(durationSeconds)
            ? durationSeconds
            : cldRes.duration,
        thumbnail_url: thumbnailUrl,
        trim_start: vs?.startTime,
        trim_end: vs?.endTime,
        is_muted: vs?.isMuted,
        aspect_ratio: vs?.aspectRatio,
        kind: isVideo ? 'video' : 'image',
        provider: 'cloudinary',
        position: i,
      });
    }

    if (callbacks?.signal?.aborted) {
      await rollbackCloudinary();
      callbacks?.onError?.('Post publishing was cancelled.');
      return false;
    }

    callbacks?.onProgress?.('Saving post...');
    callbacks?.onPercent?.(97);

    const visibility = targetPageId
      ? verifiedPageDefaultVisibility
      : audience === 'Friends Only'
      ? 'friends'
      : audience === 'Campus Only'
      ? 'campus'
      : 'public';

    const res = await createRealPost({
      authorId: auth.user.id,
      body: content,
      visibility,
      media: mediaList,
      pageId: targetPageId,
      authorAsPage: Boolean(targetPageId),
    });

    if (res.success && res.post) {
      callbacks?.onPercent?.(100);
      setPosts((prev) => [res.post!, ...prev]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('absu:post-created', { detail: { post: res.post } })
        );
      }
      addToast(
        verifiedPageName ? `Posted as ${verifiedPageName}!` : 'Post published to campus feed!',
        'success'
      );
      loadPosts();
      return true;
    } else {
      await rollbackCloudinary();
      const errMsg = res.error || 'Failed to publish post to database.';
      callbacks?.onError?.(errMsg);
      addToast(errMsg, 'warning');
      return false;
    }
  };

  const editPost = async (postId: string, newContent: string): Promise<boolean> => {
    if (!auth.user) return false;
    const res = await updateRealPost(postId, newContent);
    if (res.success) {
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, content: newContent.trim() } : p))
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('absu:post-updated', { detail: { postId, content: newContent.trim() } })
        );
      }
      addToast('Post updated.', 'success');
      return true;
    }
    addToast(res.error || 'Could not update post.', 'warning');
    return false;
  };

  const pinPagePost = async (pageId: string, postId: string | null): Promise<boolean> => {
    if (!auth.user) return false;
    const res = await pinPagePostService(pageId, postId);
    if (res.success) {
      setPosts((prev) =>
        prev.map((p) => {
          if (p.pageId === pageId) {
            return { ...p, isPinned: postId ? p.id === postId : false };
          }
          return p;
        })
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('absu:page-realtime', { detail: { table: 'pin_post', pageId, postId } })
        );
      }
      addToast(postId ? 'Post pinned to Page top.' : 'Post unpinned.', 'info');
      return true;
    }
    addToast(res.error || 'Failed to update pinned post.', 'warning');
    return false;
  };

  const toggleLike = async (postId: string) => {
    if (!auth.user) {
      addToast('Sign in to like posts.', 'warning');
      return;
    }

    let targetPost = posts.find((p) => p.id === postId);
    let wasLiked = targetPost?.isLiked ?? false;

    if (!targetPost) {
      const fetched = await fetchSinglePostById(postId, auth.user.id).catch(() => null);
      if (fetched?.status === 'ok' && fetched.post) {
        targetPost = fetched.post;
        wasLiked = fetched.post.isLiked;
      }
    }

    // Optimistic UI update for Home/Profile cached posts
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id === postId) {
          const isLiked = !p.isLiked;
          const likesCount = isLiked ? p.likesCount + 1 : Math.max(0, p.likesCount - 1);
          return { ...p, isLiked, likesCount };
        }
        return p;
      })
    );

    const res = await toggleRealPostReaction(postId, auth.user.id);
    if (!res.success) {
      addToast(res.error || 'Reaction could not be saved', 'warning');
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id === postId) {
            const isLiked = !p.isLiked;
            const likesCount = isLiked ? p.likesCount + 1 : Math.max(0, p.likesCount - 1);
            return { ...p, isLiked, likesCount };
          }
          return p;
        })
      );
    } else if (!wasLiked && res.isLiked && targetPost && targetPost.author.id !== auth.user.id) {
      const isPagePost = Boolean(
        targetPost.pageId ||
        targetPost.isPagePost ||
        targetPost.author.id === MR_ANONYMOUS_PAGE_ID ||
        targetPost.author.name?.toLowerCase() === 'mr anonymous'
      );

      // Only dispatch individual student notification if target is a real peer (not a campus community page)
      if (!isPagePost) {
        const targetIsVideo = isVideoPost(targetPost) || (await checkPostHasVideo(postId));
        const targetView = targetIsVideo ? 'reels' : 'post-detail';
        const deepUrl = `/?view=${targetView}&postId=${postId}`;
        createRealNotification({
          recipientId: targetPost.author.id,
          actorId: auth.user.id,
          type: 'like',
          entityType: 'post',
          entityId: postId,
          postId,
          body: targetIsVideo ? 'liked your reel.' : 'liked your post.',
          senderName: currentUser.name,
          url: deepUrl,
        }).catch(() => {});

        sendPrivacySafePush({
          recipientId: targetPost.author.id,
          type: 'like',
          senderName: currentUser.name,
          url: deepUrl,
        }).catch(() => {});
      }
    }
  };

  const savingPostIdsRef = useRef<Set<string>>(new Set());

  const toggleSave = async (postId: string, explicitWasSaved?: boolean): Promise<boolean> => {
    if (!auth.user) {
      addToast('Sign in to save posts.', 'warning');
      return false;
    }

    if (savingPostIdsRef.current.has(postId)) {
      return false;
    }

    const target = posts.find((p) => p.id === postId);
    const wasSaved = explicitWasSaved !== undefined ? explicitWasSaved : (target?.isSaved ?? false);
    const nextSaved = !wasSaved;

    savingPostIdsRef.current.add(postId);
    setPosts((prev) =>
      prev.map((post) => (post.id === postId ? { ...post, isSaved: nextSaved } : post))
    );

    try {
      const res = await toggleSavePostInDb(postId, auth.user.id, wasSaved);
      if (res.success) {
        setPosts((prev) =>
          prev.map((post) => (post.id === postId ? { ...post, isSaved: res.isSaved } : post))
        );
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('absu:saved-posts-changed', {
              detail: { postId, isSaved: res.isSaved },
            })
          );
        }
        addToast(
          res.isSaved ? 'Post saved' : 'Removed from saved posts',
          'info'
        );
        return true;
      }

      setPosts((prev) =>
        prev.map((post) => (post.id === postId ? { ...post, isSaved: wasSaved } : post))
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('absu:saved-posts-changed', {
            detail: { postId, isSaved: wasSaved },
          })
        );
      }
      addToast(res.error || 'Could not update saved post. Please try again.', 'warning');
      return false;
    } catch {
      setPosts((prev) =>
        prev.map((post) => (post.id === postId ? { ...post, isSaved: wasSaved } : post))
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('absu:saved-posts-changed', {
            detail: { postId, isSaved: wasSaved },
          })
        );
      }
      addToast('Could not update saved post. Please check your connection.', 'warning');
      return false;
    } finally {
      savingPostIdsRef.current.delete(postId);
    }
  };

  const addComment = async (postId: string, text: string, parentId?: string | null) => {
    if (!auth.user) {
      addToast('Sign in to comment.', 'warning');
      return;
    }

    const cachedTargetPost = posts.find((p) => p.id === postId);
    const targetPageIdForPost = cachedTargetPost?.pageId || null;

    if (targetPageIdForPost && activeIdentity.type !== 'page') {
      if (cachedTargetPost?.allowComments === false) {
        addToast('Comments are turned off for this Page.', 'warning');
        return;
      }
      try {
        const { data: pgRule } = await supabase
          .from('pages')
          .select('allow_comments, comment_permission, follower_interaction_mode, hidden_words')
          .eq('id', targetPageIdForPost)
          .maybeSingle();

        if (pgRule) {
          const perm =
            pgRule.comment_permission ||
            (pgRule.follower_interaction_mode === 'followers_only_comments'
              ? 'followers'
              : pgRule.allow_comments === false
              ? 'disabled'
              : 'everyone');
          if (perm === 'disabled' || pgRule.allow_comments === false) {
            addToast('Comments are disabled for this Page.', 'warning');
            return;
          }
          const matchedWord = containsHiddenKeyword(text, pgRule.hidden_words);
          if (matchedWord) {
            addToast(`Comment contains a keyword blocked by this Page ("${matchedWord}").`, 'warning');
            return;
          }
          const [{ data: restrictedRow }, { data: followRow }] = await Promise.all([
            supabase
              .from('page_restricted_users')
              .select('user_id')
              .eq('page_id', targetPageIdForPost)
              .eq('user_id', auth.user.id)
              .maybeSingle(),
            perm === 'followers'
              ? supabase
                  .from('page_followers')
                  .select('user_id')
                  .eq('page_id', targetPageIdForPost)
                  .eq('user_id', auth.user.id)
                  .maybeSingle()
              : Promise.resolve({ data: { user_id: auth.user.id } }),
          ]);
          if (restrictedRow) {
            addToast('You are restricted from commenting on this Page.', 'warning');
            return;
          }
          if (perm === 'followers' && !followRow) {
            addToast('Only followers can comment on posts from this Page.', 'warning');
            return;
          }
        }
      } catch {
        // Non-blocking fallback when optional columns aren't present
      }
    }

    const commentAsPageId = activeIdentity.type === 'page' ? activeIdentity.pageId : undefined;
    if (commentAsPageId && activeIdentity.type === 'page') {
      const matchedSelfWord = containsHiddenKeyword(text, activeIdentity.page.hidden_words);
      if (matchedSelfWord) {
        addToast(`Comment contains a blocked keyword ("${matchedSelfWord}").`, 'warning');
        return;
      }
    }

    const res = await createRealComment({
      postId,
      authorId: auth.user.id,
      body: text,
      parentId,
      authorAsPage: Boolean(commentAsPageId),
      authorPageId: commentAsPageId,
    });

    if (res.success && res.comment) {
      const createdComment = res.comment;

      setPosts((prev) =>
        prev.map((post) => {
          if (post.id === postId) {
            const nextCount = (post.commentsCount !== undefined ? post.commentsCount : post.comments.length) + 1;
            if (parentId) {
              return {
                ...post,
                commentsCount: nextCount,
                comments: post.comments.map((c) =>
                  c.id === parentId
                    ? { ...c, replies: [...(c.replies || []), createdComment] }
                    : c
                ),
              };
            }
            return {
              ...post,
              commentsCount: nextCount,
              comments: [...post.comments, createdComment],
            };
          }
          return post;
        })
      );
      addToast(parentId ? 'Reply published!' : 'Comment published!', 'success');

      // Dispatch privacy-safe notifications carrying exact post, comment, and parent comment IDs
      const cachedPost = posts.find((p) => p.id === postId);
      let postAuthorId: string | null = cachedPost?.author.id || null;
      let isPagePost = Boolean(
        cachedPost &&
          (cachedPost.pageId ||
            cachedPost.isPagePost ||
            cachedPost.author.id === MR_ANONYMOUS_PAGE_ID ||
            cachedPost.author.name?.toLowerCase() === 'mr anonymous')
      );

      // Resolve post metadata from Supabase if post wasn't in the cached feed slice
      if (!cachedPost) {
        try {
          const { data: postRow } = await supabase
            .from('posts')
            .select('author_id, page_id')
            .eq('id', postId)
            .maybeSingle();
          if (postRow) {
            postAuthorId = postRow.author_id || null;
            isPagePost = Boolean(postRow.page_id || postAuthorId === MR_ANONYMOUS_PAGE_ID);
          }
        } catch {}
      }

      // Resolve parent comment author when replying
      let parentAuthorId: string | null = null;
      if (parentId) {
        const findCommentAuthor = (list: typeof cachedPost extends undefined ? never : NonNullable<typeof cachedPost>['comments']): string | null => {
          for (const c of list) {
            if (c.id === parentId) return c.author.id;
            if (c.replies?.length) {
              const nested = findCommentAuthor(c.replies);
              if (nested) return nested;
            }
          }
          return null;
        };
        if (cachedPost?.comments?.length) {
          parentAuthorId = findCommentAuthor(cachedPost.comments);
        }
        if (!parentAuthorId) {
          try {
            const { data: parentRow } = await supabase
              .from('comments')
              .select('author_id')
              .eq('id', parentId)
              .maybeSingle();
            parentAuthorId = parentRow?.author_id || null;
          } catch {}
        }
      }

      const targetIsVideo = cachedPost
        ? isVideoPost(cachedPost)
        : await checkPostHasVideo(postId);

      const qs = new URLSearchParams({
        view: targetIsVideo ? 'reels' : 'post-detail',
        postId,
        commentId: createdComment.id,
        openComments: '1',
      });
      if (parentId) qs.set('parentCommentId', parentId);
      const deepUrl = `/?${qs.toString()}`;

      // 1. Notify parent comment author if replying to someone else's comment
      if (parentId && parentAuthorId && parentAuthorId !== auth.user.id && parentAuthorId !== MR_ANONYMOUS_PAGE_ID) {
        createRealNotification({
          recipientId: parentAuthorId,
          actorId: auth.user.id,
          type: 'comment',
          entityType: 'comment_reply',
          entityId: createdComment.id,
          postId,
          commentId: createdComment.id,
          parentCommentId: parentId,
          body: 'replied to your comment.',
          senderName: currentUser.name,
          url: deepUrl,
        }).catch(() => {});

        sendPrivacySafePush({
          recipientId: parentAuthorId,
          type: 'comment',
          senderName: currentUser.name,
          url: deepUrl,
        }).catch(() => {});
      }

      // 2. Notify post author if different from actor and parent comment author (and not a community page)
      if (
        postAuthorId &&
        postAuthorId !== auth.user.id &&
        postAuthorId !== parentAuthorId &&
        !isPagePost
      ) {
        const postNotifEntityType = parentId ? 'comment_reply' : 'comment';
        createRealNotification({
          recipientId: postAuthorId,
          actorId: auth.user.id,
          type: 'comment',
          entityType: postNotifEntityType,
          entityId: createdComment.id,
          postId,
          commentId: createdComment.id,
          parentCommentId: parentId || undefined,
          body: parentId
            ? targetIsVideo
              ? 'replied to a comment on your reel.'
              : 'replied to a comment on your post.'
            : targetIsVideo
            ? 'commented on your reel.'
            : 'commented on your post.',
          senderName: currentUser.name,
          url: deepUrl,
        }).catch(() => {});

        sendPrivacySafePush({
          recipientId: postAuthorId,
          type: 'comment',
          senderName: currentUser.name,
          url: deepUrl,
        }).catch(() => {});
      }
    } else {
      addToast(res.error || 'Failed to post comment to database.', 'warning');
    }
  };

  const deletePost = async (postId: string) => {
    if (!auth.user) return;
    const res = await deleteRealPost(postId, auth.user.id);
    if (res.success) {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('absu:post-deleted', { detail: { postId } }));
      }
      addToast('Post removed', 'info');
    } else {
      addToast(res.error || 'Failed to delete post from database.', 'warning');
    }
  };

  const hidePost = (postId: string) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    addToast('Post hidden from your feed', 'info');
  };

  const reportPost = async (postId: string, reason: string) => {
    if (!auth.user) {
      addToast('Sign in to report posts.', 'warning');
      return;
    }
    const res = await submitRealReport({
      reporterId: auth.user.id,
      targetId: postId,
      targetType: 'post',
      reason,
    });
    if (res.success) {
      addToast(`Report received: "${reason}". Thank you for keeping ABSU safe.`, 'warning');
    } else {
      addToast(res.error || 'Failed to submit report', 'warning');
    }
  };

  // User & Friend actions
  const updateCurrentUser = async (updated: Partial<User>) => {
    const mergedUser: User = { ...currentUser, ...updated };
    setCurrentUser(mergedUser);

    // Immediately keep author metadata in feed posts and comments synchronized
    if (auth.user?.id) {
      const uid = auth.user.id;
      setPosts((prev) =>
        prev.map((post) => {
          const isPersonalPost = !post.authorAsPage && post.author?.id === uid;
          const nextAuthor = isPersonalPost
            ? {
                ...post.author,
                name: mergedUser.name,
                avatar: mergedUser.avatar,
                department: mergedUser.department,
                faculty: mergedUser.faculty,
                level: mergedUser.level,
              }
            : post.author;

          const nextComments = Array.isArray(post.comments)
            ? post.comments.map((c) => ({
                ...c,
                author:
                  !c.authorAsPage && c.author?.id === uid
                    ? {
                        ...c.author,
                        name: mergedUser.name,
                        avatar: mergedUser.avatar,
                        department: mergedUser.department,
                        level: mergedUser.level,
                      }
                    : c.author,
              }))
            : post.comments;

          return isPersonalPost || nextComments !== post.comments
            ? { ...post, author: nextAuthor, comments: nextComments }
            : post;
        })
      );

      const { calculateProfileCompletion } = await import('../lib/profileCompletion.ts');
      const completionCheck = calculateProfileCompletion(mergedUser, { allowBlobPreview: false });

      if (completionCheck.isBasicComplete) {
        safeStorage.setItem(`absu_onboarding_${uid}`, 'completed');
        safeStorage.setItem(`absu_user_onboarded_${uid}`, 'true');
      }

      try {
        const metaPayload: Record<string, unknown> = {
          full_name: mergedUser.name,
          name: mergedUser.name,
          department: mergedUser.department,
          faculty: mergedUser.faculty,
          level: mergedUser.level,
          campus: mergedUser.campus,
          bio: mergedUser.bio,
          interests: mergedUser.interests,
          avatar_url: mergedUser.avatar,
          cover_url: mergedUser.coverUrl || '',
          cover_asset_id: mergedUser.coverAssetId || '',
          hometown: mergedUser.hometown || '',
          birthday: mergedUser.birthday || '',
          birthday_visibility: mergedUser.birthdayVisibility || 'friends',
          occupation: mergedUser.occupation || '',
          workplace: mergedUser.workplace || '',
          work_description: mergedUser.workDescription || '',
          website: mergedUser.website || '',
          social_links: mergedUser.socialLinks || {},
          basic_profile_completed: completionCheck.isBasicComplete,
        };
        if (completionCheck.isBasicComplete) {
          metaPayload.onboarding_completed = true;
          metaPayload.onboarding_stage = 'completed';
        }
        await supabase.auth.updateUser({ data: metaPayload });
      } catch {
        // Non-fatal metadata sync
      }

      const res = await saveProfileToSupabase(uid, {
        fullName: updated.name,
        department: updated.department,
        faculty: updated.faculty,
        level: updated.level,
        campus: updated.campus,
        bio: updated.bio,
        interests: updated.interests,
        avatarUrl: updated.avatar,
        avatarAssetId: updated.avatarAssetId,
        coverUrl: updated.coverUrl,
        coverAssetId: updated.coverAssetId,
        hometown: updated.hometown,
        birthday: updated.birthday,
        birthdayVisibility: updated.birthdayVisibility,
        occupation: updated.occupation,
        workplace: updated.workplace,
        workDescription: updated.workDescription,
        website: updated.website,
        socialLinks: updated.socialLinks,
        basicProfileCompleted: completionCheck.isBasicComplete,
        onboardingStage: completionCheck.isBasicComplete ? 'completed' : undefined,
      });
      if (res.success) {
        addToast('Profile updated in Supabase', 'success');
        await auth.refreshProfile();
      } else {
        addToast(res.error || 'Failed to update profile.', 'warning');
      }
    }
  };

  const sendFriendRequest = async (userId: string, userPreview?: User) => {
    if (!auth.user) {
      addToast('Sign in to send friend requests.', 'warning');
      return;
    }
    if (inFlightFriendRequests.has(userId)) return;

    setInFlightFriendRequests((prev) => new Set(prev).add(userId));
    try {
      const targetUser = users.find((u) => u.id === userId) || userPreview;
      const res = await sendRealFriendRequest(auth.user.id, userId);

      if (res.success) {
        // Create real database notification
        createRealNotification({
          recipientId: userId,
          actorId: auth.user.id,
          type: 'friend_request',
          entityType: 'friend_request',
          entityId: res.friendshipId,
        }).catch(() => {});

        // Trigger real privacy-safe push notification
        sendPrivacySafePush({
          recipientId: userId,
          type: 'friend_request',
          senderName: currentUser.name,
          url: '/?view=friends',
        }).catch(() => {});

        setSessionSentIds((prev) => new Set(prev).add(userId));
        setUsers((prev) => {
          const exists = prev.some((u) => u.id === userId);
          if (exists) {
            return prev.map((u) => (u.id === userId ? { ...u, relationshipState: 'request_sent' } : u));
          }
          if (targetUser) {
            return [...prev, { ...targetUser, relationshipState: 'request_sent' }];
          }
          return prev;
        });
        if (targetUser) {
          const newReq: FriendRequest = {
            id: res.friendshipId || ('req_' + Date.now()),
            user: { ...targetUser, relationshipState: 'request_sent' },
            createdAt: 'Just now',
            mutualCount: 0,
            type: 'sent',
          };
          setFriendRequests((prev) => [newReq, ...prev]);
        }
        addToast(`Friend request sent to ${targetUser?.name || 'student'}`, 'success');
      } else {
        addToast(res.error || 'Failed to send friend request.', 'warning');
      }
    } finally {
      setInFlightFriendRequests((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    }
  };

  const blockUser = async (userId: string): Promise<boolean> => {
    if (!auth.user) {
      addToast('Please sign in first', 'warning');
      return false;
    }
    const res = await blockRealUser({ blockerId: auth.user.id, blockedId: userId });
    if (res.success) {
      setBlockedUserIds((prev) => new Set(prev).add(userId));
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      setFriends((prev) => prev.filter((u) => u.id !== userId));
      const targetConv = conversations.find((c) => c.participant.id === userId);
      if (targetConv) {
        hideConversationForUser(auth.user.id, targetConv.id);
        setConversations((prev) => prev.filter((c) => c.id !== targetConv.id));
      }
      addToast('User blocked', 'info');
      return true;
    } else {
      addToast(res.error || 'Failed to block user', 'warning');
      return false;
    }
  };

  const unblockUser = async (userId: string): Promise<boolean> => {
    if (!auth.user) return false;
    const res = await unblockRealUser({ blockerId: auth.user.id, blockedId: userId });
    if (res.success) {
      setBlockedUserIds((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
      addToast('User unblocked', 'info');
      loadUsersAndFriends();
      return true;
    } else {
      addToast(res.error || 'Failed to unblock user', 'warning');
      return false;
    }
  };

  const toggleMuteConversation = (convId: string) => {
    if (!auth.user) return;
    const isMuted = toggleMuteConversationForUser(auth.user.id, convId);
    setMutedConvIds(getMutedConversationIds(auth.user.id));
    addToast(isMuted ? 'Conversation muted' : 'Conversation unmuted', 'info');
  };

  const isConversationMuted = (convId: string): boolean => {
    return mutedConvIds.has(convId);
  };

  const deleteConversationForMe = async (convId: string) => {
    if (!auth.user) return;
    hideConversationForUser(auth.user.id, convId);
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    if (selectedConversationId === convId) {
      setSelectedConversationId(null);
      navigateTo('messages');
    }
    addToast('Conversation deleted for you', 'info');
  };

  const markConversationUnread = (convId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, unreadCount: Math.max(c.unreadCount, 1) } : c))
    );
    addToast('Marked as unread', 'info');
  };

  const cancelFriendRequest = async (userId: string) => {
    const req = friendRequests.find((r) => r.user.id === userId && r.type === 'sent');
    if (req) {
      await declineOrCancelFriendRequest(req.id);
    }
    setSessionSentIds((prev) => {
      const next = new Set(prev);
      next.delete(userId);
      return next;
    });
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, relationshipState: 'none' } : u))
    );
    setFriendRequests((prev) => prev.filter((r) => r.user.id !== userId));
    addToast('Friend request cancelled', 'info');
  };

  const acceptFriendRequest = async (requestId: string) => {
    const req = friendRequests.find((r) => r.id === requestId);
    if (!req || !auth.user) return;

    const res = await acceptRealFriendRequest(requestId);
    if (res.success) {
      // Create real database notification
      createRealNotification({
        recipientId: req.user.id,
        actorId: auth.user.id,
        type: 'friend_accept',
        entityType: 'friend_accepted',
        entityId: requestId,
      }).catch(() => {});

      // Trigger real privacy-safe push notification to requester
      sendPrivacySafePush({
        recipientId: req.user.id,
        type: 'friend_accept',
        senderName: currentUser.name,
        url: `/?view=user-profile&userId=${auth.user?.id}`,
      }).catch(() => {});

      setUsers((prev) =>
        prev.map((u) => (u.id === req.user.id ? { ...u, relationshipState: 'friends' } : u))
      );
      setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
      addToast(`Connected with ${req.user.name} as friends!`, 'success');
      loadUsersAndFriends();
    } else {
      addToast(res.error || 'Failed to accept friend request.', 'warning');
    }
  };

  const declineFriendRequest = async (requestId: string) => {
    const req = friendRequests.find((r) => r.id === requestId);
    if (!req) return;

    await declineOrCancelFriendRequest(requestId);
    setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
    setUsers((prev) =>
      prev.map((u) => (u.id === req.user.id ? { ...u, relationshipState: 'none' } : u))
    );
    addToast('Friend request declined', 'info');
  };

  const removeFriend = async (userId: string) => {
    if (!auth.user) return;
    await removeRealFriend(auth.user.id, userId);
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, relationshipState: 'none' } : u))
    );
    addToast('Friend removed', 'info');
  };

  // Messaging actions
  const sendMessage = async (convId: string, text?: string, files?: File[]): Promise<boolean> => {
    const trimmed = (text || '').trim();
    if (!trimmed && (!files || files.length === 0)) return false;
    if (!auth.user) {
      addToast('Please sign in to send messages.', 'warning');
      return false;
    }

    if (files && files.length > 0) {
      addToast(`Uploading ${files.length} attachment${files.length > 1 ? 's' : ''}...`, 'info');
    }

    const res = await sendRealMessage({
      conversationId: convId,
      senderId: auth.user.id,
      text: trimmed,
      files,
      senderName: currentUser.name,
    });

    if (res.success && res.message) {
      const newMsg = res.message;

      // Note: createOrUpdateConversationNotification and Android push dispatch
      // are executed authoritatively inside sendRealMessage, ensuring exactly one push dispatch per message.
      const targetConv = conversations.find((c) => c.id === convId);
      if (targetConv?.participant?.id && targetConv.participant.id !== auth.user.id) {
        sendPrivacySafePush({
          recipientId: targetConv.participant.id,
          type: 'message',
          senderName: currentUser.name,
          url: `/?view=conversation&convId=${convId}`,
        }).catch(() => {});
      }

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id === convId) {
            const previewText = newMsg.text || (newMsg.attachments?.length ? '📎 Attachment' : 'Message');
            return {
              ...c,
              lastMessage: previewText,
              lastMessageTime: 'Just now',
              messages: [...c.messages, newMsg],
            };
          }
          return c;
        })
      );
      return true;
    } else {
      addToast(res.error || 'Failed to deliver message.', 'warning');
      return false;
    }
  };

  const startConversationWithUser = async (user: User) => {
    if (!auth.user) {
      addToast('Sign in to message students.', 'warning');
      return;
    }

    const res = await getOrCreateDirectConversation(auth.user.id, user);
    if (res.success && res.conversation) {
      const conv = res.conversation;
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conv.id);
        return exists ? prev : [conv, ...prev];
      });
      setSelectedConversationId(conv.id);
      navigateTo('conversation', { convId: conv.id });
    } else {
      addToast(res.error || 'Failed to open conversation.', 'warning');
    }
  };

  // Notifications actions
  const markNotificationAsRead = async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    await markRealNotificationAsRead(id);
  };

  const markAllNotificationsAsRead = async () => {
    if (!auth.user) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await markAllRealNotificationsAsRead(auth.user.id);
    addToast('All notifications marked as read', 'info');
  };

  const markPageNotificationAsRead = useCallback(async (id: string) => {
    setActivePageNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    await markRealNotificationAsRead(id);
    loadManagedPages();
  }, [loadManagedPages]);

  const markAllPageNotificationsRead = useCallback(async () => {
    if (!auth.user || activeIdentityRef.current.type !== 'page') return;
    const pid = activeIdentityRef.current.pageId;
    setActivePageNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await markAllPageNotificationsReadService(pid, auth.user.id);
    addToast('Page notifications marked as read', 'info');
    loadManagedPages();
  }, [auth.user, addToast, loadManagedPages]);

  // Derived values
  const unreadNotificationsCount = calculateUnreadCount(notifications);
  const unreadMessagesCount = conversations.reduce((acc, c) => acc + c.unreadCount, 0);
  const activeManagedEntry =
    activeIdentity.type === 'page'
      ? managedPages.find((e) => e.page.id === activeIdentity.pageId)
      : undefined;
  const activePageInboxUnreadCount = activeManagedEntry?.unreadInboxCount ?? 0;
  const activePageNotifsUnreadCount =
    activeIdentity.type === 'page'
      ? activePageNotifications.length > 0
        ? activePageNotifications.filter((n) => !n.isRead).length
        : activeManagedEntry?.unreadNotificationsCount ?? 0
      : 0;

  const selectedUser = selectedUserId
    ? (users.find((u) => u.id === selectedUserId) ||
       (currentUser.id === selectedUserId ? currentUser : null) ||
       posts.find((p) => p.author.id === selectedUserId)?.author ||
       conversations.find((c) => c.participant?.id === selectedUserId)?.participant ||
       null)
    : null;

  // Auto-fetch profile for selected user if not yet in users state
  useEffect(() => {
    if (!selectedUserId || selectedUserId === currentUser.id) return;
    if (!users.some((u) => u.id === selectedUserId)) {
      fetchProfileById(selectedUserId).then((prof) => {
        if (prof) {
          setUsers((prev) => {
            if (prev.some((u) => u.id === prof.id)) return prev;
            return [...prev, prof];
          });
        }
      });
    }
  }, [selectedUserId, currentUser.id, users]);

  const selectedConversation = selectedConversationId
    ? (conversations.find((c) => c.id === selectedConversationId) || null)
    : null;

  // Hydrate deep-linked conversation if not present in the top-30 inbox slice
  const attemptedConvHydrationRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!authUserId || !selectedConversationId) return;
    if (conversations.some((c) => c.id === selectedConversationId)) return;
    if (attemptedConvHydrationRef.current.has(selectedConversationId)) return;

    attemptedConvHydrationRef.current.add(selectedConversationId);
    let cancelled = false;

    fetchConversationById(selectedConversationId, authUserId).then((conv) => {
      if (cancelled || !conv) return;
      setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    });

    return () => {
      cancelled = true;
    };
  }, [authUserId, selectedConversationId, conversations]);

  const markConversationRead = useCallback(
    async (convId: string) => {
      if (!convId || !auth.user) return;

      let participantId: string | undefined;

      // 1. Immediately update conversation unread count in React state safely without recreating array if already 0
      setConversations((prev) => {
        let changed = false;
        const next = prev.map((c) => {
          if (c.id === convId) {
            participantId = c.participant?.id;
            if (c.unreadCount > 0) {
              changed = true;
              return { ...c, unreadCount: 0 };
            }
          }
          return c;
        });
        return changed ? next : prev;
      });

      // 2. Immediately mark all associated message notifications as read in React state
      setNotifications((prev) => {
        let notifChanged = false;
        const next = prev.map((n) => {
          const isRelatedMessageAlert =
            !n.isRead &&
            n.type === 'message' &&
            ((n.conversationId && n.conversationId === convId) ||
              (participantId && n.actor?.id === participantId));
          if (isRelatedMessageAlert) {
            notifChanged = true;
            return { ...n, isRead: true };
          }
          return n;
        });
        return notifChanged ? next : prev;
      });

      // 3. Update Supabase database and server resolution route
      await markConversationAsRead(convId, auth.user.id, participantId);
    },
    [auth.user?.id]
  );

  const isUserOnline = useCallback(
    (userId: string): boolean => {
      if (!userId) return false;
      return isOnlineTimestamp(userPresenceMap[userId]);
    },
    [userPresenceMap]
  );

  return (
    <AppContext.Provider
      value={{
        theme,
        resolvedTheme,
        setTheme,
        toggleTheme,
        activeTab,
        activeView,
        setActiveTab,
        navigateTo,
        goBack,
        activeIdentity,
        managedPages,
        loadingManagedPages,
        refreshManagedPages: loadManagedPages,
        switchIdentity,
        selectedPageId,
        selectedPageTab,
        setSelectedPageTab,
        selectedPageInboxConvId,
        setSelectedPageInboxConvId,
        activePageNotifications,
        loadingPageNotifications,
        refreshPageNotifications: loadActivePageNotifications,
        markPageNotificationAsRead,
        markAllPageNotificationsRead,
        activePageInboxUnreadCount,
        activePageNotifsUnreadCount,
        createPageModalOpen,
        setCreatePageModalOpen,
        currentUser,
        updateCurrentUser,
        selectedUserId,
        selectedUser,
        selectedCommunityId,
        setSelectedCommunityId,
        selectedEventId,
        setSelectedEventId,
        selectedPostId,
        selectedPostNavContext,
        posts,
        loadingPosts,
        loadingMorePosts,
        hasMorePosts,
        loadMorePosts,
        refreshPosts: loadPosts,
        pendingNewPostsCount,
        applyPendingNewPosts,
        feedFilter,
        setFeedFilter,
        createPost,
        editPost,
        pinPagePost,
        toggleLike,
        toggleSave,
        addComment,
        deletePost,
        hidePost,
        reportPost,
        users,
        friends,
        discoverUsers,
        discoverHasMore,
        loadingMoreDiscover,
        discoverTotalCount,
        loadMoreDiscoverUsers,
        loadingUsers,
        friendRequests,
        friendTab,
        setFriendTab,
        sendFriendRequest,
        cancelFriendRequest,
        acceptFriendRequest,
        declineFriendRequest,
        removeFriend,
        refreshFriends: loadUsersAndFriends,
        // Moderation & Blocks
        blockedUserIds,
        blockUser,
        unblockUser,
        // Conversations
        conversations,
        loadingConversations,
        selectedConversationId,
        selectedConversation,
        sendMessage,
        startConversationWithUser,
        refreshConversations: loadConversations,
        markConversationRead,
        markConversationUnread,
        toggleMuteConversation,
        isConversationMuted,
        deleteConversationForMe,
        userPresenceMap,
        isUserOnline,
        notifications,
        loadingNotifications,
        refreshNotifications: loadNotifications,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        unreadNotificationsCount,
        unreadMessagesCount,
        notificationPromptOpen,
        setNotificationPromptOpen,
        openNotificationPrompt,
        createPostModalOpen,
        setCreatePostModalOpen,
        openCreatePostWithMedia,
        initialPostMedia,
        clearInitialPostMedia,
        editProfileModalOpen,
        setEditProfileModalOpen,
        searchOpen,
        setSearchOpen,
        imageLightboxUrl,
        setImageLightboxUrl,
        storyModalState,
        openStoryGroups,
        openStoryById,
        closeStoryModal,
        toasts,
        addToast,
        removeToast,
        isRefreshingScreen,
        refreshCurrentScreen,
        // Super Admin & Platform Control
        isSuperAdmin,
        adminDbSynced,
        adminViewOpen,
        openAdminDashboard,
        closeAdminDashboard,
        platformBanner,
        userRestriction,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
