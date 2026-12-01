import { supabase } from './supabase.ts';
import { fetchOptionalApi } from './realtimeScaling.ts';
import { calculateProfileCompletion } from './profileCompletion.ts';
import type { User } from '../types/index.ts';

export interface SupabaseProfileRow {
  id: string;
  display_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  avatar_asset_id?: string | null;
  department?: string | null;
  faculty?: string | null;
  level?: string | null;
  campus?: string | null;
  bio?: string | null;
  interests?: string[] | null;
  cover_url?: string | null;
  cover_asset_id?: string | null;
  basic_profile_completed?: boolean | null;
  onboarding_stage?: string | null;
  hometown?: string | null;
  birthday?: string | null;
  birthday_visibility?: string | null;
  occupation?: string | null;
  workplace?: string | null;
  work_description?: string | null;
  website?: string | null;
  social_links?: Record<string, string | undefined> | null;
  created_at?: string | null;
  updated_at?: string | null;
}

/**
 * Maps a real Supabase `profiles` database row into the frontend `User` interface.
 * Optionally merges authenticated `user_metadata` for own-profile enhancement fields
 * when optional columns have not yet been migrated on `public.profiles`.
 */
export function mapProfileRowToUser(
  row: SupabaseProfileRow,
  authEmail?: string | null,
  relationshipState: User['relationshipState'] = 'none',
  ownUserMetadata?: Record<string, any> | null
): User & { onboardingCompleted: boolean } {
  const metaName =
    typeof ownUserMetadata?.full_name === 'string' && ownUserMetadata.full_name.trim()
      ? ownUserMetadata.full_name.trim()
      : typeof ownUserMetadata?.name === 'string' && ownUserMetadata.name.trim()
      ? ownUserMetadata.name.trim()
      : '';

  const name =
    row.display_name?.trim() ||
    metaName ||
    (row.username ? `@${row.username}` : (authEmail ? authEmail.split('@')[0] : 'ABSU Student'));

  const metaAvatar =
    typeof ownUserMetadata?.avatar_url === 'string' && ownUserMetadata.avatar_url.trim()
      ? ownUserMetadata.avatar_url.trim()
      : '';

  const avatar =
    row.avatar_url ||
    metaAvatar ||
    `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}&backgroundColor=6d45d9&textColor=ffffff`;

  const metaLevel =
    typeof ownUserMetadata?.level === 'string' ? ownUserMetadata.level.trim() : '';
  const level = row.level?.trim() || metaLevel || '';

  const campus = row.campus?.trim() || 'Uturu (Main Campus)';
  const department = row.department?.trim() || 'Undergraduate Student';

  const metaFaculty =
    typeof ownUserMetadata?.faculty === 'string' ? ownUserMetadata.faculty.trim() : '';
  const faculty = row.faculty?.trim() || metaFaculty || 'Abia State University';

  const bio = row.bio ?? '';

  const metaInterests = Array.isArray(ownUserMetadata?.interests)
    ? ownUserMetadata.interests.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0)
    : [];
  const rowInterests = Array.isArray(row.interests)
    ? row.interests.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    : [];
  const interests = rowInterests.length > 0 ? rowInterests : metaInterests;

  const coverUrl =
    row.cover_url?.trim() ||
    (typeof ownUserMetadata?.cover_url === 'string' ? ownUserMetadata.cover_url.trim() : '') ||
    undefined;
  const coverAssetId =
    row.cover_asset_id ||
    (typeof ownUserMetadata?.cover_asset_id === 'string' ? ownUserMetadata.cover_asset_id : undefined);

  const handle = row.username
    ? (row.username.startsWith('@') ? row.username : `@${row.username}`)
    : `@${name.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'student'}`;

  const completion = calculateProfileCompletion(
    {
      avatar,
      name,
      department,
      faculty,
      level,
      bio,
      interests,
      coverUrl,
    },
    { allowBlobPreview: false }
  );

  const rawStage = row.onboarding_stage || ownUserMetadata?.onboarding_stage;
  const onboardingStage: User['onboardingStage'] =
    rawStage === 'optional' || rawStage === 'basic' || rawStage === 'completed'
      ? rawStage
      : completion.isBasicComplete
      ? 'completed'
      : 'basic';

  const basicProfileCompleted = Boolean(row.basic_profile_completed) || completion.isBasicComplete;

  const rawHometown =
    row.hometown?.trim() ||
    (typeof ownUserMetadata?.hometown === 'string' ? ownUserMetadata.hometown.trim() : '');
  const rawBirthday =
    row.birthday?.trim() ||
    (typeof ownUserMetadata?.birthday === 'string' ? ownUserMetadata.birthday.trim() : '');
  const rawBdayVis =
    row.birthday_visibility ||
    (typeof ownUserMetadata?.birthday_visibility === 'string'
      ? ownUserMetadata.birthday_visibility
      : undefined);
  const birthdayVisibility: User['birthdayVisibility'] =
    rawBdayVis === 'public' || rawBdayVis === 'friends' || rawBdayVis === 'only_me'
      ? rawBdayVis
      : 'friends';
  const rawOccupation =
    row.occupation?.trim() ||
    (typeof ownUserMetadata?.occupation === 'string' ? ownUserMetadata.occupation.trim() : '');
  const rawWorkplace =
    row.workplace?.trim() ||
    (typeof ownUserMetadata?.workplace === 'string' ? ownUserMetadata.workplace.trim() : '');
  const rawWorkDescription =
    row.work_description?.trim() ||
    (typeof ownUserMetadata?.work_description === 'string'
      ? ownUserMetadata.work_description.trim()
      : '');
  const rawWebsite =
    row.website?.trim() ||
    (typeof ownUserMetadata?.website === 'string' ? ownUserMetadata.website.trim() : '');
  const rawSocialSource =
    row.social_links && typeof row.social_links === 'object'
      ? row.social_links
      : ownUserMetadata?.social_links && typeof ownUserMetadata.social_links === 'object'
      ? ownUserMetadata.social_links
      : null;
  const socialLinks = rawSocialSource
    ? {
        ...(typeof rawSocialSource.x === 'string' && rawSocialSource.x.trim()
          ? { x: rawSocialSource.x.trim() }
          : {}),
        ...(typeof rawSocialSource.instagram === 'string' && rawSocialSource.instagram.trim()
          ? { instagram: rawSocialSource.instagram.trim() }
          : {}),
        ...(typeof rawSocialSource.linkedin === 'string' && rawSocialSource.linkedin.trim()
          ? { linkedin: rawSocialSource.linkedin.trim() }
          : {}),
        ...(typeof rawSocialSource.github === 'string' && rawSocialSource.github.trim()
          ? { github: rawSocialSource.github.trim() }
          : {}),
      }
    : undefined;
  const hasSocialLinks = Boolean(socialLinks && Object.keys(socialLinks).length > 0);

  return {
    id: row.id,
    name,
    avatar,
    avatarAssetId: row.avatar_asset_id || undefined,
    coverUrl,
    coverAssetId,
    handle,
    department,
    faculty,
    level,
    campus,
    bio,
    interests,
    isVerified: false,
    basicProfileCompleted,
    onboardingStage,
    createdAt: row.created_at || undefined,
    ...(rawHometown ? { hometown: rawHometown } : {}),
    ...(rawBirthday ? { birthday: rawBirthday } : {}),
    birthdayVisibility,
    ...(rawOccupation ? { occupation: rawOccupation } : {}),
    ...(rawWorkplace ? { workplace: rawWorkplace } : {}),
    ...(rawWorkDescription ? { workDescription: rawWorkDescription } : {}),
    ...(rawWebsite ? { website: rawWebsite } : {}),
    ...(hasSocialLinks ? { socialLinks } : {}),
    relationshipState,
    onboardingCompleted: basicProfileCompleted,
  };
}

