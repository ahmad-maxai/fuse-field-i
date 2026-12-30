import { useEffect, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Crosshair,
  Eye,
  Loader2,
  LocateFixed,
  MapPin,
  X,
} from 'lucide-react';
import {
  formatCoordinates,
  type FieldPinLocationSource,
} from '../../services/fieldPins';
import { getCurrentDevicePosition } from '../../services/locationService';
import type { SessionRecord } from '../../services/sessionLifecycle';

export interface CreatePinSubmitPayload {
  kind: 'waypoint' | 'observation';
  title: string;
  note?: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  locationSource: FieldPinLocationSource;
  sessionId: string | null;
}

export interface CreatePinModalProps {
  sessions: readonly SessionRecord[];
  initialKind?: 'waypoint' | 'observation';
  pickedCoords?: { latitude: number; longitude: number } | null;
  onRequestMapPick: (currentDraft: {
    kind: 'waypoint' | 'observation';
    title: string;
    note: string;
    sessionId: string;
  }) => void;
  initialDraft?: {
    kind: 'waypoint' | 'observation';
    title: string;
    note: string;
    sessionId: string;
  } | null;
  onClose: () => void;
  onSavePin: (payload: CreatePinSubmitPayload) => Promise<void>;
}

export function CreatePinModal({
  sessions,
  initialKind = 'waypoint',
  pickedCoords = null,
  onRequestMapPick,
  initialDraft = null,
  onClose,
  onSavePin,
}: CreatePinModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const activeSessions = sessions.filter((s) => s.status === 'active');
  const defaultSessionId =
    initialDraft?.sessionId ??
    (activeSessions.length === 1 ? activeSessions[0].id : '');

  const [kind, setKind] = useState<'waypoint' | 'observation'>(
    initialDraft?.kind ?? initialKind,
  );
  const [title, setTitle] = useState(initialDraft?.title ?? '');
  const [note, setNote] = useState(initialDraft?.note ?? '');
  const [sessionId, setSessionId] = useState<string>(defaultSessionId);
  const [locationSource, setLocationSource] = useState<FieldPinLocationSource>(
    pickedCoords ? 'map-pick' : 'device-gps',
  );
  const [isAcquiring, setIsAcquiring] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (pickedCoords) {
      setLocationSource('map-pick');
      setError(null);
    }
  }, [pickedCoords]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (kind === 'observation' && !title.trim()) {
      setError('Enter a title or label for this observation.');
      return;
    }

    let latitude: number;
    let longitude: number;
    let accuracyMeters: number | null = null;

    if (locationSource === 'map-pick') {
      if (!pickedCoords) {
        setError('Tap a location on the map first or switch to Current GPS.');
        return;
      }
      latitude = pickedCoords.latitude;
      longitude = pickedCoords.longitude;
    } else {
      setIsAcquiring(true);
      try {
        const fix = await getCurrentDevicePosition({
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 5000,
        });
        latitude = fix.latitude;
        longitude = fix.longitude;
        accuracyMeters = fix.accuracyMeters;
      } catch (err) {
        setIsAcquiring(false);
        setError(
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Unable to acquire your current GPS position.',
        );
        return;
      }
      setIsAcquiring(false);
    }

    setIsSaving(true);
    try {
      await onSavePin({
        kind,
        title: title.trim(),
        note: kind === 'observation' ? note.trim() || undefined : undefined,
        latitude,
        longitude,
        accuracyMeters,
        locationSource,
        sessionId: sessionId || null,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save record locally.',
      );
      setIsSaving(false);
    }
  }

  const busy = isAcquiring || isSaving;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add Waypoint or Field Observation"
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/55 p-4 backdrop-blur-[2px]"
    >
      <motion.form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.18 } }}
        exit={{ opacity: 0, scale: 0.96, y: 8, transition: { duration: 0.12 } }}
        className="squircle-panel flex max-h-[86dvh] w-full max-w-[380px] flex-col overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] p-5 text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[18px] font-semibold leading-tight">
            {kind === 'waypoint' ? 'New Waypoint' : 'New Observation'}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="circle-control flex h-9 w-9 items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        {/* Kind selector: Waypoint vs Observation */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] p-1">
          <button
            type="button"
            onClick={() => {
              setKind('waypoint');
              setError(null);
            }}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-full text-[13px] font-medium transition-colors ${
              kind === 'waypoint'
                ? 'bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                : 'text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Waypoint</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setKind('observation');
              setError(null);
            }}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-full text-[13px] font-medium transition-colors ${
              kind === 'observation'
                ? 'bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                : 'text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
            }`}
          >
            <Eye className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Observation</span>
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3 overflow-y-auto">
          {/* Name / Title */}
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-[var(--clipmax-fg-muted)]">
              {kind === 'waypoint' ? 'Name (optional)' : 'Title or label'}
            </span>
            <input
              type="text"
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === 'waypoint'
                  ? 'e.g. Gate 3 Checkpoint'
                  : 'e.g. Culvert drainage blocked'
              }
              className="squircle-row min-h-[42px] w-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-3 py-2 text-[14px] text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-subtle)] focus:border-[var(--clipmax-border-strong)] focus:outline-none"
            />
          </label>

          {/* Optional observation notes */}
          {kind === 'observation' ? (
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[var(--clipmax-fg-muted)]">
                Notes (optional)
              </span>
              <textarea
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add field details or observations…"
                className="squircle-card w-full resize-none border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-3 py-2 text-[13.5px] text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-subtle)] focus:border-[var(--clipmax-border-strong)] focus:outline-none"
              />
            </label>
          ) : null}

          {/* Location Source */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-[var(--clipmax-fg-muted)]">
              Location source
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setLocationSource('device-gps');
                  setError(null);
                }}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors ${
                  locationSource === 'device-gps'
                    ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                    : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)]'
                }`}
              >
                <LocateFixed className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Current GPS</span>
              </button>
              <button
                type="button"
                onClick={() => onRequestMapPick({ kind, title, note, sessionId })}
                className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors ${
                  locationSource === 'map-pick'
                    ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                    : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)]'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{pickedCoords ? 'Change on Map' : 'Pick on Map'}</span>
              </button>
            </div>
            {locationSource === 'map-pick' && pickedCoords ? (
              <p className="font-mono-tabular text-[11.5px] text-[var(--clipmax-fg-muted)]">
                Selected: {formatCoordinates(pickedCoords.latitude, pickedCoords.longitude)}
              </p>
            ) : null}
          </div>

          {/* Session association (standalone or any session) */}
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-[var(--clipmax-fg-muted)]">
              Session association
            </span>
            <select
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
              className="squircle-row min-h-[42px] w-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-3 py-2 text-[13.5px] text-[var(--clipmax-fg-primary)] focus:border-[var(--clipmax-border-strong)] focus:outline-none"
            >
              <option value="">Standalone (no session)</option>
              {sessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {session.title} ({session.status})
                </option>
              ))}
            </select>
          </label>

          {error ? (
            <div
              role="alert"
              className="squircle-card flex items-start gap-2 border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-primary)] px-3 py-2 text-[12px] text-[var(--clipmax-fg-primary)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
              <span>{error}</span>
            </div>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={busy}
          className="mt-4 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] px-5 text-[14.5px] font-semibold text-[var(--clipmax-cta-inverted-fg)] transition-colors hover:bg-[var(--clipmax-cta-inverted-bg-hover)] disabled:opacity-65"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
              <span>{isAcquiring ? 'Acquiring GPS…' : 'Saving…'}</span>
            </>
          ) : (
            <span>
              {kind === 'waypoint' ? 'Save Waypoint' : 'Save Observation'}
            </span>
          )}
        </button>
      </motion.form>
    </div>
  );
}
