export const LEGACY_PROFILE_CUTOFF_ISO = '2026-12-01T00:00:00.000Z';

export const ABSU_CAMPUSES = [
  'Uturu (Main Campus)',
  'Aba (College of Health Sciences)',
  'Umuahia Campus',
] as const;

export const ACADEMIC_LEVELS = [
  '100 Level',
  '200 Level',
  '300 Level',
  '400 Level',
  '500 Level',
  'Postgraduate',
] as const;

export const SUGGESTED_INTERESTS = [
  'Football',
  'Coding',
  'Music',
  'Reading',
  'Gaming',
  'Entrepreneurship',
  'Robotics',
  'Photography',
  'Design',
  'Debating',
] as const;

export interface FacultyDepartmentGroup {
  faculty: string;
  departments: string[];
}

export const ABSU_FACULTY_DEPARTMENTS: FacultyDepartmentGroup[] = [
  {
    faculty: 'Faculty of Biological Sciences',
    departments: [
      'Biochemistry',
      'Biotechnology',
      'Botany',
      'Microbiology',
      'Zoology & Environmental Biology',
    ],
  },
  {
    faculty: 'Faculty of Physical Sciences',
    departments: [
      'Chemistry',
      'Computer Science',
      'Geology',
      'Mathematics',
      'Physics',
      'Statistics',
    ],
  },
  {
    faculty: 'Faculty of Engineering',
    departments: [
      'Agricultural Engineering',
      'Civil Engineering',
      'Computer Engineering',
      'Electrical & Electronic Engineering',
      'Mechanical Engineering',
    ],
  },
  {
    faculty: 'Faculty of Environmental Studies',
    departments: [
      'Architecture',
      'Building',
      'Environmental Resource Management',
      'Estate Management',
      'Fine & Applied Arts',
      'Geography & Planning',
      'Surveying & Geoinformatics',
      'Urban & Regional Planning',
    ],
  },
  {
    faculty: 'Faculty of Law',
    departments: [
      'Civil Law',
      'Commercial & Industrial Law',
      'Jurisprudence & International Law',
      'Law (LL.B)',
      'Private & Property Law',
      'Public & International Law',
    ],
  },
  {
    faculty: 'College of Medicine & Health Sciences',
    departments: [
      'Anatomy',
      'Dentistry & Dental Surgery',
      'Medical Biochemistry',
      'Medical Laboratory Science',
      'Medicine & Surgery',
      'Nursing Science',
      'Optometry',
      'Pharmacology',
      'Physiology',
      'Public Health',
    ],
  },
  {
    faculty: 'Faculty of Pharmaceutical Sciences',
    departments: [
      'Clinical Pharmacy',
      'Pharmaceutical Chemistry',
      'Pharmaceutics',
      'Pharmacognosy',
      'Pharmacology & Toxicology',
      'Pharmacy',
    ],
  },
  {
    faculty: 'Faculty of Humanities',
    departments: [
      'English Language & Literature',
      'Foreign Languages & Translation Studies',
      'History & International Relations',
      'Igbo & Linguistics',
      'Mass Communication',
      'Philosophy',
      'Religious Studies',
      'Theatre Arts',
    ],
  },
  {
    faculty: 'Faculty of Social Sciences',
    departments: [
      'Economics',
      'Political Science',
      'Psychology',
      'Public Administration',
      'Sociology',
    ],
  },
  {
    faculty: 'Faculty of Economics & Management Sciences',
    departments: [
      'Accountancy',
      'Banking & Finance',
      'Business Administration',
      'Hospitality & Tourism Management',
      'Information Technology & Management',
      'Marketing',
    ],
  },
  {
    faculty: 'Faculty of Education',
    departments: [
      'Adult & Continuing Education',
      'Agricultural Education',
      'Business Education',
      'Education Foundations',
      'Guidance & Counselling',
      'Home Economics Education',
      'Library & Information Science',
      'Science Education',
      'Social Studies Education',
      'Vocational & Technical Education',
    ],
  },
  {
    faculty: 'Faculty of Agriculture',
    departments: [
      'Agricultural Economics & Extension',
      'Animal Science & Fisheries',
      'Crop Production & Protection',
      'Food Science & Technology',
      'Soil Science',
    ],
  },
];

export const ABSU_FACULTIES: string[] = ABSU_FACULTY_DEPARTMENTS.map((g) => g.faculty);

export function getDepartmentsForFaculty(faculty?: string | null): string[] {
  const clean = (faculty || '').trim().toLowerCase();
  if (!clean) {
    return Array.from(
      new Set(ABSU_FACULTY_DEPARTMENTS.flatMap((g) => g.departments))
    ).sort((a, b) => a.localeCompare(b));
  }
  const match = ABSU_FACULTY_DEPARTMENTS.find(
    (g) => g.faculty.toLowerCase() === clean
  );
  return match ? match.departments : [];
}

