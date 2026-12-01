import React, { useState, useRef, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { AuthLayout } from './AuthLayout.tsx';
import { validateImageFile } from '../../utils/logic.ts';
import { uploadProfileAvatarToStorage, createInMemoryFile } from '../../lib/storageService.ts';
import { pickNativeGalleryPhotos } from '../../lib/nativeGalleryService.ts';
import { ImageCropperModal } from '../common/ImageCropperModal.tsx';
import {
  ABSU_CAMPUSES,
  ABSU_FACULTIES,
  ACADEMIC_LEVELS,
  SUGGESTED_INTERESTS,
  calculateProfileCompletion,
  findFacultyForDepartment,
  getDepartmentsForFaculty,
  isRealCoverPhoto,
  isRealUploadedAvatar,
  isPlaceholderDepartment,
  isPlaceholderFaculty,
} from '../../lib/profileCompletion.ts';
import {
  Camera,
  X,
  Upload,
  Check,
  AlertCircle,
  Loader2,
  Image as ImageIcon,
  Crop,
  CheckCircle2,
  LogOut,
  Sparkles,
  ArrowRight,
} from 'lucide-react';

export const ProfileSetupView: React.FC = () => {
  const {
    user,
    profile,
    onboardingStage,
    saveProfile,
    deferOptionalProfileEnhancement,
    signOut,
  } = useAuth();

  const initialName =
    (profile?.name && profile.name !== 'ABSU Student' ? profile.name : '') ||
    (typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '') ||
    (typeof user?.user_metadata?.name === 'string' ? user.user_metadata.name : '');

  const initialAvatar = isRealUploadedAvatar(profile?.avatar, { allowBlobPreview: false })
    ? profile?.avatar || null
    : null;

  const initialFaculty =
    profile?.faculty && !isPlaceholderFaculty(profile.faculty) ? profile.faculty : '';
  const initialDepartment =
    profile?.department && !isPlaceholderDepartment(profile.department)
      ? profile.department
      : '';

  const initialFacultyIsCustom =
    Boolean(initialFaculty) && !ABSU_FACULTIES.includes(initialFaculty);

  const initialDeptOptions = getDepartmentsForFaculty(
    initialFacultyIsCustom ? '' : initialFaculty
  );
  const initialDeptIsCustom =
    Boolean(initialDepartment) && !initialDeptOptions.includes(initialDepartment);

  // Stage 1: Mandatory Basic Profile Fields
  const [displayName, setDisplayName] = useState(initialName);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(initialAvatar);
  const [selectedAvatarFile, setSelectedAvatarFile] = useState<File | null>(null);
  const [facultySelect, setFacultySelect] = useState<string>(
    initialFacultyIsCustom ? '__custom__' : initialFaculty
  );
  const [customFaculty, setCustomFaculty] = useState<string>(
    initialFacultyIsCustom ? initialFaculty : ''
  );
  const [departmentSelect, setDepartmentSelect] = useState<string>(
    initialDeptIsCustom ? '__custom__' : initialDepartment
  );
  const [customDepartment, setCustomDepartment] = useState<string>(
    initialDeptIsCustom ? initialDepartment : ''
  );
  const [level, setLevel] = useState<string>(profile?.level || '');

  // Stage 2: Optional Enhancement Fields
  const [coverPreview, setCoverPreview] = useState<string | null>(
    isRealCoverPhoto(profile?.coverUrl, { allowBlobPreview: false })
      ? profile?.coverUrl || null
      : null
  );
  const [selectedCoverFile, setSelectedCoverFile] = useState<File | null>(null);
  const [campus, setCampus] = useState<string>(profile?.campus || ABSU_CAMPUSES[0]);
  const [bio, setBio] = useState<string>(profile?.bio || '');
  const [interests, setInterests] = useState<string[]>(profile?.interests || []);
  const [customInterest, setCustomInterest] = useState('');

  // Cropper & Upload Progress States
  const [cropState, setCropState] = useState<{
    isOpen: boolean;
    target: 'avatar' | 'cover';
    imageSrc: string;
    fileName: string;
  }>({
    isOpen: false,
    target: 'avatar',
    imageSrc: '',
    fileName: 'profile.jpg',
  });

  const [uploadProgress, setUploadProgress] = useState<{
    active: boolean;
    percent: number;
    label: string;
  }>({ active: false, percent: 0, label: '' });

  const [savingBasic, setSavingBasic] = useState(false);
  const [savingOptional, setSavingOptional] = useState(false);
  const [deferring, setDeferring] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);

  const avatarGalleryInputRef = useRef<HTMLInputElement>(null);
  const avatarCameraInputRef = useRef<HTMLInputElement>(null);
  const coverGalleryInputRef = useRef<HTMLInputElement>(null);
  const coverCameraInputRef = useRef<HTMLInputElement>(null);

  const effectiveFaculty =
    facultySelect === '__custom__' ? customFaculty.trim() : facultySelect.trim();
  const departmentOptions = useMemo(
    () => getDepartmentsForFaculty(facultySelect === '__custom__' ? '' : facultySelect),
    [facultySelect]
  );
  const effectiveDepartment =
    departmentSelect === '__custom__' ? customDepartment.trim() : departmentSelect.trim();

  const liveCompletion = useMemo(
    () =>
      calculateProfileCompletion(
        {
          avatar: avatarPreview,
          name: displayName,
          department: effectiveDepartment,
          faculty: effectiveFaculty,
          level,
          bio,
          interests,
          coverUrl: coverPreview,
        },
        { allowBlobPreview: true }
      ),
    [
      avatarPreview,
      displayName,
      effectiveDepartment,
      effectiveFaculty,
      level,
      bio,
      interests,
      coverPreview,
    ]
  );

  const isOptionalStage = onboardingStage === 'optional' && liveCompletion.isBasicComplete;

  const prepareFileForCrop = async (file: File, target: 'avatar' | 'cover') => {
    const validation = validateImageFile({ type: file.type, size: file.size, name: file.name });
    if (!validation.valid) {
      setErrorMessage(validation.error || 'Invalid image file.');
      return;
    }

    setErrorMessage(null);
    try {
      const mem = await createInMemoryFile(file);
      setCropState({
        isOpen: true,
        target,
        imageSrc: mem.previewUrl,
        fileName: mem.file.name || `${target}.jpg`,
      });
    } catch {
      setCropState({
        isOpen: true,
        target,
        imageSrc: URL.createObjectURL(file),
        fileName: file.name || `${target}.jpg`,
      });
    }
  };

  const handleOpenGalleryPicker = async (target: 'avatar' | 'cover') => {
    setErrorMessage(null);
    try {
      const nativeResult = await pickNativeGalleryPhotos(1, false);
      if (nativeResult.supported) {
        if (!nativeResult.cancelled && nativeResult.files.length > 0) {
          await prepareFileForCrop(nativeResult.files[0], target);
        }
        return;
      }
    } catch (err) {
      console.warn('[ProfileSetupView] Native gallery fallback to web picker:', err);
    }

    if (target === 'avatar') {
      avatarGalleryInputRef.current?.click();
    } else {
      coverGalleryInputRef.current?.click();
    }
  };

  const handleFileInputChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'avatar' | 'cover'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await prepareFileForCrop(file, target);
  };

  const handleCropConfirmed = (croppedFile: File, previewUrl: string) => {
    if (cropState.target === 'avatar') {
      setSelectedAvatarFile(croppedFile);
      setAvatarPreview(previewUrl);
    } else {
      setSelectedCoverFile(croppedFile);
      setCoverPreview(previewUrl);
    }
    setCropState((prev) => ({ ...prev, isOpen: false }));
  };

  const handleFacultyChange = (nextFaculty: string) => {
    setFacultySelect(nextFaculty);
    if (nextFaculty !== '__custom__') {
      setCustomFaculty('');
      const validDepts = getDepartmentsForFaculty(nextFaculty);
      if (
        departmentSelect &&
        departmentSelect !== '__custom__' &&
        !validDepts.includes(departmentSelect)
      ) {
        setDepartmentSelect('');
      }
    }
  };

  const handleDepartmentChange = (nextDept: string) => {
    setDepartmentSelect(nextDept);
    if (nextDept !== '__custom__') {
      setCustomDepartment('');
      if (!facultySelect) {
        const inferredFaculty = findFacultyForDepartment(nextDept);
        if (inferredFaculty) {
          setFacultySelect(inferredFaculty);
        }
      }
    }
  };

  const handleToggleInterest = (item: string) => {
    if (interests.includes(item)) {
      setInterests((prev) => prev.filter((i) => i !== item));
    } else {
      if (interests.length >= 8) {
        setErrorMessage('You can choose up to 8 interests.');
        return;
      }
      setInterests((prev) => [...prev, item]);
    }
  };

  const handleAddCustomInterest = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customInterest.trim();
    if (!trimmed) return;
    if (interests.some((i) => i.toLowerCase() === trimmed.toLowerCase())) {
      setCustomInterest('');
      return;
    }
    if (interests.length >= 8) {
      setErrorMessage('You can choose up to 8 interests.');
      return;
    }
    setInterests((prev) => [...prev, trimmed]);
    setCustomInterest('');
  };

  const handleSaveBasicProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedSubmit(true);
    setErrorMessage(null);

    if (!liveCompletion.isBasicComplete) {
      const missingText = liveCompletion.missingBasicFields.map((f) => f.label).join(', ');
      setErrorMessage(`Please complete all required fields before continuing: ${missingText}.`);
      return;
    }

    if (!user) {
      setErrorMessage('Your session expired. Please sign in again.');
      return;
    }

    setSavingBasic(true);

    let finalAvatarUrl =
      avatarPreview && isRealUploadedAvatar(avatarPreview, { allowBlobPreview: false })
        ? avatarPreview
        : undefined;
    let finalAvatarAssetId = profile?.avatarAssetId;

    if (selectedAvatarFile) {
      setUploadProgress({ active: true, percent: 8, label: 'Uploading profile picture...' });
      const uploadRes = await uploadProfileAvatarToStorage(user.id, selectedAvatarFile, {
        assetKind: 'avatar',
        onProgress: (percent, label) =>
          setUploadProgress({
            active: true,
            percent,
            label: label || 'Uploading profile picture...',
          }),
      });
      setUploadProgress({ active: false, percent: 0, label: '' });

      if (!uploadRes.success || !uploadRes.url) {
        setSavingBasic(false);
        setErrorMessage(uploadRes.error || 'Profile picture upload failed. Please try again.');
        return;
      }

      finalAvatarUrl = uploadRes.url;
      finalAvatarAssetId = uploadRes.path;
      setSelectedAvatarFile(null);
      setAvatarPreview(uploadRes.url);
    }

    if (!finalAvatarUrl) {
      setSavingBasic(false);
      setErrorMessage('Please upload a profile picture before continuing.');
      return;
    }

    const res = await saveProfile(
      {
        fullName: displayName.trim(),
        department: effectiveDepartment,
        faculty: effectiveFaculty,
        level: level.trim(),
        campus: campus.trim(),
        avatarUrl: finalAvatarUrl,
        avatarAssetId: finalAvatarAssetId,
      },
      { nextStage: 'optional' }
    );

    setSavingBasic(false);

    if (!res.success) {
      setErrorMessage(
        res.error || 'Could not save your basic profile. Please review your details and retry.'
      );
      return;
    }

    setAttemptedSubmit(false);
  };

  const handleCompleteOptionalEnhancement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setErrorMessage(null);
    setSavingOptional(true);

    let finalCoverUrl =
      coverPreview && isRealCoverPhoto(coverPreview, { allowBlobPreview: false })
        ? coverPreview
        : profile?.coverUrl;
    let finalCoverAssetId = profile?.coverAssetId;

    if (selectedCoverFile) {
      setUploadProgress({ active: true, percent: 10, label: 'Uploading cover photo...' });
      const uploadRes = await uploadProfileAvatarToStorage(user.id, selectedCoverFile, {
        assetKind: 'cover',
        onProgress: (percent, label) =>
          setUploadProgress({
            active: true,
            percent,
            label: label || 'Uploading cover photo...',
          }),
      });
      setUploadProgress({ active: false, percent: 0, label: '' });

      if (!uploadRes.success || !uploadRes.url) {
        setSavingOptional(false);
        setErrorMessage(uploadRes.error || 'Cover photo upload failed. Please try again.');
        return;
      }
      finalCoverUrl = uploadRes.url;
      finalCoverAssetId = uploadRes.path;
      setSelectedCoverFile(null);
      setCoverPreview(uploadRes.url);
    }

    const res = await saveProfile(
      {
        fullName: displayName.trim() || profile?.name,
        department: effectiveDepartment || profile?.department,
        faculty: effectiveFaculty || profile?.faculty,
        level: level.trim() || profile?.level,
        campus: campus.trim(),
        bio: bio.trim(),
        interests,
        coverUrl: finalCoverUrl,
        coverAssetId: finalCoverAssetId,
      },
      { nextStage: 'completed' }
    );

    setSavingOptional(false);
    if (!res.success) {
      setErrorMessage(res.error || 'Could not save profile enhancements. Please try again.');
    }
  };

  const handleDoThisLater = async () => {
    setDeferring(true);
    setErrorMessage(null);
    await deferOptionalProfileEnhancement();
    setDeferring(false);
  };

  return (
    <AuthLayout
      title={isOptionalStage ? 'Enhance Your Student Profile' : 'Complete Your Basic Profile'}
      subtitle={
        isOptionalStage
          ? 'Your basic ABSU Connect profile is ready! Add a bio, interests, or cover photo now, or finish later.'
          : 'Upload your profile picture and confirm your ABSU academic details to enter ABSU Connect.'
      }
    >
      {/* Hidden Gallery & Camera Inputs */}
      <input
        type="file"
        ref={avatarGalleryInputRef}
        onChange={(e) => handleFileInputChange(e, 'avatar')}
        accept="image/*"
        className="hidden"
        aria-hidden="true"
      />
      <input
        type="file"
        ref={avatarCameraInputRef}
        onChange={(e) => handleFileInputChange(e, 'avatar')}
        accept="image/*"
        capture="user"
        className="hidden"
        aria-hidden="true"
      />
      <input
        type="file"
        ref={coverGalleryInputRef}
        onChange={(e) => handleFileInputChange(e, 'cover')}
        accept="image/*"
        className="hidden"
        aria-hidden="true"
      />
      <input
        type="file"
        ref={coverCameraInputRef}
        onChange={(e) => handleFileInputChange(e, 'cover')}
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-hidden="true"
      />

      {/* Stage & Completion Progress Bar */}
      <div className="mb-4 p-3 rounded-2xl bg-[var(--color-bg-main)] border border-[var(--color-border)]">
        <div className="flex items-center justify-between text-[11px] font-bold mb-1.5">
          <span className="text-[var(--color-primary)]">
            {isOptionalStage
              ? 'Step 2 of 2 · Optional Profile Enhancement'
              : 'Step 1 of 2 · Mandatory Basic Profile'}
          </span>
          <span className="text-[var(--color-text-primary)] tabular-nums">
            {liveCompletion.percentage}% complete
          </span>
        </div>
        <div className="w-full h-2 rounded-full bg-[var(--color-border)] overflow-hidden">
          <div
            className="h-full bg-[var(--color-primary)] transition-all duration-300 rounded-full"
            style={{ width: `${liveCompletion.percentage}%` }}
          />
        </div>
        {!isOptionalStage && (
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {Object.values(liveCompletion.fields)
              .filter((f) => f.required)
              .map((field) => (
                <span
                  key={field.key}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                    field.completed
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                      : attemptedSubmit
                      ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25'
                      : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] border-[var(--color-border)]'
                  }`}
                >
                  {field.completed ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
                  )}
                  <span>{field.label}</span>
                </span>
              ))}
          </div>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mb-4 p-3 rounded-xl bg-[var(--color-error)]/10 border border-[var(--color-error)]/30 text-xs font-medium text-[var(--color-error)] flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {uploadProgress.active && (
        <div className="mb-4 p-3 rounded-xl bg-[var(--color-primary-subtle)] border border-[var(--color-primary)]/30 text-xs">
          <div className="flex items-center justify-between font-semibold text-[var(--color-primary)] mb-1.5">
            <span className="flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{uploadProgress.label}</span>
            </span>
            <span className="tabular-nums">{uploadProgress.percent}%</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--color-bg-card)] overflow-hidden">
            <div
              className="h-full bg-[var(--color-primary)] transition-all duration-200"
              style={{ width: `${uploadProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {!isOptionalStage ? (
        /* ========================= STAGE 1: MANDATORY BASIC PROFILE SETUP ========================= */
        <form onSubmit={handleSaveBasicProfile} className="flex flex-col gap-4 text-xs" noValidate>
          {/* A. Required Profile Picture */}
          <div
            className={`flex flex-col items-center p-3.5 rounded-2xl bg-[var(--color-bg-main)] border ${
              attemptedSubmit && !liveCompletion.fields.avatar.completed
                ? 'border-[var(--color-error)]'
                : 'border-[var(--color-border)]'
            }`}
          >
            <div className="w-full flex items-center justify-between mb-2">
              <span className="font-bold text-[var(--color-text-primary)]">
                Profile Picture <span className="text-[var(--color-error)]">*</span>
              </span>
              <span className="text-[10px] font-semibold text-[var(--color-primary)]">
                Required (+20%)
              </span>
            </div>

            <div className="relative group mb-3">
              <div className="w-24 h-24 rounded-full overflow-hidden bg-[var(--color-bg-card)] border-2 border-[var(--color-primary)] flex items-center justify-center shadow-sm">
                {avatarPreview ? (
                  <img
                    src={avatarPreview}
                    alt="Profile preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-[var(--color-text-secondary)] px-2 text-center">
                    <Camera className="w-7 h-7 text-[var(--color-primary)] opacity-80" />
                    <span className="text-[10px] font-semibold mt-1">Photo Required</span>
                  </div>
                )}
              </div>

              {avatarPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAvatarFile(null);
                    setAvatarPreview(null);
                  }}
                  className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-black transition-colors shadow-sm"
                  title="Remove photo"
                  aria-label="Remove profile photo"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => handleOpenGalleryPicker('avatar')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] text-[var(--color-text-primary)] text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                <span>{avatarPreview ? 'Replace from Gallery' : 'Choose from Gallery'}</span>
              </button>

              <button
                type="button"
                onClick={() => avatarCameraInputRef.current?.click()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] text-[var(--color-text-primary)] text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Camera className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                <span>Take Photo</span>
              </button>

              {avatarPreview && (
                <button
                  type="button"
                  onClick={() =>
                    setCropState({
                      isOpen: true,
                      target: 'avatar',
                      imageSrc: avatarPreview,
                      fileName: selectedAvatarFile?.name || 'profile-avatar.jpg',
                    })
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[var(--color-primary-subtle)] text-[var(--color-primary)] text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 transition-opacity"
                >
                  <Crop className="w-3.5 h-3.5" />
                  <span>Crop</span>
                </button>
              )}
            </div>

            <span className="text-[10px] text-[var(--color-text-secondary)] mt-2 text-center">
              JPG, PNG, WebP, or GIF up to 10MB · Reposition and crop before saving
            </span>
          </div>

          {/* B. Display Name (Required) */}
          <div>
            <label
              htmlFor="setup-display-name"
              className="block font-semibold text-[var(--color-text-primary)] mb-1"
            >
              Display Name <span className="text-[var(--color-error)]">*</span>
            </label>
            <input
              id="setup-display-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Chinedu Okeke"
              autoComplete="name"
              autoCapitalize="words"
              className={`w-full px-3 py-2.5 bg-[var(--color-bg-main)] border rounded-xl text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none ${
                attemptedSubmit && !liveCompletion.fields.displayName.completed
                  ? 'border-[var(--color-error)]'
                  : 'border-[var(--color-border)]'
              }`}
              required
            />
          </div>

          {/* C. Faculty (Required) */}
          <div>
            <label
              htmlFor="setup-faculty"
              className="block font-semibold text-[var(--color-text-primary)] mb-1"
            >
              Faculty <span className="text-[var(--color-error)]">*</span>
            </label>
            <select
              id="setup-faculty"
              value={facultySelect}
              onChange={(e) => handleFacultyChange(e.target.value)}
              className={`w-full px-3 py-2.5 bg-[var(--color-bg-main)] border rounded-xl text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none ${
                attemptedSubmit && !liveCompletion.fields.faculty.completed
                  ? 'border-[var(--color-error)]'
                  : 'border-[var(--color-border)]'
              }`}
              required
            >
              <option value="">Select your ABSU faculty</option>
              {ABSU_FACULTIES.map((fac) => (
                <option key={fac} value={fac}>
                  {fac}
                </option>
              ))}
              <option value="__custom__">Other Faculty (Enter Manually)</option>
            </select>
            {facultySelect === '__custom__' && (
              <input
                type="text"
                value={customFaculty}
                onChange={(e) => setCustomFaculty(e.target.value)}
                placeholder="Enter your faculty name"
                autoCapitalize="words"
                className="mt-2 w-full px-3 py-2 bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                required
              />
            )}
          </div>

          {/* D. Department (Required) */}
          <div>
            <label
              htmlFor="setup-department"
              className="block font-semibold text-[var(--color-text-primary)] mb-1"
            >
              Department <span className="text-[var(--color-error)]">*</span>
            </label>
            <select
              id="setup-department"
              value={departmentSelect}
              onChange={(e) => handleDepartmentChange(e.target.value)}
              className={`w-full px-3 py-2.5 bg-[var(--color-bg-main)] border rounded-xl text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none ${
                attemptedSubmit && !liveCompletion.fields.department.completed
                  ? 'border-[var(--color-error)]'
                  : 'border-[var(--color-border)]'
              }`}
              required
            >
              <option value="">
                {facultySelect && facultySelect !== '__custom__'
                  ? 'Select your department'
                  : 'Select a department'}
              </option>
              {departmentOptions.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
              <option value="__custom__">Other Department (Enter Manually)</option>
            </select>
            {departmentSelect === '__custom__' && (
              <input
                type="text"
                value={customDepartment}
                onChange={(e) => setCustomDepartment(e.target.value)}
                placeholder="Enter your department name"
                autoCapitalize="words"
                className="mt-2 w-full px-3 py-2 bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                required
              />
            )}
          </div>

          {/* E. Academic Level (Required) */}
          <div>
            <label
              htmlFor="setup-level"
              className="block font-semibold text-[var(--color-text-primary)] mb-1"
            >
              Academic Level <span className="text-[var(--color-error)]">*</span>
            </label>
            <select
              id="setup-level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className={`w-full px-3 py-2.5 bg-[var(--color-bg-main)] border rounded-xl text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none ${
                attemptedSubmit && !liveCompletion.fields.level.completed
                  ? 'border-[var(--color-error)]'
                  : 'border-[var(--color-border)]'
              }`}
              required
            >
              <option value="">Select your academic level</option>
              {ACADEMIC_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          {/* Stage 1 Action Button (No Skip Option) */}
          <div className="pt-3 border-t border-[var(--color-border)] flex flex-col gap-2.5">
            <button
              type="submit"
              disabled={savingBasic}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2 min-h-[44px]"
            >
              {savingBasic ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving Basic Profile...</span>
                </>
              ) : (
                <>
                  <span>Save & Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-text-secondary)]">
              <span>All 5 basic details are required to join ABSU Connect.</span>
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1 font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3 h-3" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </form>
      ) : (
        /* ========================= STAGE 2: OPTIONAL PROFILE ENHANCEMENT ========================= */
        <form onSubmit={handleCompleteOptionalEnhancement} className="flex flex-col gap-4 text-xs">
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-emerald-700 dark:text-emerald-300">
                Basic profile saved!
              </p>
              <p className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                Add optional details below to reach 100% completion, or choose{' '}
                <strong className="text-[var(--color-text-primary)]">Do This Later</strong> to enter ABSU Connect right away.
              </p>
            </div>
          </div>

          {/* Optional Cover Photo (+5%) */}
          <div className="p-3 rounded-2xl bg-[var(--color-bg-main)] border border-[var(--color-border)]">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-[var(--color-text-primary)]">
                Cover Photo (Optional)
              </span>
              <span className="text-[10px] font-semibold text-[var(--color-primary)]">+5%</span>
            </div>

            <div className="relative h-28 rounded-xl overflow-hidden bg-gradient-to-r from-[var(--color-primary)]/20 via-[var(--color-primary-subtle)] to-[var(--color-bg-card)] border border-[var(--color-border)] flex items-center justify-center mb-2.5">
              {coverPreview ? (
                <>
                  <img
                    src={coverPreview}
                    alt="Cover preview"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCoverFile(null);
                      setCoverPreview(null);
                    }}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-black"
                    aria-label="Remove cover photo"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <div className="flex flex-col items-center text-[var(--color-text-secondary)]">
                  <ImageIcon className="w-6 h-6 text-[var(--color-primary)] opacity-75 mb-1" />
                  <span className="text-[11px]">Add a 16:9 campus cover banner</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleOpenGalleryPicker('cover')}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] text-xs font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                <span>{coverPreview ? 'Replace Cover' : 'Choose Cover'}</span>
              </button>
              <button
                type="button"
                onClick={() => coverCameraInputRef.current?.click()}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] text-xs font-semibold text-[var(--color-text-primary)] flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                <span>Camera</span>
              </button>
            </div>
          </div>

          {/* Campus Location */}
          <div>
            <label
              htmlFor="setup-campus"
              className="block font-semibold text-[var(--color-text-primary)] mb-1"
            >
              Campus Location (Optional)
            </label>
            <select
              id="setup-campus"
              value={campus}
              onChange={(e) => setCampus(e.target.value)}
              className="w-full px-3 py-2.5 bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
            >
              {ABSU_CAMPUSES.map((cmp) => (
                <option key={cmp} value={cmp}>
                  {cmp}
                </option>
              ))}
            </select>
          </div>

          {/* Bio (+10%) */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="setup-bio"
                className="block font-semibold text-[var(--color-text-primary)]"
              >
                Bio / About Me (Optional · +10%)
              </label>
              <span className="text-[10px] text-[var(--color-text-secondary)] tabular-nums">
                {bio.length}/250
              </span>
            </div>
            <textarea
              id="setup-bio"
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, 250))}
              placeholder="Tell coursemates about your academic passions, projects, or campus life..."
              rows={3}
              className="w-full p-2.5 bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none resize-none leading-relaxed"
            />
          </div>

          {/* Interests (+5%) */}
          <div>
            <label className="block font-semibold text-[var(--color-text-primary)] mb-1.5">
              Interests & Hobbies (Optional · +5%)
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {SUGGESTED_INTERESTS.map((tag) => {
                const active = interests.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleToggleInterest(tag)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all border flex items-center gap-1 ${
                      active
                        ? 'bg-[var(--color-primary)] text-white border-[var(--color-primary)] shadow-xs'
                        : 'bg-[var(--color-bg-main)] text-[var(--color-text-secondary)] border-[var(--color-border)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    {active && <Check className="w-3 h-3" />}
                    <span>{tag}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={customInterest}
                onChange={(e) => setCustomInterest(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomInterest(e);
                  }
                }}
                placeholder="Add another interest..."
                className="flex-1 px-3 py-1.5 bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-lg text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-secondary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddCustomInterest}
                disabled={!customInterest.trim()}
                className="px-3 py-1.5 rounded-lg bg-[var(--color-primary-subtle)] text-[var(--color-primary)] text-xs font-bold hover:bg-[var(--color-primary)] hover:text-white transition-colors disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </div>

          {/* Stage 2 Actions */}
          <div className="flex flex-col sm:flex-row items-center gap-2 pt-3 border-t border-[var(--color-border)]">
            <button
              type="submit"
              disabled={savingOptional || deferring}
              className="w-full sm:flex-1 py-2.5 px-4 rounded-xl bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2 min-h-[44px]"
            >
              {savingOptional ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Finishing Profile...</span>
                </>
              ) : (
                <span>Complete My Profile</span>
              )}
            </button>

            <button
              type="button"
              onClick={handleDoThisLater}
              disabled={savingOptional || deferring}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-main)] hover:text-[var(--color-text-primary)] transition-colors min-h-[44px]"
            >
              {deferring ? 'Entering app...' : 'Do This Later'}
            </button>
          </div>
        </form>
      )}

      {/* Interactive Image Cropper Modal (1:1 Avatar / 16:9 Cover) */}
      <ImageCropperModal
        isOpen={cropState.isOpen}
        imageSrc={cropState.imageSrc}
        aspectRatio={cropState.target === 'cover' ? '16:9' : '1:1'}
        title={cropState.target === 'cover' ? 'Crop Cover Photo (16:9)' : 'Crop Profile Picture (1:1)'}
        fileName={cropState.fileName}
        onCancel={() => setCropState((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={handleCropConfirmed}
      />
    </AuthLayout>
  );
};
