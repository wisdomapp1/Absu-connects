import type { Post, User } from '../types/index.ts';
import { isVideoPost } from './reelsService.ts';
import {
  isPlaceholderDepartment,
  isPlaceholderFaculty,
} from './profileCompletion.ts';

export interface ProfilePhotoItem {
  id: string;
  url: string;
  postId: string;
  caption?: string;
  createdAt: string;
}

export interface ProfileAboutEntry {
  id: string;
  label: string;
  value: string;
  href?: string;
  privacyNote?: string;
}

export interface ProfileAboutGroup {
  id: 'personal' | 'education' | 'work' | 'interests' | 'contact';
  title: string;
  entries: ProfileAboutEntry[];
  interests?: string[];
}

export interface MutualFriendsSummary {
  mutualFriends: User[];
  mutualCount: number;
}

/**
 * Extracts real image attachments authored by the profile user from their posts.
 */
export function extractProfilePhotos(posts: Post[]): ProfilePhotoItem[] {
  const seenUrls = new Set<string>();
  const photos: ProfilePhotoItem[] = [];

  for (const post of posts) {
    if (!post?.id) continue;

    if (Array.isArray(post.mediaItems) && post.mediaItems.length > 0) {
      post.mediaItems.forEach((item, idx) => {
        const url = (item?.secure_url || '').trim();
        if (item?.kind === 'image' && url && !seenUrls.has(url)) {
          seenUrls.add(url);
          photos.push({
            id: item.id || `${post.id}_img_${idx}`,
            url,
            postId: post.id,
            caption: post.content,
            createdAt: post.createdAt,
          });
        }
      });
    } else if (post.mediaUrl && post.mediaType !== 'video') {
      const url = post.mediaUrl.trim();
      if (url && !seenUrls.has(url)) {
        seenUrls.add(url);
        photos.push({
          id: `${post.id}_img_0`,
          url,
          postId: post.id,
          caption: post.content,
          createdAt: post.createdAt,
        });
      }
    }
  }

  return photos;
}

/**
 * Extracts video Reels authored by the profile user from their posts.
 */
export function extractProfileReels(posts: Post[]): Post[] {
  return posts.filter((post) => isVideoPost(post));
}

/**
 * Computes real mutual friends by intersecting the viewer's accepted friends
 * with the viewed student's accepted friends.
 */
export function computeMutualFriends(
  myFriends: User[],
  targetFriends: User[]
): MutualFriendsSummary {
  if (!Array.isArray(myFriends) || !Array.isArray(targetFriends)) {
    return { mutualFriends: [], mutualCount: 0 };
  }

  const myIds = new Set(myFriends.map((f) => f.id).filter(Boolean));
  const seen = new Set<string>();
  const mutualFriends: User[] = [];

  for (const tf of targetFriends) {
    if (!tf?.id || seen.has(tf.id)) continue;
    if (myIds.has(tf.id)) {
      seen.add(tf.id);
      mutualFriends.push(tf);
    }
  }

  return {
    mutualFriends,
    mutualCount: mutualFriends.length,
  };
}

/**
 * Checks whether a viewer can view full profile About details based on target audience setting.
 */
export function canViewProfileDetail(
  audience: 'campus' | 'friends' | 'public' | undefined,
  isMe: boolean,
  relationshipState: User['relationshipState']
): boolean {
  if (isMe) return true;
  if (audience === 'friends') {
    return relationshipState === 'friends';
  }
  return true;
}

/**
 * Evaluates whether a student's birthday may be displayed to the current viewer.
 */
export function canViewBirthday(
  birthday: string | undefined | null,
  visibility: User['birthdayVisibility'] | undefined,
  isMe: boolean,
  relationshipState: User['relationshipState']
): boolean {
  const clean = (birthday || '').trim();
  if (!clean) return false;
  if (isMe) return true;

  const effective = visibility || 'friends';
  if (effective === 'only_me') return false;
  if (effective === 'friends') return relationshipState === 'friends';
  return true;
}

export function formatBirthdayDisplay(birthday?: string | null): string {
  const clean = (birthday || '').trim();
  if (!clean) return '';

  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const date = new Date(Date.UTC(year, month, day));
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat('en-NG', {
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(date);
    }
  }

  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat('en-NG', {
      month: 'long',
      day: 'numeric',
    }).format(parsed);
  }
  return '';
}