export function findFacultyForDepartment(department?: string | null): string | null {
  const clean = (department || '').trim().toLowerCase();
  if (!clean) return null;
  for (const group of ABSU_FACULTY_DEPARTMENTS) {
    if (group.departments.some((d) => d.toLowerCase() === clean)) {
      return group.faculty;
    }
  }
  return null;
}

export const PROFILE_COMPLETION_WEIGHTS = {
  avatar: 20,
  displayName: 15,
  department: 15,
  faculty: 15,
  level: 15,
  bio: 10,
  interests: 5,
  coverPhoto: 5,
} as const;

export type ProfileCompletionFieldKey = keyof typeof PROFILE_COMPLETION_WEIGHTS;

export interface ProfileCompletionFieldStatus {
  key: ProfileCompletionFieldKey;
  label: string;
  weight: number;
  completed: boolean;
  required: boolean;
}

export interface ProfileCompletionInput {
  avatar?: string | null;
  avatarUrl?: string | null;
  name?: string | null;
  displayName?: string | null;
  department?: string | null;
  faculty?: string | null;
  level?: string | null;
  bio?: string | null;
  interests?: string[] | null;
  coverUrl?: string | null;
}

export interface ProfileCompletionResult {
  percentage: number;
  completedWeight: number;
  totalWeight: number;
  isBasicComplete: boolean;
  isFullyComplete: boolean;
  fields: Record<ProfileCompletionFieldKey, ProfileCompletionFieldStatus>;
  missingBasicFields: ProfileCompletionFieldStatus[];
  missingOptionalFields: ProfileCompletionFieldStatus[];
}

const PLACEHOLDER_DEPARTMENTS = new Set([
  '',
  'undergraduate student',
  'undergraduate',
  'student',
  'absu',
  'not specified',
  'none',
]);

const PLACEHOLDER_FACULTIES = new Set([
  '',
  'abia state university',
  'absu',
  'general',
  'not specified',
  'none',
]);

const PLACEHOLDER_NAMES = new Set([
  '',
  'absu student',
  'student',
  'user',
  'new student',
]);

export function isRealUploadedAvatar(
  url?: string | null,
  options: { allowBlobPreview?: boolean } = {}
): boolean {
  const clean = (url || '').trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();

  if (
    lower.includes('dicebear.com') ||
    lower.includes('/pwa-') ||
    lower.includes('default-avatar') ||
    lower.includes('placeholder')
  ) {
    return false;
  }

  if (lower.startsWith('blob:')) {
    return Boolean(options.allowBlobPreview);
  }

  return (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('data:image/')
  );
}

export function isRealCoverPhoto(
  url?: string | null,
  options: { allowBlobPreview?: boolean } = {}
): boolean {
  const clean = (url || '').trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  if (lower.includes('placeholder') || lower.includes('dicebear.com')) {
    return false;
  }
  if (lower.startsWith('blob:')) {
    return Boolean(options.allowBlobPreview);
  }
  return (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('data:image/')
  );
}

export function isValidDisplayName(name?: string | null): boolean {
  const clean = (name || '').trim();
  if (clean.length < 2) return false;
  return !PLACEHOLDER_NAMES.has(clean.toLowerCase());
}

export function isPlaceholderDepartment(department?: string | null): boolean {
  return PLACEHOLDER_DEPARTMENTS.has((department || '').trim().toLowerCase());
}

export function isValidDepartment(department?: string | null): boolean {
  const clean = (department || '').trim();
  return clean.length >= 2 && !isPlaceholderDepartment(clean);
}

export function isPlaceholderFaculty(faculty?: string | null): boolean {
  return PLACEHOLDER_FACULTIES.has((faculty || '').trim().toLowerCase());
}

export function isValidFaculty(faculty?: string | null): boolean {
  const clean = (faculty || '').trim();
  return clean.length >= 2 && !isPlaceholderFaculty(clean);
}

export function isValidAcademicLevel(level?: string | null): boolean {
  const clean = (level || '').trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  return lower !== 'select' && lower !== 'not specified' && lower !== 'none';
}

export function isValidBio(bio?: string | null): boolean {
  return (bio || '').trim().length > 0;
}

export function hasValidInterests(interests?: string[] | null): boolean {
  if (!Array.isArray(interests)) return false;
  return interests.some((item) => typeof item === 'string' && item.trim().length > 0);
}