/**
 * Fetch a profile by user ID from Supabase
 */
export async function fetchProfileById(
  userId: string,
  authEmail?: string | null,
  ownUserMetadata?: Record<string, any> | null
): Promise<(User & { onboardingCompleted: boolean }) | null> {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.warn('Supabase fetchProfileById error:', error.message);
      return null;
    }

    if (!data) {
      return null;
    }

    return mapProfileRowToUser(
      data as SupabaseProfileRow,
      authEmail,
      'self',
      ownUserMetadata
    );
  } catch (err) {
    console.warn('Unexpected error fetching profile:', err);
    return null;
  }
}

export const EXCLUDED_STUDENT_IDS = [
  'b4f38505-fce6-44be-8727-8ebf04eb2ceb', // Mr Anonymous student dummy account
  '0c3240e3-ae39-461d-bd7a-4963859b9bc7', // Mr Anonymous page ID
];

export interface DiscoverProfilesPageResult {
  users: User[];
  totalCount: number;
  hasMore: boolean;
  nextOffset: number | null;
}

/**
 * Paginated student discovery (calls /api/users/discover first to include ALL eligible users beyond 50,
 * enforce blocks/restrictions, and support live search; falls back to paginated Supabase query).
 */
export async function fetchDiscoverProfilesPage(options: {
  currentUserId?: string;
  offset?: number;
  limit?: number;
  search?: string;
  excludeIds?: string[];
}): Promise<DiscoverProfilesPageResult> {
  const offset = Math.max(0, options.offset ?? 0);
  const limit = Math.min(Math.max(options.limit ?? 30, 1), 60);
  const search = (options.search || '').trim();

  try {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    if (search) params.set('q', search);

    const headers: Record<string, string> = {};
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {
      // Optional auth header
    }

    const res = await fetchOptionalApi(`/api/users/discover?${params.toString()}`, { headers });
    const contentType = res?.headers.get('content-type') || '';
    if (res && res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (data?.success && Array.isArray(data.profiles)) {
        const mapped = data.profiles.map((row: SupabaseProfileRow & { relationship_state?: User['relationshipState'] }) =>
          mapProfileRowToUser(row, null, row.relationship_state || 'none')
        );
        return {
          users: mapped,
          totalCount: Number(data.totalCount) || mapped.length,
          hasMore: Boolean(data.hasMore),
          nextOffset: typeof data.nextOffset === 'number' ? data.nextOffset : null,
        };
      }
    }
  } catch {
    // Fall back to direct Supabase paginated query below
  }

  try {
    const excludeSet = new Set([
      ...(options.excludeIds || []),
      ...EXCLUDED_STUDENT_IDS,
      ...(options.currentUserId ? [options.currentUserId] : []),
    ]);

    const scanWindow = Math.max(limit * 2, 60);
    const collected: User[] = [];
    let rawCursor = offset;
    let exhausted = false;

    for (let step = 0; step < 3 && collected.length < limit; step++) {
      let query = supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(rawCursor, rawCursor + scanWindow - 1);

      if (search) {
        const term = `%${search}%`;
        query = query.or(
          `display_name.ilike.${term},username.ilike.${term},department.ilike.${term},campus.ilike.${term},level.ilike.${term}`
        );
      }

      const { data, error } = await query;
      if (error) {
        console.warn('Supabase fetchDiscoverProfilesPage fallback error:', error.message);
        break;
      }

      const rows = (data || []) as SupabaseProfileRow[];
      rawCursor += rows.length;

      for (const row of rows) {
        if (!row?.id || excludeSet.has(row.id)) continue;
        if (row.display_name?.trim().toLowerCase() === 'mr anonymous') continue;
        collected.push(mapProfileRowToUser(row, null, 'none'));
        if (collected.length >= limit) break;
      }

      if (rows.length < scanWindow) {
        exhausted = true;
        break;
      }
    }

    const hasMore = !exhausted && collected.length >= limit;
    return {
      users: collected,
      totalCount: collected.length,
      hasMore,
      nextOffset: hasMore ? rawCursor : null,
    };
  } catch (err) {
    console.warn('Unexpected error in fetchDiscoverProfilesPage:', err);
    return { users: [], totalCount: 0, hasMore: false, nextOffset: null };
  }
}