export function formatJoinedMonthYear(createdAt?: string | null): string {
  const clean = (createdAt || '').trim();
  if (!clean) return '';
  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat('en-NG', {
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

/**
 * Safely normalizes user-entered website and social profile URLs,
 * rejecting non-http(s) schemes such as javascript: or data:.
 */
export function normalizeSocialHref(
  rawValue?: string | null,
  platform?: 'website' | 'x' | 'instagram' | 'linkedin' | 'github'
): string | null {
  const clean = (rawValue || '').trim();
  if (!clean) return null;

  const lower = clean.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    return null;
  }

  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return clean;
  }

  if (clean.includes(' ') && !clean.includes('.')) {
    return null;
  }

  const handle = clean.replace(/^@/, '').trim();
  if (!handle) return null;

  if (platform === 'x' && !clean.includes('.')) {
    return `https://x.com/${encodeURIComponent(handle)}`;
  }
  if (platform === 'instagram' && !clean.includes('.')) {
    return `https://instagram.com/${encodeURIComponent(handle)}`;
  }
  if (platform === 'linkedin' && !clean.includes('.')) {
    return `https://linkedin.com/in/${encodeURIComponent(handle)}`;
  }
  if (platform === 'github' && !clean.includes('.')) {
    return `https://github.com/${encodeURIComponent(handle)}`;
  }

  if (clean.includes('.')) {
    return `https://${clean}`;
  }

  return null;
}

/**
 * Builds visually distinct, non-empty About sections strictly from real saved data
 * while honoring privacy settings. Never invents fields or renders empty sections.
 */
export function getStructuredAboutSections(
  profileUser: User,
  options: {
    isMe: boolean;
    profileAudience?: 'campus' | 'friends' | 'public';
  }
): ProfileAboutGroup[] {
  const { isMe, profileAudience = 'campus' } = options;
  const canViewDetails = canViewProfileDetail(
    profileAudience,
    isMe,
    profileUser.relationshipState
  );

  if (!canViewDetails) {
    return [];
  }

  const groups: ProfileAboutGroup[] = [];

  // A. Personal Information
  const personalEntries: ProfileAboutEntry[] = [];
  if (profileUser.hometown?.trim()) {
    personalEntries.push({
      id: 'hometown',
      label: 'Hometown',
      value: profileUser.hometown.trim(),
    });
  }
  if (profileUser.campus?.trim()) {
    personalEntries.push({
      id: 'campus',
      label: 'Campus Location',
      value: profileUser.campus.trim(),
    });
  }
  if (
    canViewBirthday(
      profileUser.birthday,
      profileUser.birthdayVisibility,
      isMe,
      profileUser.relationshipState
    )
  ) {
    const formattedBday = formatBirthdayDisplay(profileUser.birthday);
    if (formattedBday) {
      const visLabel =
        isMe && profileUser.birthdayVisibility === 'only_me'
          ? 'Only you'
          : isMe && profileUser.birthdayVisibility === 'friends'
          ? 'Friends'
          : isMe && profileUser.birthdayVisibility === 'public'
          ? 'Everyone'
          : undefined;
      personalEntries.push({
        id: 'birthday',
        label: 'Birthday',
        value: formattedBday,
        privacyNote: visLabel,
      });
    }
  }
  const joinedLabel = formatJoinedMonthYear(profileUser.createdAt);
  if (joinedLabel) {
    personalEntries.push({
      id: 'joined',
      label: 'Joined ABSU Connect',
      value: joinedLabel,
    });
  }
  if (personalEntries.length > 0) {
    groups.push({
      id: 'personal',
      title: 'Personal Information',
      entries: personalEntries,
    });
  }

  // B. Education
  const educationEntries: ProfileAboutEntry[] = [
    {
      id: 'institution',
      label: 'University',
      value: 'Abia State University, Uturu',
    },
  ];
  if (profileUser.faculty && !isPlaceholderFaculty(profileUser.faculty)) {
    educationEntries.push({
      id: 'faculty',
      label: 'Faculty',
      value: profileUser.faculty.trim(),
    });
  }
  if (profileUser.department && !isPlaceholderDepartment(profileUser.department)) {
    educationEntries.push({
      id: 'department',
      label: 'Department',
      value: profileUser.department.trim(),
    });
  }
  if (profileUser.level?.trim()) {
    educationEntries.push({
      id: 'level',
      label: 'Academic Level',
      value: profileUser.level.trim(),
    });
  }
  groups.push({
    id: 'education',
    title: 'Education',
    entries: educationEntries,
  });

  // C. Work and Experience (shown only when real work fields exist)
  const workEntries: ProfileAboutEntry[] = [];
  if (profileUser.occupation?.trim()) {
    workEntries.push({
      id: 'occupation',
      label: 'Role / Occupation',
      value: profileUser.occupation.trim(),
    });
  }
  if (profileUser.workplace?.trim()) {
    workEntries.push({
      id: 'workplace',
      label: 'Organization / Workplace',
      value: profileUser.workplace.trim(),
    });
  }
  if (profileUser.workDescription?.trim()) {
    workEntries.push({
      id: 'work_desc',
      label: 'Experience Summary',
      value: profileUser.workDescription.trim(),
    });
  }
  if (workEntries.length > 0) {
    groups.push({
      id: 'work',
      title: 'Work & Experience',
      entries: workEntries,
    });
  }

  // D. Interests and Hobbies (shown only when real interests exist)
  const validInterests = (profileUser.interests || [])
    .map((item) => item.trim())
    .filter(Boolean);
  if (validInterests.length > 0) {
    groups.push({
      id: 'interests',
      title: 'Interests & Hobbies',
      entries: [],
      interests: validInterests,
    });
  }

  // E. Contact and Social Links (shown only when real links exist)
  const contactEntries: ProfileAboutEntry[] = [];
  const websiteHref = normalizeSocialHref(profileUser.website, 'website');
  if (websiteHref && profileUser.website?.trim()) {
    contactEntries.push({
      id: 'website',
      label: 'Website',
      value: profileUser.website.trim().replace(/^https?:\/\//i, ''),
      href: websiteHref,
    });
  }

  const socialPlatforms: Array<{
    key: 'x' | 'instagram' | 'linkedin' | 'github';
    label: string;
  }> = [
    { key: 'x', label: 'X (Twitter)' },
    { key: 'instagram', label: 'Instagram' },
    { key: 'linkedin', label: 'LinkedIn' },
    { key: 'github', label: 'GitHub' },
  ];

  for (const platform of socialPlatforms) {
    const raw = profileUser.socialLinks?.[platform.key];
    const href = normalizeSocialHref(raw, platform.key);
    if (href && raw?.trim()) {
      contactEntries.push({
        id: `social_${platform.key}`,
        label: platform.label,
        value: raw.trim(),
        href,
      });
    }
  }

  if (contactEntries.length > 0) {
    groups.push({
      id: 'contact',
      title: 'Contact & Social Links',
      entries: contactEntries,
    });
  }

  return groups;
}
