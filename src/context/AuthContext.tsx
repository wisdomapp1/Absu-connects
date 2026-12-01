import React, { createContext, useContext, useState, useEffect } from 'react';
import type { User as SupabaseAuthUser, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured, getSupabaseConfigError } from '../lib/supabase.ts';
import {
  fetchProfileById,
  saveProfileToSupabase,
} from '../lib/profileService.ts';
import {
  calculateProfileCompletion,
  evaluateProfileOnboardingStatus,
} from '../lib/profileCompletion.ts';
import { safeStorage, safeReplaceState } from '../utils/safeStorage.ts';
import type { User } from '../types/index.ts';
import { unregisterAllPushChannels } from '../lib/nativePushService.ts';

export type AuthView =
  | 'signin'
  | 'signup'
  | 'forgot-password'
  | 'reset-password'
  | 'profile-setup'
  | 'app';

export type OnboardingStage = 'basic' | 'optional' | 'completed';

export interface SaveProfileUpdates {
  fullName?: string;
  username?: string;
  department?: string;
  faculty?: string;
  level?: string;
  campus?: string;
  bio?: string;
  interests?: string[];
  avatarUrl?: string;
  avatarAssetId?: string;
  coverUrl?: string;
  coverAssetId?: string;
}

export interface AuthContextType {
  user: SupabaseAuthUser | null;
  session: Session | null;
  profile: (User & { onboardingCompleted: boolean }) | null;
  loading: boolean;
  authView: AuthView;
  onboardingStage: OnboardingStage;
  requiresMandatoryProfileSetup: boolean;
  isLegacyIncompleteProfile: boolean;
  isConfigured: boolean;
  configError: string | null;
  setAuthView: (view: AuthView) => void;
  signUp: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<{ success: boolean; error?: string; requireEmailConfirmation?: boolean }>;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  resetPasswordForEmail: (email: string) => Promise<{ success: boolean; error?: string }>;
  updateUserPassword: (password: string) => Promise<{ success: boolean; error?: string }>;
  saveProfile: (
    updates: SaveProfileUpdates,
    options?: { nextStage?: OnboardingStage }
  ) => Promise<{ success: boolean; error?: string }>;
  deferOptionalProfileEnhancement: () => Promise<void>;
  skipOnboarding: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<SupabaseAuthUser | null>(null);
  const [profile, setProfile] = useState<(User & { onboardingCompleted: boolean }) | null>(null);
  const [onboardingStage, setOnboardingStage] = useState<OnboardingStage>('completed');
  const [requiresMandatoryProfileSetup, setRequiresMandatoryProfileSetup] = useState<boolean>(false);
  const [isLegacyIncompleteProfile, setIsLegacyIncompleteProfile] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [authView, setAuthViewState] = useState<AuthView>(() => {
    if (typeof window !== 'undefined') {
      const search = window.location.search;
      const hash = window.location.hash;
      const params = new URLSearchParams(search);
      const viewParam = params.get('view');
      if (hash.includes('type=recovery') || search.includes('type=recovery')) {
        return 'reset-password';
      }
      if (
        viewParam === 'signup' ||
        viewParam === 'forgot-password' ||
        viewParam === 'reset-password' ||
        viewParam === 'profile-setup'
      ) {
        return viewParam as AuthView;
      }
    }
    return 'signin';
  });

  const isConfigured = isSupabaseConfigured();
  const configError = getSupabaseConfigError();

  // Guards to prevent duplicate profile fetches, UI churn, and unintended logouts
  const loadedProfileUserIdRef = React.useRef<string | null>(null);
  const profileFetchPromiseRef = React.useRef<{
    userId: string;
    promise: Promise<void>;
  } | null>(null);
  const activeSessionRef = React.useRef<Session | null>(null);
  const requiresMandatorySetupRef = React.useRef<boolean>(false);
  const explicitSignOutRef = React.useRef<boolean>(false);
  const authTransitionRef = React.useRef<boolean>(false);
  const signOutRecoveryPromiseRef = React.useRef<Promise<boolean> | null>(null);