/**
 * Fetch profiles for student discovery and people list
 */
export async function fetchAllProfiles(
  currentUserId?: string,
  limit = 50,
  excludeIds?: string[]
): Promise<User[]> {
  const page = await fetchDiscoverProfilesPage({
    currentUserId,
    offset: 0,
    limit,
    excludeIds,
  });
  return page.users;
}

/**
 * Search profiles by student name, username, or department
 */
export async function searchProfiles(
  searchTerm: string,
  currentUserId?: string
): Promise<User[]> {
  if (!searchTerm.trim()) return [];
  const page = await fetchDiscoverProfilesPage({
    currentUserId,
    offset: 0,
    limit: 30,
    search: searchTerm.trim(),
  });
  return page.users;
}

/**
 * Save / Update student profile in Supabase profiles table.
 * Attempts extended columns (faculty, interests, cover_url, cover_asset_id, basic_profile_completed, onboarding_stage)
 * and gracefully falls back to core columns if the SQL migration has not been applied yet.
 */
export async function saveProfileToSupabase(
  userId: string,
  updates: {
    fullName?: string;
    name?: string;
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
    basicProfileCompleted?: boolean;
    onboardingStage?: 'basic' | 'optional' | 'completed';
    hometown?: string;
    birthday?: string;
    birthdayVisibility?: 'public' | 'friends' | 'only_me';
    occupation?: string;
    workplace?: string;
    workDescription?: string;
    website?: string;
    socialLinks?: User['socialLinks'];
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const corePayload: Record<string, unknown> = {
      id: userId,
      updated_at: new Date().toISOString(),
    };

    const displayName = updates.fullName ?? updates.name;
    if (displayName !== undefined && displayName.trim().length > 0) {
      corePayload.display_name = displayName.trim();
    }
    if (updates.username !== undefined) {
      corePayload.username = updates.username.replace(/^@/, '').trim();
    }
    if (updates.department !== undefined) {
      corePayload.department = updates.department.trim();
    }
    if (updates.level !== undefined) {
      corePayload.level = updates.level.trim();
    }
    if (updates.campus !== undefined) {
      corePayload.campus = updates.campus.trim();
    }
    if (updates.bio !== undefined) {
      corePayload.bio = updates.bio.trim();
    }
    if (updates.avatarUrl !== undefined) {
      corePayload.avatar_url = updates.avatarUrl.trim();
    }
    if (updates.avatarAssetId !== undefined) {
      corePayload.avatar_asset_id = updates.avatarAssetId;
    }

    const baseExtendedPayload: Record<string, unknown> = { ...corePayload };
    if (updates.faculty !== undefined) {
      baseExtendedPayload.faculty = updates.faculty.trim();
    }
    if (updates.interests !== undefined) {
      baseExtendedPayload.interests = updates.interests;
    }
    if (updates.coverUrl !== undefined) {
      baseExtendedPayload.cover_url = updates.coverUrl.trim();
    }
    if (updates.coverAssetId !== undefined) {
      baseExtendedPayload.cover_asset_id = updates.coverAssetId;
    }
    if (updates.basicProfileCompleted !== undefined) {
      baseExtendedPayload.basic_profile_completed = updates.basicProfileCompleted;
    }
    if (updates.onboardingStage !== undefined) {
      baseExtendedPayload.onboarding_stage = updates.onboardingStage;
    }

    const fullExtendedPayload: Record<string, unknown> = { ...baseExtendedPayload };
    if (updates.hometown !== undefined) {
      fullExtendedPayload.hometown = updates.hometown.trim();
    }
    if (updates.birthday !== undefined) {
      fullExtendedPayload.birthday = updates.birthday.trim();
    }
    if (updates.birthdayVisibility !== undefined) {
      fullExtendedPayload.birthday_visibility = updates.birthdayVisibility;
    }
    if (updates.occupation !== undefined) {
      fullExtendedPayload.occupation = updates.occupation.trim();
    }
    if (updates.workplace !== undefined) {
      fullExtendedPayload.workplace = updates.workplace.trim();
    }
    if (updates.workDescription !== undefined) {
      fullExtendedPayload.work_description = updates.workDescription.trim();
    }
    if (updates.website !== undefined) {
      fullExtendedPayload.website = updates.website.trim();
    }
    if (updates.socialLinks !== undefined) {
      fullExtendedPayload.social_links = updates.socialLinks;
    }

    const { error } = await supabase.from('profiles').upsert(fullExtendedPayload, {
      onConflict: 'id',
    });

    if (error) {
      const msg = (error.message || '').toLowerCase();
      const isMissingCol =
        error.code === '42703' ||
        error.code === 'PGRST204' ||
        msg.includes('column') ||
        msg.includes('schema cache');

      if (isMissingCol && Object.keys(fullExtendedPayload).length > Object.keys(baseExtendedPayload).length) {
        const { error: baseExtErr } = await supabase.from('profiles').upsert(baseExtendedPayload, {
          onConflict: 'id',
        });
        if (!baseExtErr) {
          return { success: true };
        }
      }

      if (isMissingCol && Object.keys(baseExtendedPayload).length > Object.keys(corePayload).length) {
        const { error: fallbackError } = await supabase.from('profiles').upsert(corePayload, {
          onConflict: 'id',
        });
        if (!fallbackError) {
          return { success: true };
        }
        console.warn('Supabase saveProfileToSupabase core fallback error:', fallbackError.message);
        return { success: false, error: fallbackError.message };
      }

      console.warn('Supabase saveProfileToSupabase error:', error.message);
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Database error';
    return { success: false, error: message };
  }
}