export function calculateProfileCompletion(
  input: ProfileCompletionInput,
  options: { allowBlobPreview?: boolean } = {}
): ProfileCompletionResult {
  const avatarDone = isRealUploadedAvatar(input.avatarUrl ?? input.avatar, options);
  const displayNameDone = isValidDisplayName(input.displayName ?? input.name);
  const departmentDone = isValidDepartment(input.department);
  const facultyDone = isValidFaculty(input.faculty);
  const levelDone = isValidAcademicLevel(input.level);
  const bioDone = isValidBio(input.bio);
  const interestsDone = hasValidInterests(input.interests);
  const coverDone = isRealCoverPhoto(input.coverUrl, options);

  const fields: Record<ProfileCompletionFieldKey, ProfileCompletionFieldStatus> = {
    avatar: {
      key: 'avatar',
      label: 'Profile Picture',
      weight: PROFILE_COMPLETION_WEIGHTS.avatar,
      completed: avatarDone,
      required: true,
    },
    displayName: {
      key: 'displayName',
      label: 'Display Name',
      weight: PROFILE_COMPLETION_WEIGHTS.displayName,
      completed: displayNameDone,
      required: true,
    },
    department: {
      key: 'department',
      label: 'Department',
      weight: PROFILE_COMPLETION_WEIGHTS.department,
      completed: departmentDone,
      required: true,
    },
    faculty: {
      key: 'faculty',
      label: 'Faculty',
      weight: PROFILE_COMPLETION_WEIGHTS.faculty,
      completed: facultyDone,
      required: true,
    },
    level: {
      key: 'level',
      label: 'Academic Level',
      weight: PROFILE_COMPLETION_WEIGHTS.level,
      completed: levelDone,
      required: true,
    },
    bio: {
      key: 'bio',
      label: 'Bio / About Me',
      weight: PROFILE_COMPLETION_WEIGHTS.bio,
      completed: bioDone,
      required: false,
    },
    interests: {
      key: 'interests',
      label: 'Interests / Hobbies',
      weight: PROFILE_COMPLETION_WEIGHTS.interests,
      completed: interestsDone,
      required: false,
    },
    coverPhoto: {
      key: 'coverPhoto',
      label: 'Cover Photo',
      weight: PROFILE_COMPLETION_WEIGHTS.coverPhoto,
      completed: coverDone,
      required: false,
    },
  };

  const allStatuses = Object.values(fields);
  const completedWeight = allStatuses.reduce(
    (sum, item) => sum + (item.completed ? item.weight : 0),
    0
  );
  const totalWeight = 100;
  const percentage = Math.min(100, Math.max(0, Math.round((completedWeight / totalWeight) * 100)));

  const missingBasicFields = allStatuses.filter((f) => f.required && !f.completed);
  const missingOptionalFields = allStatuses.filter((f) => !f.required && !f.completed);

  return {
    percentage,
    completedWeight,
    totalWeight,
    isBasicComplete: missingBasicFields.length === 0,
    isFullyComplete: missingBasicFields.length === 0 && missingOptionalFields.length === 0,
    fields,
    missingBasicFields,
    missingOptionalFields,
  };
}

export interface OnboardingEvaluationInput {
  profile: ProfileCompletionInput | null;
  profileCreatedAt?: string | null;
  authUserCreatedAt?: string | null;
  authUserMetadata?: Record<string, any> | null;
  localOnboardingStatus?: string | null;
}

export interface OnboardingEvaluationResult {
  requiresMandatorySetup: boolean;
  isLegacyIncompleteUser: boolean;
  isBasicComplete: boolean;
  stage: 'basic' | 'optional' | 'completed';
  completion: ProfileCompletionResult;
}

export function evaluateProfileOnboardingStatus(
  input: OnboardingEvaluationInput
): OnboardingEvaluationResult {
  const completion = calculateProfileCompletion(input.profile || {}, {
    allowBlobPreview: false,
  });

  const meta = input.authUserMetadata || {};
  const isV2Account =
    meta.onboarding_version === 2 || meta.requires_basic_profile_setup === true;

  const createdTimestampCandidates = [input.authUserCreatedAt, input.profileCreatedAt]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => Date.parse(v))
    .filter((ms) => Number.isFinite(ms));

  const earliestCreatedMs =
    createdTimestampCandidates.length > 0
      ? Math.min(...createdTimestampCandidates)
      : null;

  const cutoffMs = Date.parse(LEGACY_PROFILE_CUTOFF_ISO);

  const hasPreCutoffTimestamp =
    earliestCreatedMs !== null && earliestCreatedMs < cutoffMs;

  const hasLegacySkipSignal =
    !isV2Account &&
    (meta.onboarding_skipped === true || input.localOnboardingStatus === 'skipped');

  const isLegacyAccount =
    !isV2Account &&
    (hasPreCutoffTimestamp ||
      hasLegacySkipSignal ||
      (earliestCreatedMs === null && meta.onboarding_completed === true));

  const isBasicComplete = completion.isBasicComplete;

  if (isBasicComplete) {
    const stage: 'basic' | 'optional' | 'completed' =
      meta.onboarding_stage === 'optional' ? 'optional' : 'completed';
    return {
      requiresMandatorySetup: false,
      isLegacyIncompleteUser: false,
      isBasicComplete: true,
      stage,
      completion,
    };
  }

  if (isLegacyAccount) {
    return {
      requiresMandatorySetup: false,
      isLegacyIncompleteUser: true,
      isBasicComplete: false,
      stage: 'completed',
      completion,
    };
  }

  return {
    requiresMandatorySetup: true,
    isLegacyIncompleteUser: false,
    isBasicComplete: false,
    stage: 'basic',
    completion,
  };
}
