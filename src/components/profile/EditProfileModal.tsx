import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useApp } from '../../context/AppContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { uploadProfileAvatarToStorage, createInMemoryFile } from '../../lib/storageService.ts';
import { createRealPost } from '../../lib/postService.ts';
import { fetchProfileById } from '../../lib/profileService.ts';
import { pickNativeGalleryPhotos } from '../../lib/nativeGalleryService.ts';
import { ImageCropperModal } from '../common/ImageCropperModal.tsx';
import { validateImageFile } from '../../utils/logic.ts';
import {
  ABSU_CAMPUSES,
  ABSU_FACULTIES,
  ACADEMIC_LEVELS,
  SUGGESTED_INTERESTS,
  calculateProfileCompletion,
  findFacultyForDepartment,
  getDepartmentsForFaculty,
  isPlaceholderDepartment,
  isPlaceholderFaculty,
  isRealCoverPhoto,
  isRealUploadedAvatar,
} from '../../lib/profileCompletion.ts';
import {
  X,
  AlertCircle,
  Camera,
  Upload,
  Loader2,
  Image as ImageIcon,
  Crop,
  Check,
} from 'lucide-react';

export const EditProfileModal: React.FC = () => {
  const {
    currentUser,
    editProfileModalOpen,
    setEditProfileModalOpen,
    updateCurrentUser,
    refreshCurrentScreen,
  } = useApp();
  const { user } = useAuth();

  const [name, setName] = useState(currentUser.name);
  const [facultySelect, setFacultySelect] = useState('');
  const [customFaculty, setCustomFaculty] = useState('');
  const [departmentSelect, setDepartmentSelect] = useState('');
  const [customDepartment, setCustomDepartment] = useState('');
  const [level, setLevel] = useState(currentUser.level || '');
  const [campus, setCampus] = useState(currentUser.campus || ABSU_CAMPUSES[0]);
  const [bio, setBio] = useState(currentUser.bio || '');
  const [interests, setInterests] = useState<string[]>(currentUser.interests || []);
  const [customInterest, setCustomInterest] = useState('');
  const [hometown, setHometown] = useState(currentUser.hometown || '');
  const [birthday, setBirthday] = useState(currentUser.birthday || '');
  const [birthdayVisibility, setBirthdayVisibility] = useState<'public' | 'friends' | 'only_me'>(
    currentUser.birthdayVisibility || 'friends'
  );
  const [occupation, setOccupation] = useState(currentUser.occupation || '');
  const [workplace, setWorkplace] = useState(currentUser.workplace || '');
  const [workDescription, setWorkDescription] = useState(currentUser.workDescription || '');
  const [website, setWebsite] = useState(currentUser.website || '');
  const [socialX, setSocialX] = useState(currentUser.socialLinks?.x || '');
  const [socialInstagram, setSocialInstagram] = useState(currentUser.socialLinks?.instagram || '');
  const [socialLinkedin, setSocialLinkedin] = useState(currentUser.socialLinks?.linkedin || '');
  const [socialGithub, setSocialGithub] = useState(currentUser.socialLinks?.github || '');

  const [avatarPreview, setAvatarPreview] = useState<string | null>(
    isRealUploadedAvatar(currentUser.avatar, { allowBlobPreview: false })
      ? currentUser.avatar
      : null
  );
  const [selectedAvatarFile, setSelectedAvatarFile] = useState<File | null>(null);

  const [coverPreview, setCoverPreview] = useState<string | null>(
    isRealCoverPhoto(currentUser.coverUrl, { allowBlobPreview: false })
      ? currentUser.coverUrl || null
      : null
  );
  const [selectedCoverFile, setSelectedCoverFile] = useState<File | null>(null);
  const [coverRemoved, setCoverRemoved] = useState(false);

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

  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const avatarGalleryInputRef = useRef<HTMLInputElement>(null);
  const avatarCameraInputRef = useRef<HTMLInputElement>(null);
  const coverGalleryInputRef = useRef<HTMLInputElement>(null);
  const coverCameraInputRef = useRef<HTMLInputElement>(null);

  const applyAcademicState = (rawFaculty?: string | null, rawDept?: string | null) => {
    const cleanFac =
      rawFaculty && !isPlaceholderFaculty(rawFaculty) ? rawFaculty.trim() : '';
    const cleanDept =
      rawDept && !isPlaceholderDepartment(rawDept) ? rawDept.trim() : '';

    const facIsCustom = Boolean(cleanFac) && !ABSU_FACULTIES.includes(cleanFac);
    setFacultySelect(facIsCustom ? '__custom__' : cleanFac);
    setCustomFaculty(facIsCustom ? cleanFac : '');

    const validDepts = getDepartmentsForFaculty(facIsCustom ? '' : cleanFac);
    const deptIsCustom = Boolean(cleanDept) && !validDepts.includes(cleanDept);
    setDepartmentSelect(deptIsCustom ? '__custom__' : cleanDept);
    setCustomDepartment(deptIsCustom ? cleanDept : '');
  };

  useEffect(() => {
    if (!editProfileModalOpen) return;

    setName(currentUser.name || '');
    applyAcademicState(currentUser.faculty, currentUser.department);
    setLevel(currentUser.level || '');
    setCampus(currentUser.campus || ABSU_CAMPUSES[0]);
    setBio(currentUser.bio || '');
    setInterests(currentUser.interests || []);
    setCustomInterest('');
    setHometown(currentUser.hometown || '');
    setBirthday(currentUser.birthday || '');
    setBirthdayVisibility(currentUser.birthdayVisibility || 'friends');
    setOccupation(currentUser.occupation || '');
    setWorkplace(currentUser.workplace || '');
    setWorkDescription(currentUser.workDescription || '');
    setWebsite(currentUser.website || '');
    setSocialX(currentUser.socialLinks?.x || '');
    setSocialInstagram(currentUser.socialLinks?.instagram || '');
    setSocialLinkedin(currentUser.socialLinks?.linkedin || '');
    setSocialGithub(currentUser.socialLinks?.github || '');
    setAvatarPreview(
      isRealUploadedAvatar(currentUser.avatar, { allowBlobPreview: false })
        ? currentUser.avatar
        : null
    );
    setSelectedAvatarFile(null);
    setCoverPreview(
      isRealCoverPhoto(currentUser.coverUrl, { allowBlobPreview: false })
        ? currentUser.coverUrl || null
        : null
    );
    setSelectedCoverFile(null);
    setCoverRemoved(false);
    setUploadProgress({ active: false, percent: 0, label: '' });
    setError(null);

    if (user?.id) {
      fetchProfileById(user.id, user.email, user.user_metadata).then((fresh) => {
        if (fresh) {
          setName(fresh.name || '');
          applyAcademicState(fresh.faculty, fresh.department);
          setLevel(fresh.level || '');
          setCampus(fresh.campus || ABSU_CAMPUSES[0]);
          setBio(fresh.bio || '');
          setInterests(fresh.interests || []);
          setHometown(fresh.hometown || '');
          setBirthday(fresh.birthday || '');
          setBirthdayVisibility(fresh.birthdayVisibility || 'friends');
          setOccupation(fresh.occupation || '');
          setWorkplace(fresh.workplace || '');
          setWorkDescription(fresh.workDescription || '');
          setWebsite(fresh.website || '');
          setSocialX(fresh.socialLinks?.x || '');
          setSocialInstagram(fresh.socialLinks?.instagram || '');
          setSocialLinkedin(fresh.socialLinks?.linkedin || '');
          setSocialGithub(fresh.socialLinks?.github || '');
          setAvatarPreview(
            isRealUploadedAvatar(fresh.avatar, { allowBlobPreview: false })
              ? fresh.avatar
              : null
          );
          setCoverPreview(
            isRealCoverPhoto(fresh.coverUrl, { allowBlobPreview: false })
              ? fresh.coverUrl || null
              : null
          );
        }
      });
    }
  }, [editProfileModalOpen, currentUser, user?.id, user?.email, user?.user_metadata]);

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
          name,
          department: effectiveDepartment,
          faculty: effectiveFaculty,
          level,
          bio,
          interests,
          coverUrl: coverRemoved ? null : coverPreview,
        },
        { allowBlobPreview: true }
      ),
    [
      avatarPreview,
      name,
      effectiveDepartment,
      effectiveFaculty,
      level,
      bio,
      interests,
      coverPreview,
      coverRemoved,
    ]
  );

  if (!editProfileModalOpen) return null;

  const prepareFileForCrop = async (file: File, target: 'avatar' | 'cover') => {
    const val = validateImageFile({ type: file.type, size: file.size, name: file.name });
    if (!val.valid) {
      setError(val.error || 'Invalid image file.');
      return;
    }

    setError(null);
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
    setError(null);
    try {
      const nativeResult = await pickNativeGalleryPhotos(1, false);
      if (nativeResult.supported) {
        if (!nativeResult.cancelled && nativeResult.files.length > 0) {
          await prepareFileForCrop(nativeResult.files[0], target);
        }
        return;
      }
    } catch (err) {
      console.warn('[EditProfileModal] Native gallery fallback:', err);
    }

    if (target === 'avatar') {
      avatarGalleryInputRef.current?.click();
    } else {
      coverGalleryInputRef.current?.click();
    }
  };

  const handleFileChange = async (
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
      setCoverRemoved(false);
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
        const inferred = findFacultyForDepartment(nextDept);
        if (inferred) setFacultySelect(inferred);
      }
    }
  };

  const handleToggleInterest = (tag: string) => {
    if (interests.includes(tag)) {
      setInterests((prev) => prev.filter((i) => i !== tag));
    } else {
      if (interests.length >= 8) {
        setError('You can select up to 8 interests.');
        return;
      }
      setInterests((prev) => [...prev, tag]);
    }
  };

  const handleAddCustomInterest = () => {
    const parts = customInterest
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    const next = [...interests];
    for (const part of parts) {
      if (next.length >= 8) break;
      if (!next.some((i) => i.toLowerCase() === part.toLowerCase())) {
        next.push(part);
      }
    }
    setInterests(next);
    setCustomInterest('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Display name is required.');
      return;
    }
    if (!effectiveFaculty) {
      setError('Faculty is required.');
      return;
    }
    if (!effectiveDepartment) {
      setError('Department is required.');
      return;
    }
    if (!level.trim()) {
      setError('Academic level is required.');
      return;
    }

    setUploading(true);
    let finalAvatarUrl = currentUser.avatar;
    let finalAssetId = currentUser.avatarAssetId;
    let isNewAvatarUploaded = false;

    if (selectedAvatarFile && user) {
      setUploadProgress({ active: true, percent: 10, label: 'Uploading profile picture...' });
      const uploadRes = await uploadProfileAvatarToStorage(user.id, selectedAvatarFile, {
        assetKind: 'avatar',
        onProgress: (percent, label) =>
          setUploadProgress({
            active: true,
            percent,
            label: label || 'Uploading profile picture...',
          }),
      });
      if (uploadRes.success && uploadRes.url) {
        finalAvatarUrl = uploadRes.url;
        finalAssetId = uploadRes.path;
        isNewAvatarUploaded = true;
      } else {
        setUploadProgress({ active: false, percent: 0, label: '' });
        setUploading(false);
        setError(uploadRes.error || 'Failed to upload new profile picture.');
        return;
      }
    }

    let finalCoverUrl = coverRemoved ? '' : currentUser.coverUrl;
    let finalCoverAssetId = coverRemoved ? '' : currentUser.coverAssetId;

    if (selectedCoverFile && user) {
      setUploadProgress({ active: true, percent: 10, label: 'Uploading cover photo...' });
      const coverRes = await uploadProfileAvatarToStorage(user.id, selectedCoverFile, {
        assetKind: 'cover',
        onProgress: (percent, label) =>
          setUploadProgress({
            active: true,
            percent,
            label: label || 'Uploading cover photo...',
          }),
      });
      if (coverRes.success && coverRes.url) {
        finalCoverUrl = coverRes.url;
        finalCoverAssetId = coverRes.path;
      } else {
        setUploadProgress({ active: false, percent: 0, label: '' });
        setUploading(false);
        setError(coverRes.error || 'Failed to upload new cover photo.');
        return;
      }
    }

    setUploadProgress({ active: false, percent: 0, label: '' });

    const nextSocialLinks: NonNullable<typeof currentUser.socialLinks> = {};
    if (socialX.trim()) nextSocialLinks.x = socialX.trim();
    if (socialInstagram.trim()) nextSocialLinks.instagram = socialInstagram.trim();
    if (socialLinkedin.trim()) nextSocialLinks.linkedin = socialLinkedin.trim();
    if (socialGithub.trim()) nextSocialLinks.github = socialGithub.trim();

    await updateCurrentUser({
      name: name.trim(),
      department: effectiveDepartment,
      faculty: effectiveFaculty,
      level: level.trim(),
      campus: campus.trim(),
      bio: bio.trim(),
      interests,
      avatar: finalAvatarUrl,
      avatarAssetId: finalAssetId,
      coverUrl: finalCoverUrl || undefined,
      coverAssetId: finalCoverAssetId || undefined,
      hometown: hometown.trim(),
      birthday: birthday.trim(),
      birthdayVisibility,
      occupation: occupation.trim(),
      workplace: workplace.trim(),
      workDescription: workDescription.trim(),
      website: website.trim(),
      socialLinks: nextSocialLinks,
    });

    if (isNewAvatarUploaded && user) {
      try {
        const postAuthorName = name.trim() || currentUser.name || 'ABSU Student';
        await createRealPost({
          authorId: user.id,
          body: `${postAuthorName} updated their profile picture.`,
          visibility: 'public',
          media: {
            secure_url: finalAvatarUrl,
            asset_id: finalAssetId,
            kind: 'image',
            provider: 'supabase',
          },
        });
        refreshCurrentScreen().catch(() => {});
      } catch (postErr) {
        console.warn('[Auto Profile Post Error] Could not create activity post:', postErr);
      }
    }

    setUploading(false);
    setEditProfileModalOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-label="Edit Profile"
    >
      <div
        className="bg-[var(--color-bg-card)] border border-[var(--color-border)] w-full sm:max-w-lg rounded-t-[20px] sm:rounded-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hidden Gallery & Camera Inputs */}
        <input
          type="file"
          ref={avatarGalleryInputRef}
          onChange={(e) => handleFileChange(e, 'avatar')}
          accept="image/*"
          className="hidden"
        />
        <input
          type="file"
          ref={avatarCameraInputRef}
          onChange={(e) => handleFileChange(e, 'avatar')}
          accept="image/*"
          capture="user"
          className="hidden"
        />
        <input
          type="file"
          ref={coverGalleryInputRef}
          onChange={(e) => handleFileChange(e, 'cover')}
          accept="image/*"
          className="hidden"
        />
        <input
          type="file"
          ref={coverCameraInputRef}
          onChange={(e) => handleFileChange(e, 'cover')}
          accept="image/*"
          capture="environment"
          className="hidden"
        />

        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--color-border)]">
          <div>
            <h2 className="text-base font-bold text-[var(--color-text-primary)]">
              Edit Student Profile
            </h2>
            <p className="text-[11px] text-[var(--color-text-secondary)]">
              Profile Completion: <strong className="text-[var(--color-primary)]">{liveCompletion.percentage}%</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditProfileModalOpen(false)}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
            aria-label="Close edit profile"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 overflow-y-auto flex flex-col gap-3.5 text-xs">
          {/* Dynamic Profile Completion Progress Bar */}
          <div className="p-3 rounded-xl bg-[var(--color-bg-main)] border border-[var(--color-border)]">
            <div className="flex items-center justify-between text-[11px] font-bold mb-1.5">
              <span className="text-[var(--color-text-primary)]">Profile Strength</span>
              <span className="text-[var(--color-primary)] tabular-nums">
                {liveCompletion.percentage}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[var(--color-border)] overflow-hidden">
              <div
                className="h-full bg-[var(--color-primary)] transition-all duration-300 rounded-full"
                style={{ width: `${liveCompletion.percentage}%` }}
              />
            </div>
            {(liveCompletion.missingBasicFields.length > 0 ||
              liveCompletion.missingOptionalFields.length > 0) && (
              <p className="text-[10px] text-[var(--color-text-secondary)] mt-1.5">
                Missing:{' '}
                {[...liveCompletion.missingBasicFields, ...liveCompletion.missingOptionalFields]
                  .map((f) => `${f.label} (+${f.weight}%)`)
                  .join(' · ')}
              </p>
            )}
          </div>

          {error && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--color-error)]/10 text-[var(--color-error)] font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {uploadProgress.active && (
            <div className="p-2.5 rounded-xl bg-[var(--color-primary-subtle)] border border-[var(--color-primary)]/30">
              <div className="flex items-center justify-between font-semibold text-[var(--color-primary)] mb-1">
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

          {/* Cover Photo Editor (16:9) */}
          <div className="p-3 rounded-xl bg-[var(--color-bg-main)] border border-[var(--color-border)]">
            <div className="flex items-center justify-between mb-2">
              <p className="font-bold text-xs text-[var(--color-text-primary)]">Cover Photo</p>
              <span className="text-[10px] text-[var(--color-text-secondary)]">Optional (+5%)</span>
            </div>
            <div className="relative h-24 rounded-xl overflow-hidden bg-gradient-to-r from-[var(--color-primary)]/20 via-[var(--color-primary-subtle)] to-[var(--color-bg-card)] border border-[var(--color-border)] flex items-center justify-center mb-2">
              {coverPreview && !coverRemoved ? (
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
                      setCoverRemoved(true);
                    }}
                    className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-black"
                    aria-label="Remove cover photo"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <div className="flex flex-col items-center text-[var(--color-text-secondary)]">
                  <ImageIcon className="w-5 h-5 text-[var(--color-primary)] opacity-75 mb-0.5" />
                  <span className="text-[10px]">No cover photo selected</span>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleOpenGalleryPicker('cover')}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] text-[11px] font-semibold text-[var(--color-text-primary)] inline-flex items-center gap-1.5"
              >
                <Upload className="w-3 h-3 text-[var(--color-primary)]" />
                <span>{coverPreview && !coverRemoved ? 'Replace Cover' : 'Upload Cover'}</span>
              </button>
              <button
                type="button"
                onClick={() => coverCameraInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] text-[11px] font-semibold text-[var(--color-text-primary)] inline-flex items-center gap-1.5"
              >
                <Camera className="w-3 h-3 text-[var(--color-primary)]" />
                <span>Take Photo</span>
              </button>
            </div>
          </div>

          {/* Profile Picture Editor (1:1) */}
          <div className="flex items-center gap-3 p-3 rounded-xl bg-[var(--color-bg-main)] border border-[var(--color-border)]">
            <div className="w-16 h-16 rounded-full overflow-hidden bg-[var(--color-bg-card)] border-2 border-[var(--color-primary)] shrink-0 flex items-center justify-center">
              {avatarPreview ? (
                <img src={avatarPreview} alt={name} className="w-full h-full object-cover" />
              ) : (
                <Camera className="w-5 h-5 text-[var(--color-text-secondary)]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between">
                <p className="font-bold text-xs text-[var(--color-text-primary)]">Profile Picture</p>
                <span className="text-[10px] text-[var(--color-primary)] font-semibold">+20%</span>
              </div>
              <p className="text-[10px] text-[var(--color-text-secondary)] mt-0.5">
                Crop and upload (max 10MB)
              </p>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() => handleOpenGalleryPicker('avatar')}
                  className="px-2.5 py-1 rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] text-[11px] font-semibold text-[var(--color-text-primary)] inline-flex items-center gap-1"
                >
                  <Upload className="w-3 h-3 text-[var(--color-primary)]" />
                  <span>{avatarPreview ? 'Replace Photo' : 'Upload Photo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => avatarCameraInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-[var(--color-bg-card)] border border-[var(--color-border)] hover:border-[var(--color-primary)] text-[11px] font-semibold text-[var(--color-text-primary)] inline-flex items-center gap-1"
                >
                  <Camera className="w-3 h-3 text-[var(--color-primary)]" />
                  <span>Camera</span>
                </button>
                {avatarPreview && (
                  <button
                    type="button"
                    onClick={() =>
                      setCropState({
                        isOpen: true,
                        target: 'avatar',
                        imageSrc: avatarPreview,
                        fileName: selectedAvatarFile?.name || 'avatar.jpg',
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-[var(--color-primary-subtle)] text-[var(--color-primary)] text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Crop className="w-3 h-3" />
                    <span>Crop</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
              Display Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              autoCapitalize="words"
              className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs sm:text-sm text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
              Faculty *
            </label>
            <select
              value={facultySelect}
              onChange={(e) => handleFacultyChange(e.target.value)}
              className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
              required
            >
              <option value="">Select faculty</option>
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
                placeholder="Enter your faculty"
                autoCapitalize="words"
                className="mt-1.5 w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                required
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                Department *
              </label>
              <select
                value={departmentSelect}
                onChange={(e) => handleDepartmentChange(e.target.value)}
                className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                required
              >
                <option value="">Select department</option>
                {departmentOptions.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
                <option value="__custom__">Other Department</option>
              </select>
              {departmentSelect === '__custom__' && (
                <input
                  type="text"
                  value={customDepartment}
                  onChange={(e) => setCustomDepartment(e.target.value)}
                  placeholder="Enter your department"
                  autoCapitalize="words"
                  className="mt-1.5 w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                  required
                />
              )}
            </div>

            <div>
              <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                Academic Level *
              </label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                required
              >
                <option value="">Select level</option>
                {ACADEMIC_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
              Campus Location
            </label>
            <select
              value={campus}
              onChange={(e) => setCampus(e.target.value)}
              className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
            >
              {ABSU_CAMPUSES.map((cmp) => (
                <option key={cmp} value={cmp}>
                  {cmp}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-semibold text-[var(--color-text-primary)]">
                Bio (+10%)
              </label>
              <span className="text-[10px] text-[var(--color-text-secondary)] tabular-nums">
                {bio.length}/250
              </span>
            </div>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, 250))}
              rows={3}
              placeholder="Tell coursemates about your academic interests or campus goals..."
              className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl p-3 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none resize-none"
            />
          </div>

          <div>
            <label className="block font-semibold text-[var(--color-text-primary)] mb-1.5">
              Interests & Hobbies (+5%)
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
                        ? 'bg-[var(--color-primary)] text-white border-[var(--color-primary)]'
                        : 'bg-[var(--color-bg-main)] text-[var(--color-text-secondary)] border-[var(--color-border)]'
                    }`}
                  >
                    {active && <Check className="w-3 h-3" />}
                    <span>{tag}</span>
                  </button>
                );
              })}
              {interests
                .filter((i) => !SUGGESTED_INTERESTS.includes(i as any))
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    onClick={() => handleToggleInterest(custom)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[var(--color-primary)] text-white border border-[var(--color-primary)] flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" />
                    <span>{custom}</span>
                    <X className="w-3 h-3 opacity-80" />
                  </button>
                ))}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={customInterest}
                onChange={(e) => setCustomInterest(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomInterest();
                  }
                }}
                placeholder="Add custom interests (comma separated)"
                className="flex-1 bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-1.5 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddCustomInterest}
                disabled={!customInterest.trim()}
                className="px-3 py-1.5 rounded-xl bg-[var(--color-primary-subtle)] text-[var(--color-primary)] text-xs font-bold disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </div>

          {/* Personal Details (Optional) */}
          <div className="pt-3 border-t border-[var(--color-border)] space-y-2.5">
            <p className="font-bold text-xs text-[var(--color-text-primary)]">
              Personal Details <span className="font-normal text-[var(--color-text-secondary)]">(Optional)</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                  Hometown / City
                </label>
                <input
                  type="text"
                  value={hometown}
                  onChange={(e) => setHometown(e.target.value.slice(0, 80))}
                  placeholder="e.g. Umuahia, Abia State"
                  className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                  Birthday
                </label>
                <input
                  type="date"
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                  className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                />
              </div>
            </div>
            {birthday.trim() && (
              <div>
                <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                  Who can see your birthday?
                </label>
                <select
                  value={birthdayVisibility}
                  onChange={(e) =>
                    setBirthdayVisibility(e.target.value as 'public' | 'friends' | 'only_me')
                  }
                  className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                >
                  <option value="friends">Accepted Friends Only</option>
                  <option value="public">ABSU Community</option>
                  <option value="only_me">Only Me (Private)</option>
                </select>
              </div>
            )}
          </div>

          {/* Work & Experience (Optional) */}
          <div className="pt-3 border-t border-[var(--color-border)] space-y-2.5">
            <p className="font-bold text-xs text-[var(--color-text-primary)]">
              Work & Experience <span className="font-normal text-[var(--color-text-secondary)]">(Optional)</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                  Role / Occupation
                </label>
                <input
                  type="text"
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value.slice(0, 80))}
                  placeholder="e.g. Frontend Developer, Class Rep"
                  className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                  Workplace / Organization
                </label>
                <input
                  type="text"
                  value={workplace}
                  onChange={(e) => setWorkplace(e.target.value.slice(0, 80))}
                  placeholder="e.g. ABSU Tech Club"
                  className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                Experience Summary
              </label>
              <textarea
                value={workDescription}
                onChange={(e) => setWorkDescription(e.target.value.slice(0, 200))}
                rows={2}
                placeholder="Brief note about what you work on or volunteer for..."
                className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl p-2.5 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none resize-none"
              />
            </div>
          </div>

          {/* Contact & Social Links (Optional) */}
          <div className="pt-3 border-t border-[var(--color-border)] space-y-2.5">
            <p className="font-bold text-xs text-[var(--color-text-primary)]">
              Contact & Social Links <span className="font-normal text-[var(--color-text-secondary)]">(Optional)</span>
            </p>
            <div>
              <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                Website / Portfolio
              </label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value.slice(0, 120))}
                placeholder="https://yourportfolio.com"
                className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                  X (Twitter)
                </label>
                <input
                  type="text"
                  value={socialX}
                  onChange={(e) => setSocialX(e.target.value.slice(0, 80))}
                  placeholder="@handle or URL"
                  className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                  Instagram
                </label>
                <input
                  type="text"
                  value={socialInstagram}
                  onChange={(e) => setSocialInstagram(e.target.value.slice(0, 80))}
                  placeholder="@handle or URL"
                  className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                  LinkedIn
                </label>
                <input
                  type="text"
                  value={socialLinkedin}
                  onChange={(e) => setSocialLinkedin(e.target.value.slice(0, 120))}
                  placeholder="username or profile URL"
                  className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--color-text-primary)] mb-1">
                  GitHub
                </label>
                <input
                  type="text"
                  value={socialGithub}
                  onChange={(e) => setSocialGithub(e.target.value.slice(0, 80))}
                  placeholder="username or URL"
                  className="w-full bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-xl px-3 py-2 text-xs text-[var(--color-text-primary)] focus:ring-1 focus:ring-[var(--color-primary)] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--color-border)] mt-2">
            <button
              type="button"
              onClick={() => setEditProfileModalOpen(false)}
              className="px-4 py-2 rounded-xl font-semibold text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-main)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="px-5 py-2 rounded-xl bg-[var(--color-primary)] text-white font-bold hover:bg-[var(--color-primary-hover)] transition-all disabled:opacity-50 flex items-center gap-2"
            >
              {uploading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{uploading ? 'Saving Changes...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>

      <ImageCropperModal
        isOpen={cropState.isOpen}
        imageSrc={cropState.imageSrc}
        aspectRatio={cropState.target === 'cover' ? '16:9' : '1:1'}
        title={cropState.target === 'cover' ? 'Crop Cover Photo (16:9)' : 'Crop Profile Picture (1:1)'}
        fileName={cropState.fileName}
        onCancel={() => setCropState((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={handleCropConfirmed}
      />
    </div>
  );
};
