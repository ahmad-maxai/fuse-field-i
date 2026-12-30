import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Camera,
  Clock,
  Eye,
  Hash,
  MapPin,
  Phone,
  Users,
  X,
} from 'lucide-react';
import {
  formatCoordinates,
  getFieldPinKindLabel,
  type FieldPinRecord,
} from '../../services/fieldPins';
import { formatSessionDateTimeLabel } from '../../services/sessionLifecycle';

export interface PinDetailModalProps {
  pin: FieldPinRecord;
  sessionTitle: string | null;
  getPhotoDataUrl: (photoId: string) => Promise<string | null>;
  onClose: () => void;
}

export function PinDetailModal({
  pin,
  sessionTitle,
  getPhotoDataUrl,
  onClose,
}: PinDetailModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setPhotoUrl(null);
    if (pin.photo?.photoId) {
      void getPhotoDataUrl(pin.photo.photoId).then((url) => {
        if (active) setPhotoUrl(url);
      });
    }
    return () => {
      active = false;
    };
  }, [getPhotoDataUrl, pin.photo?.photoId]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const Icon =
    pin.kind === 'waypoint'
      ? MapPin
      : pin.kind === 'quick-capture'
        ? Camera
        : Eye;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${pin.title} details`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.18 } }}
        exit={{ opacity: 0, scale: 0.96, y: 8, transition: { duration: 0.12 } }}
        className="squircle-panel flex max-h-[82dvh] w-full max-w-[368px] flex-col overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] p-5 text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="squircle-row mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)]">
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.85} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[var(--clipmax-fg-muted)]">
                {getFieldPinKindLabel(pin.kind)}
              </p>
              <h2 className="truncate text-[18px] font-semibold leading-snug">
                {pin.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close pin details"
            onClick={onClose}
            className="circle-control flex h-9 w-9 shrink-0 items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-2.5 overflow-y-auto text-[13px]">
          <p className="font-mono-tabular text-[12px] text-[var(--clipmax-fg-muted)]">
            {formatCoordinates(pin.latitude, pin.longitude)}
            {pin.accuracyMeters !== null
              ? ` · ±${Math.round(pin.accuracyMeters)} m`
              : ''}
          </p>

          <p className="flex items-center gap-1.5 text-[12px] text-[var(--clipmax-fg-muted)]">
            <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
            <span className="font-mono-tabular">
              {formatSessionDateTimeLabel(pin.createdAt)}
            </span>
            <span>·</span>
            <span>{sessionTitle ?? 'Standalone'}</span>
          </p>

          {pin.note ? (
            <div className="squircle-card border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] p-3 text-[13px] leading-relaxed text-[var(--clipmax-fg-primary)]">
              {pin.note}
            </div>
          ) : null}

          {pin.contact ? (
            <div className="squircle-card flex flex-col gap-1 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] p-3">
              <p className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--clipmax-fg-primary)]">
                <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
                <span>{pin.contact.name || 'Unnamed contact'}</span>
              </p>
              {pin.contact.phone ? (
                <p className="font-mono-tabular flex items-center gap-1.5 text-[12.5px] text-[var(--clipmax-fg-muted)]">
                  <Phone className="h-3 w-3 shrink-0" strokeWidth={1.85} />
                  <span>{pin.contact.phone}</span>
                </p>
              ) : null}
              {pin.contact.details ? (
                <p className="text-[12px] text-[var(--clipmax-fg-muted)]">
                  {pin.contact.details}
                </p>
              ) : null}
            </div>
          ) : null}

          {pin.potentialUsers !== null ? (
            <div className="squircle-card flex flex-col gap-0.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] p-3">
              <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--clipmax-fg-muted)]">
                <Hash className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                <span>P.U. — Potential Users</span>
              </p>
              <p className="font-mono-tabular text-[19px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
                {pin.potentialUsers}
              </p>
              <p className="text-[11px] leading-snug text-[var(--clipmax-fg-subtle)]">
                Field estimate (individual observation · not confirmed users)
              </p>
            </div>
          ) : null}

          {pin.photo && photoUrl ? (
            <div className="squircle-card overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)]">
              <img
                src={photoUrl}
                alt={`Photograph for ${pin.title}`}
                className="max-h-[240px] w-full object-contain"
              />
            </div>
          ) : null}

          <p className="pt-1 text-[11.5px] text-[var(--clipmax-fg-subtle)]">
            {pin.locationSource === 'map-pick'
              ? 'Location selected on map · Stored locally (Not synced)'
              : 'Recorded from device GPS · Stored locally (Not synced)'}
          </p>
        </div>
      </motion.div>
    </div>
  );
}