  const hasRecentExplicitSignOut = React.useCallback((): boolean => {
    if (explicitSignOutRef.current) return true;
    try {
      const raw = safeStorage.getItem('absu_explicit_signout_ts');
      if (!raw) return false;
      const ts = Number(raw);
      return Number.isFinite(ts) && Date.now() - ts < 15_000;
    } catch {
      return false;
    }
  }, []);

  const updateUserStable = React.useCallback((nextUser: SupabaseAuthUser | null) => {
    setUser((prev) => {
      if (prev === nextUser) return prev;
      if (!prev || !nextUser) return nextUser;
      if (
        prev.id === nextUser.id &&
        prev.email === nextUser.email &&
        prev.updated_at === nextUser.updated_at
      ) {
        return prev;
      }
      return nextUser;
    });
  }, []);

  const updateSessionStable = React.useCallback((nextSession: Session | null) => {
    activeSessionRef.current = nextSession;
    setSession((prev) => {
      if (prev === nextSession) return prev;
      if (!prev || !nextSession) return nextSession;
      if (
        prev.access_token === nextSession.access_token &&
        prev.user?.id === nextSession.user?.id
      ) {
        return prev;
      }
      return nextSession;
    });
  }, []);

  const setAuthView = React.useCallback((view: AuthView) => {
    const guardedView: AuthView =
      view === 'app' && requiresMandatorySetupRef.current ? 'profile-setup' : view;
    setAuthViewState((prev) => (prev === guardedView ? prev : guardedView));
    // Update URL query view without page reload only when needed
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        const currentViewParam = url.searchParams.get('view');
        const nextViewParam = guardedView === 'app' ? null : guardedView;
        if (currentViewParam !== nextViewParam) {
          if (nextViewParam === null) {
            url.searchParams.delete('view');
          } else {
            url.searchParams.set('view', nextViewParam);
          }
          safeReplaceState({}, '', url.toString());
        }
      } catch {}
    }
  }, []);

  const loadUserProfile = React.useCallback(
    async (
      userId: string,
      authEmail?: string | null,
      options?: { force?: boolean; userMetadata?: Record<string, any>; userCreatedAt?: string | null }
    ) => {
      const force = Boolean(options?.force);

      // Deduplicate concurrent fetches for the same user
      if (
        !force &&
        profileFetchPromiseRef.current &&
        profileFetchPromiseRef.current.userId === userId
      ) {
        return profileFetchPromiseRef.current.promise;
      }

      const run = (async () => {
        const localStatus =
          safeStorage.getItem(`absu_onboarding_${userId}`) ||
          safeStorage.getItem(`absu_user_onboarded_${userId}`);

        const sessionUser = activeSessionRef.current?.user;
        const meta = options?.userMetadata || sessionUser?.user_metadata || {};
        const authCreatedAt = options?.userCreatedAt || sessionUser?.created_at || null;

        const loaded = await fetchProfileById(userId, authEmail, meta);
        loadedProfileUserIdRef.current = userId;

        const fallbackName =
          (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
          (typeof meta.name === 'string' && meta.name.trim()) ||
          (authEmail ? authEmail.split('@')[0] : 'ABSU Student');

        const profileForEval: User & { onboardingCompleted: boolean } = loaded || {
          id: userId,
          name: fallbackName,
          avatar:
            (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
            `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(
              fallbackName || 'ABSU'
            )}&backgroundColor=6d45d9&textColor=ffffff`,
          coverUrl: typeof meta.cover_url === 'string' ? meta.cover_url : undefined,
          coverAssetId: typeof meta.cover_asset_id === 'string' ? meta.cover_asset_id : undefined,
          handle: '@student',
          department:
            (typeof meta.department === 'string' && meta.department.trim()) ||
            'Undergraduate Student',
          faculty:
            (typeof meta.faculty === 'string' && meta.faculty.trim()) ||
            'Abia State University',
          level: typeof meta.level === 'string' ? meta.level.trim() : '',
          campus:
            (typeof meta.campus === 'string' && meta.campus.trim()) ||
            'Uturu (Main Campus)',
          bio: typeof meta.bio === 'string' ? meta.bio : '',
          interests: Array.isArray(meta.interests) ? meta.interests : [],
          relationshipState: 'self',
          onboardingCompleted: false,
        };

        const evaluation = evaluateProfileOnboardingStatus({
          profile: profileForEval,
          profileCreatedAt: loaded?.createdAt,
          authUserCreatedAt: authCreatedAt,
          authUserMetadata: meta,
          localOnboardingStatus: localStatus,
        });

        requiresMandatorySetupRef.current = evaluation.requiresMandatorySetup;
        setRequiresMandatoryProfileSetup(evaluation.requiresMandatorySetup);
        setIsLegacyIncompleteProfile(evaluation.isLegacyIncompleteUser);
        setOnboardingStage(evaluation.stage);

        setProfile({
          ...profileForEval,
          basicProfileCompleted: evaluation.isBasicComplete,
          onboardingStage: evaluation.stage,
          onboardingCompleted: !evaluation.requiresMandatorySetup,
        });

        if (evaluation.requiresMandatorySetup || evaluation.stage === 'optional') {
          setAuthView('profile-setup');
        } else {
          setAuthView('app');
        }
      })();

      profileFetchPromiseRef.current = { userId, promise: run };
      try {
        await run;
      } finally {
        if (profileFetchPromiseRef.current?.promise === run) {
          profileFetchPromiseRef.current = null;
        }
      }
    },
    [setAuthView]
  );

  // Initial session recovery and URL routing check
  useEffect(() => {
    let mounted = true;

    async function initSession() {
      try {
        // Check URL for recovery or specific auth view
        const hash = window.location.hash;
        const search = window.location.search;
        const params = new URLSearchParams(search);
        const viewParam = params.get('view');

        const isRecovery =
          hash.includes('type=recovery') ||
          search.includes('type=recovery') ||
          viewParam === 'reset-password';

        if (isRecovery) {
          setAuthViewState('reset-password');
        } else if (viewParam === 'signup') {
          setAuthViewState('signup');
        } else if (viewParam === 'forgot-password') {
          setAuthViewState('forgot-password');
        } else if (viewParam === 'profile-setup') {
          setAuthViewState('profile-setup');
        }

        if (!isConfigured) {
          setLoading(false);
          return;
        }

        const { data, error } = await supabase.auth.getSession();
        if (error) {
          console.warn('Get session error:', error.message);
        }

        if (mounted && data?.session) {
          explicitSignOutRef.current = false;
          safeStorage.removeItem('absu_explicit_signout_ts');
          updateSessionStable(data.session);
          updateUserStable(data.session.user);
          if (!isRecovery) {
            await loadUserProfile(data.session.user.id, data.session.user.email, {
              userMetadata: data.session.user.user_metadata,
              userCreatedAt: data.session.user.created_at,
            });
          }
        } else if (mounted && viewParam === 'profile-setup') {
          setAuthViewState('signin');
        }
      } catch (err) {
        console.warn('Auth init error:', err);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    initSession();

    // Listen to real-time auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
      if (!mounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        if (currentSession) {
          updateSessionStable(currentSession);
          updateUserStable(currentSession.user);
        }
        setAuthViewState('reset-password');
        return;
      }

      if (event === 'INITIAL_SESSION') {
        if (currentSession?.user) {
          explicitSignOutRef.current = false;
          updateSessionStable(currentSession);
          updateUserStable(currentSession.user);
          if (loadedProfileUserIdRef.current !== currentSession.user.id) {
            await loadUserProfile(currentSession.user.id, currentSession.user.email, {
              userMetadata: currentSession.user.user_metadata,
              userCreatedAt: currentSession.user.created_at,
            });
          }
        }
        // Never overwrite an active session if a late INITIAL_SESSION fires with null
        return;
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        // Ignore null payloads on refresh/update ticks so transient failures don't log out the user
        if (currentSession?.user) {
          updateSessionStable(currentSession);
          updateUserStable(currentSession.user);
        }
        return;
      }

      if (event === 'SIGNED_IN' && currentSession?.user) {
        explicitSignOutRef.current = false;
        safeStorage.removeItem('absu_explicit_signout_ts');
        updateSessionStable(currentSession);
        updateUserStable(currentSession.user);
        // Avoid re-fetching profile on tab-focus or duplicate initial SIGNED_IN bursts for the already-loaded user
        if (loadedProfileUserIdRef.current !== currentSession.user.id) {
          await loadUserProfile(currentSession.user.id, currentSession.user.email, {
            userMetadata: currentSession.user.user_metadata,
            userCreatedAt: currentSession.user.created_at,
          });
        }
        return;
      }

      if (event === 'SIGNED_OUT') {
        // Ignore stale SIGNED_OUT events emitted mid-login/signup transition
        if (authTransitionRef.current) {
          return;
        }

        // If another tab or transient race triggered SIGNED_OUT while the user did NOT click Sign Out,
        // verify whether a valid session still exists or can be safely restored before clearing state.
        if (!hasRecentExplicitSignOut()) {
          if (!signOutRecoveryPromiseRef.current) {
            signOutRecoveryPromiseRef.current = (async (): Promise<boolean> => {
              try {
                const { data } = await supabase.auth.getSession();
                if (data?.session?.user) {
                  if (mounted) {
                    updateSessionStable(data.session);
                    updateUserStable(data.session.user);
                  }
                  return true;
                }

                // Wait briefly in case another tab is finalizing a session write/rotation
                await new Promise((r) => setTimeout(r, 150));
                const { data: retryData } = await supabase.auth.getSession();
                if (retryData?.session?.user) {
                  if (mounted) {
                    updateSessionStable(retryData.session);
                    updateUserStable(retryData.session.user);
                  }
                  return true;
                }

                const prevSession = activeSessionRef.current;
                if (prevSession?.access_token && prevSession?.refresh_token) {
                  const accessStillValid =
                    (prevSession.expires_at ?? 0) * 1000 > Date.now() + 15_000;

                  if (accessStillValid) {
                    const { data: userCheck, error: userErr } = await supabase.auth
                      .getUser(prevSession.access_token)
                      .catch((e) => ({ data: { user: null }, error: e }));

                    if (userCheck?.user) {
                      const restored = await supabase.auth
                        .setSession({
                          access_token: prevSession.access_token,
                          refresh_token: prevSession.refresh_token,
                        })
                        .catch(() => null);
                      if (restored?.data?.session?.user) {
                        if (mounted) {
                          updateSessionStable(restored.data.session);
                          updateUserStable(restored.data.session.user);
                        }
                        return true;
                      }
                      if (mounted) {
                        updateSessionStable(prevSession);
                        updateUserStable(userCheck.user);
                      }
                      return true;
                    }

                    // Preserve non-expired session on transient offline/network failures
                    const isRetryableNetworkErr =
                      Boolean(userErr) &&
                      (userErr?.name === 'AuthRetryableFetchError' ||
                        userErr?.status === 0 ||
                        !userErr?.status);
                    if (isRetryableNetworkErr) {
                      if (mounted) {
                        updateSessionStable(prevSession);
                        updateUserStable(prevSession.user);
                      }
                      return true;
                    }
                  }

                  // Attempt single-flight refresh with the last known refresh token
                  const refreshed = await supabase.auth
                    .refreshSession({ refresh_token: prevSession.refresh_token })
                    .catch((e) => ({ data: { session: null, user: null }, error: e }));

                  if (refreshed?.data?.session?.user) {
                    if (mounted) {
                      updateSessionStable(refreshed.data.session);
                      updateUserStable(refreshed.data.session.user);
                    }
                    return true;
                  }

                  const refreshErr: any = refreshed?.error;
                  const isRetryableRefreshErr =
                    Boolean(refreshErr) &&
                    (refreshErr?.name === 'AuthRetryableFetchError' ||
                      refreshErr?.status === 0 ||
                      !refreshErr?.status);
                  if (isRetryableRefreshErr && (prevSession.expires_at ?? 0) * 1000 > Date.now()) {
                    return true;
                  }
                }
                return false;
              } catch {
                return false;
              } finally {
                signOutRecoveryPromiseRef.current = null;
              }
            })();
          }

          const recovered = await signOutRecoveryPromiseRef.current;
          if (recovered || !mounted) {
            return;
          }
        }

        explicitSignOutRef.current = false;
        loadedProfileUserIdRef.current = null;
        profileFetchPromiseRef.current = null;
        requiresMandatorySetupRef.current = false;
        setRequiresMandatoryProfileSetup(false);
        setIsLegacyIncompleteProfile(false);
        setOnboardingStage('completed');
        updateSessionStable(null);
        updateUserStable(null);
        setProfile(null);
        setAuthViewState((prev) =>
          ['signup', 'forgot-password', 'reset-password'].includes(prev) ? prev : 'signin'
        );
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [isConfigured, loadUserProfile, updateSessionStable, updateUserStable, hasRecentExplicitSignOut]);

  const signUp = async (
    fullName: string,
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string; requireEmailConfirmation?: boolean }> => {
    if (!isConfigured) {
      return { success: false, error: configError || 'Supabase is not configured.' };
    }

    explicitSignOutRef.current = false;
    safeStorage.removeItem('absu_explicit_signout_ts');
    authTransitionRef.current = true;
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            name: fullName.trim(),
            onboarding_version: 2,
            requires_basic_profile_setup: true,
            basic_profile_completed: false,
            onboarding_completed: false,
            onboarding_stage: 'basic',
          },
          emailRedirectTo: `${window.location.origin}/?view=profile-setup`,
        },
      });

      if (error) {
        return { success: false, error: error.message };
      }

      // If user was created and session established immediately:
      if (data.session && data.user) {
        explicitSignOutRef.current = false;
        safeStorage.removeItem('absu_explicit_signout_ts');
        updateSessionStable(data.session);
        updateUserStable(data.user);
        // Save initial profile display_name only (basic setup remains mandatory)
        await saveProfileToSupabase(data.user.id, {
          fullName: fullName.trim(),
          basicProfileCompleted: false,
          onboardingStage: 'basic',
        });
        await loadUserProfile(data.user.id, email, {
          force: true,
          userMetadata: data.user.user_metadata,
          userCreatedAt: data.user.created_at,
        });
        setAuthViewState('profile-setup');
        return { success: true, requireEmailConfirmation: false };
      }

      // If Supabase has email confirmation enabled
      if (data.user && !data.session) {
        return { success: true, requireEmailConfirmation: true };
      }

      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Registration failed';
      return { success: false, error: msg };
    } finally {
      authTransitionRef.current = false;
    }
  };

  const signIn = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isConfigured) {
      return { success: false, error: configError || 'Supabase is not configured.' };
    }

    explicitSignOutRef.current = false;
    safeStorage.removeItem('absu_explicit_signout_ts');
    authTransitionRef.current = true;
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      if (data.session && data.user) {
        explicitSignOutRef.current = false;
        safeStorage.removeItem('absu_explicit_signout_ts');
        updateSessionStable(data.session);
        updateUserStable(data.user);
        await loadUserProfile(data.user.id, data.user.email, {
          force: true,
          userMetadata: data.user.user_metadata,
          userCreatedAt: data.user.created_at,
        });
        return { success: true };
      }

      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      return { success: false, error: msg };
    } finally {
      authTransitionRef.current = false;
    }
  };

  const signOut = async () => {
    explicitSignOutRef.current = true;
    safeStorage.setItem('absu_explicit_signout_ts', String(Date.now()));
    if (user) {
      await unregisterAllPushChannels(user.id).catch(() => {});
    }
    if (isConfigured) {
      await supabase.auth.signOut().catch((e) => console.warn('Sign out warning:', e));
    }
    loadedProfileUserIdRef.current = null;
    profileFetchPromiseRef.current = null;
    requiresMandatorySetupRef.current = false;
    setRequiresMandatoryProfileSetup(false);
    setIsLegacyIncompleteProfile(false);
    setOnboardingStage('completed');
    updateSessionStable(null);
    updateUserStable(null);
    setProfile(null);
    setAuthViewState('signin');
  };

  const resetPasswordForEmail = async (
    email: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isConfigured) {
      return { success: false, error: configError || 'Supabase is not configured.' };
    }

    try {
      const redirectUrl = `${window.location.origin}/?view=reset-password`;
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: redirectUrl,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Password reset failed';
      return { success: false, error: msg };
    }
  };

  const updateUserPassword = async (
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!isConfigured) {
      return { success: false, error: configError || 'Supabase is not configured.' };
    }

    try {
      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Password update failed';
      return { success: false, error: msg };
    }
  };

  const saveProfile = async (
    updates: SaveProfileUpdates,
    options?: { nextStage?: OnboardingStage }
  ): Promise<{ success: boolean; error?: string }> => {
    if (!user) {
      return { success: false, error: 'User is not authenticated' };
    }

    const mergedCandidate = {
      avatar: updates.avatarUrl ?? profile?.avatar,
      name: updates.fullName ?? profile?.name,
      department: updates.department ?? profile?.department,
      faculty: updates.faculty ?? profile?.faculty,
      level: updates.level ?? profile?.level,
      bio: updates.bio !== undefined ? updates.bio : profile?.bio,
      interests: updates.interests ?? profile?.interests,
      coverUrl: updates.coverUrl !== undefined ? updates.coverUrl : profile?.coverUrl,
    };

    const completionCheck = calculateProfileCompletion(mergedCandidate, {
      allowBlobPreview: false,
    });

    const requestedStage: OnboardingStage = options?.nextStage || 'completed';

    if (requiresMandatorySetupRef.current && !completionCheck.isBasicComplete) {
      const missingLabels = completionCheck.missingBasicFields.map((f) => f.label).join(', ');
      return {
        success: false,
        error: `Please complete all required basic profile details (${missingLabels}) before continuing.`,
      };
    }

    const effectiveStage: OnboardingStage = completionCheck.isBasicComplete
      ? requestedStage
      : requiresMandatorySetupRef.current
      ? 'basic'
      : 'completed';

    const basicComplete = completionCheck.isBasicComplete;

    if (basicComplete && effectiveStage === 'completed') {
      safeStorage.setItem(`absu_onboarding_${user.id}`, 'completed');
      safeStorage.setItem(`absu_user_onboarded_${user.id}`, 'true');
    }

    let nextUserMetadata: Record<string, any> = { ...(user.user_metadata || {}) };
    try {
      const metaUpdatePayload: Record<string, any> = {
        onboarding_version: 2,
        basic_profile_completed: basicComplete,
        onboarding_completed: basicComplete && effectiveStage === 'completed',
        onboarding_stage: effectiveStage,
      };
      if (updates.fullName !== undefined) {
        metaUpdatePayload.full_name = updates.fullName;
        metaUpdatePayload.name = updates.fullName;
      }
      if (updates.department !== undefined) metaUpdatePayload.department = updates.department;
      if (updates.faculty !== undefined) metaUpdatePayload.faculty = updates.faculty;
      if (updates.level !== undefined) metaUpdatePayload.level = updates.level;
      if (updates.campus !== undefined) metaUpdatePayload.campus = updates.campus;
      if (updates.bio !== undefined) metaUpdatePayload.bio = updates.bio;
      if (updates.interests !== undefined) metaUpdatePayload.interests = updates.interests;
      if (updates.avatarUrl !== undefined) metaUpdatePayload.avatar_url = updates.avatarUrl;
      if (updates.coverUrl !== undefined) metaUpdatePayload.cover_url = updates.coverUrl;
      if (updates.coverAssetId !== undefined) metaUpdatePayload.cover_asset_id = updates.coverAssetId;

      const { data: updatedUserRes } = await supabase.auth.updateUser({
        data: metaUpdatePayload,
      });
      if (updatedUserRes?.user) {
        nextUserMetadata = updatedUserRes.user.user_metadata || {
          ...nextUserMetadata,
          ...metaUpdatePayload,
        };
        updateUserStable(updatedUserRes.user);
      } else {
        nextUserMetadata = { ...nextUserMetadata, ...metaUpdatePayload };
      }
    } catch (e) {
      console.warn('Could not update auth user metadata:', e);
    }

    const res = await saveProfileToSupabase(user.id, {
      ...updates,
      basicProfileCompleted: basicComplete,
      onboardingStage: effectiveStage,
    });

    if (res.success) {
      const mandatoryStillRequired =
        !basicComplete && !isLegacyIncompleteProfile && requiresMandatorySetupRef.current;
      requiresMandatorySetupRef.current = mandatoryStillRequired;
      setRequiresMandatoryProfileSetup(mandatoryStillRequired);
      setIsLegacyIncompleteProfile(!basicComplete && !mandatoryStillRequired);
      setOnboardingStage(effectiveStage);

      if (profile) {
        setProfile({
          ...profile,
          name: updates.fullName || updates.username || profile.name,
          department: updates.department || profile.department,
          faculty: updates.faculty || profile.faculty,
          level: updates.level || profile.level,
          campus: updates.campus || profile.campus,
          bio: updates.bio !== undefined ? updates.bio : profile.bio,
          interests: updates.interests || profile.interests,
          avatar: updates.avatarUrl || profile.avatar,
          avatarAssetId: updates.avatarAssetId ?? profile.avatarAssetId,
          coverUrl: updates.coverUrl !== undefined ? updates.coverUrl : profile.coverUrl,
          coverAssetId: updates.coverAssetId ?? profile.coverAssetId,
          basicProfileCompleted: basicComplete,
          onboardingStage: effectiveStage,
          onboardingCompleted: !mandatoryStillRequired,
        });
      }

      if (effectiveStage === 'optional' || mandatoryStillRequired) {
        setAuthView('profile-setup');
      } else {
        setAuthView('app');
      }

      await loadUserProfile(user.id, user.email, {
        force: true,
        userMetadata: nextUserMetadata,
        userCreatedAt: user.created_at,
      });

      if (basicComplete && effectiveStage === 'completed') {
        import('../lib/notificationService.ts')
          .then(({ triggerWelcomeDiscoveryNotification }) => triggerWelcomeDiscoveryNotification(user.id))
          .catch(() => {});
      }
    }
    return res;
  };

  const deferOptionalProfileEnhancement = async () => {
    if (!user) return;
    const currentCompletion = calculateProfileCompletion(profile || {}, {
      allowBlobPreview: false,
    });
    if (!currentCompletion.isBasicComplete && requiresMandatorySetupRef.current) {
      // Mandatory Stage 1 cannot be deferred
      setOnboardingStage('basic');
      setAuthView('profile-setup');
      return;
    }

    safeStorage.setItem(`absu_onboarding_${user.id}`, 'completed');
    safeStorage.setItem(`absu_user_onboarded_${user.id}`, 'true');

    let nextMeta: Record<string, any> = {
      ...(user.user_metadata || {}),
      onboarding_version: 2,
      basic_profile_completed: currentCompletion.isBasicComplete,
      onboarding_completed: true,
      onboarding_stage: 'completed',
    };

    try {
      const { data: updatedUserRes } = await supabase.auth.updateUser({
        data: {
          onboarding_version: 2,
          basic_profile_completed: currentCompletion.isBasicComplete,
          onboarding_completed: true,
          onboarding_stage: 'completed',
        },
      });
      if (updatedUserRes?.user) {
        nextMeta = updatedUserRes.user.user_metadata || nextMeta;
        updateUserStable(updatedUserRes.user);
      }
    } catch (e) {
      console.warn('Could not persist optional stage deferral:', e);
    }

    await saveProfileToSupabase(user.id, {
      basicProfileCompleted: currentCompletion.isBasicComplete,
      onboardingStage: 'completed',
    }).catch(() => {});

    requiresMandatorySetupRef.current = false;
    setRequiresMandatoryProfileSetup(false);
    setOnboardingStage('completed');
    if (profile) {
      setProfile({
        ...profile,
        onboardingStage: 'completed',
        onboardingCompleted: true,
      });
    }

    import('../lib/notificationService.ts')
      .then(({ triggerWelcomeDiscoveryNotification }) => triggerWelcomeDiscoveryNotification(user.id))
      .catch(() => {});

    setAuthView('app');
    void loadUserProfile(user.id, user.email, {
      force: true,
      userMetadata: nextMeta,
      userCreatedAt: user.created_at,
    });
  };

  const skipOnboarding = async () => {
    // Stage 1 mandatory basic setup cannot be skipped; only Stage 2 optional enhancement can be deferred.
    await deferOptionalProfileEnhancement();
  };

  const refreshProfile = async () => {
    if (user) {
      await loadUserProfile(user.id, user.email, {
        force: true,
        userMetadata: user.user_metadata,
        userCreatedAt: user.created_at,
      });
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        authView,
        onboardingStage,
        requiresMandatoryProfileSetup,
        isLegacyIncompleteProfile,
        isConfigured,
        configError,
        setAuthView,
        signUp,
        signIn,
        signOut,
        resetPasswordForEmail,
        updateUserPassword,
        saveProfile,
        deferOptionalProfileEnhancement,
        skipOnboarding,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
