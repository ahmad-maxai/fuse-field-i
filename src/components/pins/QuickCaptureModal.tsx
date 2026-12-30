import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Camera,
  Check,
  FileText,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  hasQuickCaptureContent,
  sanitizeContact,
} from '../../services/fieldPins';
import { getCurrentDevicePosition } from '../../services/locationService';
import {
  FieldIQuickCapture,
  isNativeAndroidQuickCaptureSupported,
} from '../../services/quickCaptureBridge';
import type { SessionRecord } from '../../services/sessionLifecycle';
import type { CreateQuickCaptureInput } from '../../hooks/useFieldPins';

type CaptureSection = 'note' | 'contact' | 'camera';

interface CapturedPhotoDraft {
  mimeType: string;
  dataUrl: string;
  byteSize: number;
  capturedAt: number;
  nativePath?: string | null;
}

export interface QuickCaptureModalProps {
  activeSessions: readonly SessionRecord[];
  initialSessionId?: string | null;
  onClose: () => void;
  onSubmitCapture: (input: CreateQuickCaptureInput) => Promise<void>;
}

export function QuickCaptureModal({
  activeSessions,
  initialSessionId = null,
  onClose,
  onSubmitCapture,
}: QuickCaptureModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const nativeAndroid = isNativeAndroidQuickCaptureSupported();

  const [section, setSection] = useState<CaptureSection>('note');
  const [selectedSessionId, setSelectedSessionId] = useState<string>(() => {
    if (
      initialSessionId &&
      activeSessions.some((s) => s.id === initialSessionId)
    ) {
      return initialSessionId;
    }
    return activeSessions.length === 1 ? activeSessions[0].id : '';
  });

  // Section A: Short Note (preserved across tab switches)
  const [note, setNote] = useState('');

  // Section B: Contact (manual OR native Android picker)
  const [contactMode, setContactMode] = useState<'manual' | 'picker'>('manual');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactDetails, setContactDetails] = useState('');
  const [contactSource, setContactSource] = useState<'manual' | 'device-picker'>(
    'manual',
  );
  const [pickingContact, setPickingContact] = useState(false);

  // Section C: In-App Camera (CameraX on Android, live getUserMedia preview on Web)
  const [photo, setPhoto] = useState<CapturedPhotoDraft | null>(null);
  const [isWebCameraActive, setIsWebCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>(
    'environment',
  );
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopWebCamera = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsWebCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopWebCamera();
    };
  }, [stopWebCamera]);

  useEffect(() => {
    if (section !== 'camera') {
      stopWebCamera();
    }
  }, [section, stopWebCamera]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        stopWebCamera();
        onClose();
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose, stopWebCamera]);

  const startWebLivePreview = useCallback(
    async (mode: 'environment' | 'user') => {
      stopWebCamera();
      setCameraError(null);
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setCameraError(
          'Live in-app camera preview is not supported in this browser.',
        );
        return;
      }
      setCameraBusy(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setIsWebCameraActive(true);
      } catch (err) {
        setCameraError(
          err instanceof Error
            ? err.message
            : 'Camera permission was denied or unavailable.',
        );
      } finally {
        setCameraBusy(false);
      }
    },
    [stopWebCamera],
  );

  async function handleOpenCamera() {
    setCameraError(null);
    if (nativeAndroid) {
      setCameraBusy(true);
      try {
        const res = await FieldIQuickCapture.captureInAppPhoto();
        if (res.cancelled) {
          if (res.permissionDenied) {
            setCameraError(
              'Camera permission is required to capture field photographs.',
            );
          }
          return;
        }
        if (res.dataUrl) {
          setPhoto({
            mimeType: res.mimeType ?? 'image/jpeg',
            dataUrl: res.dataUrl,
            byteSize: res.byteSize ?? 0,
            capturedAt: res.capturedAt ?? Date.now(),
            nativePath: res.nativePath ?? null,
          });
        }
      } catch (err) {
        setCameraError(
          err instanceof Error ? err.message : 'In-app camera capture failed.',
        );
      } finally {
        setCameraBusy(false);
      }
      return;
    }

    await startWebLivePreview(facingMode);
  }

  function handleSnapWebFrame() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera stream is not ready yet.');
      return;
    }
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const approxBytes = Math.round(((dataUrl.length - 23) * 3) / 4);
    setPhoto({
      mimeType: 'image/jpeg',
      dataUrl,
      byteSize: Math.max(0, approxBytes),
      capturedAt: Date.now(),
      nativePath: null,
    });
    stopWebCamera();
  }

  async function handlePickNativeContact() {
    setError(null);
    if (!nativeAndroid) {
      setError(
        'Native contact picker runs inside the Android app. Use Manual Entry here.',
      );
      return;
    }
    setPickingContact(true);
    try {
      const res = await FieldIQuickCapture.pickContact();
      if (!res.cancelled) {
        setContactName(res.name ?? '');
        setContactPhone(res.phone ?? '');
        setContactSource('device-picker');
        setContactMode('manual');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not open contact picker.',
      );
    } finally {
      setPickingContact(false);
    }
  }

  const contactDraft = sanitizeContact({
    name: contactName,
    phone: contactPhone,
    details: contactDetails,
    source: contactSource,
  });

  const includedParts: string[] = [];
  if (note.trim().length > 0) includedParts.push('Note');
  if (contactDraft) includedParts.push('Contact');
  if (photo) includedParts.push('Photo');

  const canSubmit =
    !isSubmitting &&
    activeSessions.length > 0 &&
    Boolean(selectedSessionId) &&
    hasQuickCaptureContent({
      note,
      contact: contactDraft,
      hasPhoto: Boolean(photo),
    });

  async function handleSubmit() {
    setError(null);
    if (activeSessions.length === 0) {
      setError('Start an active field session before using Quick Capture.');
      return;
    }
    if (!selectedSessionId) {
      setError('Select which active session should own this capture.');
      return;
    }
    if (
      !hasQuickCaptureContent({
        note,
        contact: contactDraft,
        hasPhoto: Boolean(photo),
      })
    ) {
      setError('Enter a note, add a contact, or take a photograph first.');
      return;
    }

    setIsSubmitting(true);
    try {
      // Acquire a genuine fresh GPS fix (never fabricate or silently reuse stale coords)
      const fix = await getCurrentDevicePosition({
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 10000,
      });

      await onSubmitCapture({
        note: note.trim() || undefined,
        contact: contactDraft,
        photoData: photo,
        latitude: fix.latitude,
        longitude: fix.longitude,
        accuracyMeters: fix.accuracyMeters,
        sessionId: selectedSessionId,
      });
      stopWebCamera();
      onClose();
    } catch (err) {
      setError(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : 'Unable to acquire device GPS coordinates for this capture.',
      );
      setIsSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Session Quick Capture"
      onClick={() => {
        stopWebCamera();
        onClose();
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.18 } }}
        exit={{ opacity: 0, scale: 0.96, y: 10, transition: { duration: 0.12 } }}
        className="squircle-panel flex max-h-[88dvh] w-full max-w-[392px] flex-col overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] p-5 text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[18px] font-semibold leading-tight">
              Quick Capture
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[var(--clipmax-fg-muted)]">
              Creates a georeferenced field pin locally
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Quick Capture"
            onClick={() => {
              stopWebCamera();
              onClose();
            }}
            className="circle-control flex h-9 w-9 shrink-0 items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* Session selector when >1 active session exists */}
        {activeSessions.length > 1 ? (
          <label className="mt-3 flex flex-col gap-1">
            <span className="text-[11.5px] font-medium text-[var(--clipmax-fg-muted)]">
              Assign to active session
            </span>
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="squircle-row min-h-[38px] w-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-3 text-[13px] text-[var(--clipmax-fg-primary)] focus:outline-none"
            >
              <option value="">Select active session…</option>
              {activeSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
        ) : activeSessions.length === 1 ? (
          <p className="mt-2.5 text-[12px] text-[var(--clipmax-fg-muted)]">
            Session:{' '}
            <span className="font-medium text-[var(--clipmax-fg-primary)]">
              {activeSessions[0].title}
            </span>
          </p>
        ) : (
          <div className="squircle-card mt-3 border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-primary)] px-3 py-2 text-[12px] text-[var(--clipmax-fg-primary)]">
            No active session found. Start a session before submitting Quick
            Capture.
          </div>
        )}

        {/* Three independent section tabs */}
        <div className="mt-3.5 grid grid-cols-3 gap-1 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] p-1">
          {(
            [
              { id: 'note', label: 'Note', icon: FileText, active: note.trim().length > 0 },
              { id: 'contact', label: 'Contact', icon: Users, active: Boolean(contactDraft) },
              { id: 'camera', label: 'Camera', icon: Camera, active: Boolean(photo) },
            ] as const
          ).map(({ id, label, icon: Icon, active }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`inline-flex h-9 items-center justify-center gap-1 rounded-full text-[12.5px] font-medium transition-colors ${
                section === id
                  ? 'bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                  : 'text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              <span>{label}</span>
              {active ? (
                <Check
                  className="h-3 w-3 shrink-0 text-[var(--clipmax-fg-primary)]"
                  strokeWidth={2.5}
                  aria-label="included"
                />
              ) : null}
            </button>
          ))}
        </div>

        {/* Active section content */}
        <div className="mt-3.5 flex min-h-[172px] flex-1 flex-col overflow-y-auto">
          {section === 'note' ? (
            <div className="flex flex-col gap-2">
              <textarea
                rows={5}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Write a short field note (optional)…"
                aria-label="Short field note"
                className="squircle-card w-full resize-none border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] p-3 text-[14px] leading-snug text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-subtle)] focus:border-[var(--clipmax-border-strong)] focus:outline-none"
              />
              {note ? (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setNote('')}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={2} />
                    <span>Clear note</span>
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {section === 'contact' ? (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setContactMode('manual')}
                  className={`flex-1 rounded-full border py-1.5 text-[12px] font-medium transition-colors ${
                    contactMode === 'manual'
                      ? 'border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                      : 'border-[var(--clipmax-border-subtle)] bg-transparent text-[var(--clipmax-fg-muted)]'
                  }`}
                >
                  Manual Entry
                </button>
                <button
                  type="button"
                  disabled={pickingContact}
                  onClick={() => {
                    setContactMode('picker');
                    void handlePickNativeContact();
                  }}
                  className={`inline-flex flex-1 items-center justify-center gap-1 rounded-full border py-1.5 text-[12px] font-medium transition-colors ${
                    contactMode === 'picker'
                      ? 'border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                      : 'border-[var(--clipmax-border-subtle)] bg-transparent text-[var(--clipmax-fg-muted)]'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{pickingContact ? 'Opening…' : 'Pick Contact'}</span>
                </button>
              </div>

              <input
                type="text"
                maxLength={80}
                value={contactName}
                onChange={(e) => {
                  setContactName(e.target.value);
                  setContactSource('manual');
                }}
                placeholder="Contact name"
                className="squircle-row min-h-[40px] border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-3 text-[13.5px] text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-subtle)] focus:outline-none"
              />
              <input
                type="tel"
                maxLength={40}
                value={contactPhone}
                onChange={(e) => {
                  setContactPhone(e.target.value);
                  setContactSource('manual');
                }}
                placeholder="Phone number"
                className="squircle-row font-mono-tabular min-h-[40px] border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-3 text-[13.5px] text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-subtle)] focus:outline-none"
              />
              <input
                type="text"
                maxLength={120}
                value={contactDetails}
                onChange={(e) => setContactDetails(e.target.value)}
                placeholder="Role or extra detail (optional)"
                className="squircle-row min-h-[40px] border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-3 text-[13.5px] text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-subtle)] focus:outline-none"
              />
              {contactDraft ? (
                <div className="flex items-center justify-between text-[11.5px] text-[var(--clipmax-fg-muted)]">
                  <span>
                    Source:{' '}
                    {contactSource === 'device-picker'
                      ? 'Device contact picker'
                      : 'Manual entry'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setContactName('');
                      setContactPhone('');
                      setContactDetails('');
                      setContactSource('manual');
                    }}
                    className="font-medium hover:text-[var(--clipmax-fg-primary)]"
                  >
                    Clear
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {section === 'camera' ? (
            <div className="flex flex-col gap-2.5">
              {photo ? (
                <div className="flex flex-col gap-2">
                  <div className="squircle-card overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)]">
                    <img
                      src={photo.dataUrl}
                      alt="Captured field preview"
                      className="max-h-[210px] w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPhoto(null);
                        void handleOpenCamera();
                      }}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] text-[12.5px] font-medium hover:bg-[var(--clipmax-surface-secondary)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>Retake</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhoto(null)}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--clipmax-border-subtle)] bg-transparent text-[12.5px] font-medium text-[var(--clipmax-fg-muted)] hover:bg-[var(--clipmax-surface-primary)] hover:text-[var(--clipmax-fg-primary)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>Discard</span>
                    </button>
                  </div>
                </div>
              ) : isWebCameraActive ? (
                <div className="flex flex-col gap-2">
                  <div className="squircle-card relative overflow-hidden border border-[var(--clipmax-border-subtle)] bg-black">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className="max-h-[210px] w-full object-cover"
                    />
                  </div>
                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const nextMode =
                          facingMode === 'environment' ? 'user' : 'environment';
                        setFacingMode(nextMode);
                        void startWebLivePreview(nextMode);
                      }}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-3.5 text-[12px] font-medium"
                    >
                      <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>Flip</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSnapWebFrame}
                      aria-label="Capture photo"
                      className="flex h-12 w-12 items-center justify-center rounded-full border-4 border-[var(--clipmax-surface-secondary)] bg-[#E8EAED]"
                    />
                    <button
                      type="button"
                      onClick={stopWebCamera}
                      className="inline-flex h-10 items-center rounded-full border border-[var(--clipmax-border-subtle)] bg-transparent px-3.5 text-[12px] font-medium text-[var(--clipmax-fg-muted)]"
                    >
                      Stop
                    </button>
                  </div>
                </div>
              ) : (
                <div className="squircle-card flex flex-col items-center justify-center gap-3 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] px-4 py-7 text-center">
                  <Camera
                    className="h-7 w-7 text-[var(--clipmax-fg-muted)]"
                    strokeWidth={1.7}
                  />
                  <p className="text-[12.5px] leading-snug text-[var(--clipmax-fg-muted)]">
                    {nativeAndroid
                      ? 'Opens the embedded in-app CameraX preview without leaving FIELD-I.'
                      : 'Opens an in-app live camera preview inside this modal.'}
                  </p>
                  <button
                    type="button"
                    disabled={cameraBusy}
                    onClick={() => void handleOpenCamera()}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-5 text-[13px] font-medium text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)] disabled:opacity-60"
                  >
                    {cameraBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                    ) : (
                      <Camera className="h-4 w-4" strokeWidth={2} />
                    )}
                    <span>Open In-App Camera</span>
                  </button>
                </div>
              )}

              {cameraError ? (
                <p
                  role="alert"
                  className="text-[12px] leading-snug text-[var(--clipmax-fg-primary)]"
                >
                  {cameraError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Submission preview & errors */}
        <div className="mt-3 flex flex-col gap-2 border-t border-[var(--clipmax-border-subtle)] pt-3">
          <p className="text-[11.5px] text-[var(--clipmax-fg-muted)]">
            {includedParts.length > 0
              ? `Will save: ${includedParts.join(' · ')}`
              : 'Add at least one item (Note, Contact, or Camera).'}
          </p>

          {error ? (
            <div
              role="alert"
              className="squircle-card flex items-start gap-2 border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-primary)] px-3 py-2 text-[12px] text-[var(--clipmax-fg-primary)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
              <span>{error}</span>
            </div>
          ) : null}

          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] px-5 text-[14.5px] font-semibold text-[var(--clipmax-cta-inverted-fg)] transition-colors hover:bg-[var(--clipmax-cta-inverted-bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                <span>Acquiring GPS & Saving…</span>
              </>
            ) : (
              <span>Save Field Pin</span>
            )}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
