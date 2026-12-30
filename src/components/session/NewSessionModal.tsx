import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, Clock, Pencil, RotateCcw, X } from 'lucide-react';
import type { NextSessionIdentity } from '../../data/sessionVisualFixtures';
import { FloatingScrollViewport } from '../ui';

export interface CreateSessionInput {
  title: string;
  initialStatus: 'draft' | 'active';
  endTimeLabel?: string;
  targetLabel?: string;
}

export interface NewSessionModalProps {
  nextIdentity: NextSessionIdentity;
  onClose: () => void;
  onCreateSession: (input: CreateSessionInput) => void;
}

type DigitSlots = [string, string, string, string];

const EMPTY_DIGITS: DigitSlots = ['', '', '', ''];

function evaluateTimeDigits(digits: DigitSlots): {
  status: 'empty' | 'incomplete' | 'invalid' | 'valid';
  hh?: string;
  mm?: string;
  isNextDay?: boolean;
  errorMessage?: string;
} {
  const filledCount = digits.filter((digit) => digit !== '').length;
  if (filledCount === 0) {
    return { status: 'empty' };
  }
  if (filledCount < 4) {
    return {
      status: 'incomplete',
      errorMessage: 'Enter all 4 digits (HH:MM) or clear end time.',
    };
  }

  const hhStr = `${digits[0]}${digits[1]}`;
  const mmStr = `${digits[2]}${digits[3]}`;
  const hours = Number.parseInt(hhStr, 10);
  const minutes = Number.parseInt(mmStr, 10);

  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return {
      status: 'invalid',
      errorMessage: 'Use valid 24-hour time (00:00 – 23:59).',
    };
  }

  const now = new Date();
  const currentTotalMinutes = now.getHours() * 60 + now.getMinutes();
  const enteredTotalMinutes = hours * 60 + minutes;
  const isNextDay = enteredTotalMinutes < currentTotalMinutes;

  return {
    status: 'valid',
    hh: hhStr,
    mm: mmStr,
    isNextDay,
  };
}

export function NewSessionModal({
  nextIdentity,
  onClose,
  onCreateSession,
}: NewSessionModalProps) {
  const shouldReduceMotion = useReducedMotion();

  const [isEditingName, setIsEditingName] = useState(false);
  const [savedName, setSavedName] = useState(nextIdentity.defaultTitle);
  const [draftName, setDraftName] = useState(nextIdentity.defaultTitle);
  const [nameError, setNameError] = useState<string | null>(null);

  const [timeDigits, setTimeDigits] = useState<DigitSlots>(EMPTY_DIGITS);
  const [timeSubmittedError, setTimeSubmittedError] = useState<string | null>(
    null,
  );
  const [targetValue, setTargetValue] = useState('');
  const [visualHeight, setVisualHeight] = useState<number | null>(() =>
    typeof window !== 'undefined' && window.visualViewport
      ? Math.round(window.visualViewport.height)
      : null,
  );

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const slotRefs = useRef<Array<HTMLInputElement | null>>([
    null,
    null,
    null,
    null,
  ]);
  const nativeTimeInputRef = useRef<HTMLInputElement | null>(null);

  // Sync visual viewport height so soft keyboard never hides "Start now" or overlaps detached X
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    function handleResize() {
      setVisualHeight(Math.round(vv.height));
    }
    vv.addEventListener('resize', handleResize);
    return () => vv.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (isEditingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [isEditingName]);

  useEffect(() => {
    function handleDocumentKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (isEditingName) {
        event.preventDefault();
        setDraftName(savedName);
        setNameError(null);
        setIsEditingName(false);
        return;
      }
      onClose();
    }

    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => document.removeEventListener('keydown', handleDocumentKeyDown);
  }, [isEditingName, onClose, savedName]);

  const timeEvaluation = useMemo(
    () => evaluateTimeDigits(timeDigits),
    [timeDigits],
  );

  const hasAnyTimeDigit = timeDigits.some((digit) => digit !== '');
  const visibleTimeError =
    timeEvaluation.status === 'invalid'
      ? (timeEvaluation.errorMessage ?? null)
      : timeSubmittedError;

  const nativePickerValue =
    timeEvaluation.status === 'valid' && timeEvaluation.hh && timeEvaluation.mm
      ? `${timeEvaluation.hh}:${timeEvaluation.mm}`
      : '';

  function handleStartEditName() {
    setDraftName(savedName);
    setNameError(null);
    setIsEditingName(true);
  }

  function handleConfirmNameEdit() {
    if (draftName.length > 0 && draftName.trim() === '') {
      setNameError('Session name cannot be whitespace only.');
      nameInputRef.current?.focus();
      return;
    }

    const nextSaved = draftName.trim() || nextIdentity.defaultTitle;
    setSavedName(nextSaved);
    setDraftName(nextSaved);
    setNameError(null);
    setIsEditingName(false);
  }

  function applyDigitSequence(startSlot: number, rawDigits: string) {
    const cleaned = rawDigits.replace(/\D/g, '');
    if (!cleaned) return;

    setTimeDigits((prev) => {
      const next: DigitSlots = [...prev] as DigitSlots;
      let cursor = startSlot;
      for (const ch of cleaned) {
        if (cursor > 3) break;
        next[cursor] = ch;
        cursor += 1;
      }
      return next;
    });
    setTimeSubmittedError(null);

    const nextFocusIndex = Math.min(3, startSlot + cleaned.length);
    if (startSlot + cleaned.length <= 3) {
      slotRefs.current[nextFocusIndex]?.focus();
      slotRefs.current[nextFocusIndex]?.select();
    }
  }

  function handleSlotChange(slotIndex: number, rawValue: string) {
    const digitsOnly = rawValue.replace(/\D/g, '');
    if (!digitsOnly) {
      setTimeDigits((prev) => {
        const next: DigitSlots = [...prev] as DigitSlots;
        next[slotIndex] = '';
        return next;
      });
      setTimeSubmittedError(null);
      return;
    }

    applyDigitSequence(slotIndex, digitsOnly);
  }

  function handleSlotKeyDown(
    slotIndex: number,
    event: ReactKeyboardEvent<HTMLInputElement>,
  ) {
    if (event.key === 'Backspace') {
      if (timeDigits[slotIndex] === '' && slotIndex > 0) {
        event.preventDefault();
        setTimeDigits((prev) => {
          const next: DigitSlots = [...prev] as DigitSlots;
          next[slotIndex - 1] = '';
          return next;
        });
        setTimeSubmittedError(null);
        slotRefs.current[slotIndex - 1]?.focus();
      }
      return;
    }

    if (event.key === 'ArrowLeft' && slotIndex > 0) {
      event.preventDefault();
      slotRefs.current[slotIndex - 1]?.focus();
      slotRefs.current[slotIndex - 1]?.select();
      return;
    }

    if (event.key === 'ArrowRight' && slotIndex < 3) {
      event.preventDefault();
      slotRefs.current[slotIndex + 1]?.focus();
      slotRefs.current[slotIndex + 1]?.select();
    }
  }

  function handleSlotPaste(
    slotIndex: number,
    event: ClipboardEvent<HTMLInputElement>,
  ) {
    const text = event.clipboardData.getData('text');
    const digitsOnly = text.replace(/\D/g, '');
    if (!digitsOnly) return;
    event.preventDefault();
    applyDigitSequence(slotIndex, digitsOnly);
  }

  function handleClearTime() {
    setTimeDigits(EMPTY_DIGITS);
    setTimeSubmittedError(null);
  }

  function handleOpenNativeTimePicker() {
    const input = nativeTimeInputRef.current;
    if (!input) return;
    try {
      const pickerInput = input as HTMLInputElement & {
        showPicker?: () => void;
      };
      if (typeof pickerInput.showPicker === 'function') {
        pickerInput.showPicker();
      } else {
        input.click();
      }
    } catch {
      input.focus();
      input.click();
    }
  }

  function handleNativeTimeChange(value: string) {
    const match = value.match(/^(\d{2}):(\d{2})/);
    if (!match) return;
    setTimeDigits([match[1][0], match[1][1], match[2][0], match[2][1]]);
    setTimeSubmittedError(null);
  }

  function submitWithStatus(initialStatus: 'draft' | 'active') {
    // Validate name (allow empty fallback to default, reject whitespace-only input)
    const activeNameDraft = isEditingName ? draftName : savedName;
    if (activeNameDraft.length > 0 && activeNameDraft.trim() === '') {
      setNameError('Session name cannot be whitespace only.');
      if (!isEditingName) {
        setIsEditingName(true);
      } else {
        nameInputRef.current?.focus();
      }
      return;
    }

    if (
      timeEvaluation.status === 'incomplete' ||
      timeEvaluation.status === 'invalid'
    ) {
      setTimeSubmittedError(
        timeEvaluation.errorMessage ?? 'Enter a valid 24-hour time (HH:MM).',
      );
      const firstEmpty = timeDigits.findIndex((digit) => digit === '');
      const focusIdx = firstEmpty >= 0 ? firstEmpty : 0;
      slotRefs.current[focusIdx]?.focus();
      return;
    }

    const finalTitle = activeNameDraft.trim() || nextIdentity.defaultTitle;
    const finalEndTimeLabel =
      timeEvaluation.status === 'valid' && timeEvaluation.hh && timeEvaluation.mm
        ? timeEvaluation.isNextDay
          ? `${timeEvaluation.hh}:${timeEvaluation.mm} (+1d)`
          : `${timeEvaluation.hh}:${timeEvaluation.mm}`
        : undefined;
    const trimmedTarget = targetValue.trim();

    onCreateSession({
      title: finalTitle,
      initialStatus,
      endTimeLabel: finalEndTimeLabel,
      targetLabel: trimmedTarget || undefined,
    });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submitWithStatus('active');
  }

  const slotLabels = [
    'End hour tens',
    'End hour ones',
    'End minute tens',
    'End minute ones',
  ] as const;

  const modalMaxHeight = visualHeight
    ? `${Math.max(260, visualHeight - 108)}px`
    : 'calc(100dvh - var(--safe-top) - var(--safe-bottom) - 116px)';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Start New Session"
      onClick={onClose}
      className="fixed inset-0 z-40 flex flex-col items-center justify-start bg-black/55 pt-[clamp(20px,10dvh,88px)] pb-[calc(var(--safe-bottom)+20px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)] backdrop-blur-[2px]"
    >
      <div className="flex w-full max-w-[368px] flex-col items-center gap-4">
        <motion.form
          onSubmit={handleSubmit}
          onClick={(event) => event.stopPropagation()}
          style={{ maxHeight: modalMaxHeight }}
          initial={
            shouldReduceMotion
              ? { opacity: 0 }
              : { opacity: 0, scale: 0.96, y: 12 }
          }
          animate={
            shouldReduceMotion
              ? { opacity: 1, transition: { duration: 0.14 } }
              : {
                  opacity: 1,
                  scale: 1,
                  y: 0,
                  transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
                }
          }
          exit={
            shouldReduceMotion
              ? { opacity: 0, transition: { duration: 0.1 } }
              : {
                  opacity: 0,
                  scale: 0.96,
                  y: 10,
                  transition: { duration: 0.14, ease: 'easeIn' },
                }
          }
          className="squircle-panel flex w-full flex-col overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-modal-surface)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
        >
          <FloatingScrollViewport
            fadeSurface="modal"
            className="min-h-0 flex-auto"
            contentClassName="px-5 py-6 min-[390px]:px-6"
          >
            <div className="flex flex-col gap-5">
          {/* Row 1: Editable Session Name with trailing pencil */}
          <div className="flex flex-col gap-1.5">
            {isEditingName ? (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="new-session-name-input"
                  className="shrink-0 text-[15px] font-medium text-[var(--clipmax-fg-muted)]"
                >
                  Name:
                </label>
                <input
                  ref={nameInputRef}
                  id="new-session-name-input"
                  aria-label="Session name"
                  type="text"
                  maxLength={80}
                  value={draftName}
                  placeholder={nextIdentity.defaultTitle}
                  onChange={(event) => {
                    setDraftName(event.target.value);
                    if (nameError) setNameError(null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      handleConfirmNameEdit();
                    }
                  }}
                  aria-invalid={nameError ? 'true' : undefined}
                  className="min-h-[40px] min-w-0 flex-1 rounded-[10px] border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-field-surface)] px-3 py-1.5 text-[16px] font-semibold text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-subtle)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
                />
                <button
                  type="button"
                  aria-label="Confirm session name"
                  onClick={handleConfirmNameEdit}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Check className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
                  <span className="shrink-0 text-[15px] font-medium text-[var(--clipmax-fg-muted)]">
                    Name:
                  </span>
                  <button
                    type="button"
                    onClick={handleStartEditName}
                    title={savedName}
                    aria-label={`Session name: ${savedName}. Tap to edit`}
                    className="min-w-0 flex-1 truncate border-b border-[var(--clipmax-border-strong)] pb-0.5 text-left text-[17px] font-semibold text-[var(--clipmax-fg-primary)] transition-colors hover:border-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                  >
                    {savedName}
                  </button>
                </div>
                <button
                  type="button"
                  aria-label="Edit session name"
                  onClick={handleStartEditName}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-transparent text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Pencil className="h-[18px] w-[18px]" strokeWidth={1.9} />
                </button>
              </div>
            )}

            {nameError ? (
              <p
                role="alert"
                className="text-[12px] font-medium text-[var(--clipmax-fg-primary)]"
              >
                {nameError}
              </p>
            ) : null}
          </div>

          {/* Row 2: Optional 4-digit end time (-- -- : -- --) */}
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  id="new-session-end-at-label"
                  className="shrink-0 text-[15px] font-medium text-[var(--clipmax-fg-muted)]"
                >
                  end at:
                </span>

                <div
                  role="group"
                  aria-labelledby="new-session-end-at-label"
                  className="flex items-center gap-1.5"
                >
                  {[0, 1].map((idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        slotRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={2}
                      value={timeDigits[idx]}
                      placeholder="–"
                      aria-label={slotLabels[idx]}
                      aria-invalid={visibleTimeError ? 'true' : undefined}
                      onChange={(event) =>
                        handleSlotChange(idx, event.target.value)
                      }
                      onKeyDown={(event) => handleSlotKeyDown(idx, event)}
                      onPaste={(event) => handleSlotPaste(idx, event)}
                      onFocus={(event) => event.currentTarget.select()}
                      className="font-mono-tabular h-[42px] w-[34px] rounded-[9px] border border-[var(--clipmax-border-control)] bg-[var(--clipmax-field-surface)] text-center text-[17px] font-semibold text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-subtle)] transition-colors focus:border-[var(--clipmax-border-strong)] focus:bg-[var(--clipmax-field-surface-focus)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] min-[375px]:w-[36px]"
                    />
                  ))}

                  <span
                    aria-hidden="true"
                    className="font-mono-tabular px-0.5 text-[18px] font-semibold text-[var(--clipmax-fg-muted)]"
                  >
                    :
                  </span>

                  {[2, 3].map((idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        slotRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={2}
                      value={timeDigits[idx]}
                      placeholder="–"
                      aria-label={slotLabels[idx]}
                      aria-invalid={visibleTimeError ? 'true' : undefined}
                      onChange={(event) =>
                        handleSlotChange(idx, event.target.value)
                      }
                      onKeyDown={(event) => handleSlotKeyDown(idx, event)}
                      onPaste={(event) => handleSlotPaste(idx, event)}
                      onFocus={(event) => event.currentTarget.select()}
                      className="font-mono-tabular h-[42px] w-[34px] rounded-[9px] border border-[var(--clipmax-border-control)] bg-[var(--clipmax-field-surface)] text-center text-[17px] font-semibold text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-subtle)] transition-colors focus:border-[var(--clipmax-border-strong)] focus:bg-[var(--clipmax-field-surface-focus)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] min-[375px]:w-[36px]"
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1">
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Open time picker"
                    onClick={handleOpenNativeTimePicker}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-transparent text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-primary)] hover:text-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
                  >
                    <Clock className="h-[17px] w-[17px]" strokeWidth={1.9} />
                  </button>
                  <input
                    ref={nativeTimeInputRef}
                    type="time"
                    tabIndex={-1}
                    aria-hidden="true"
                    value={nativePickerValue}
                    onChange={(event) =>
                      handleNativeTimeChange(event.target.value)
                    }
                    className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
                  />
                </div>

                {hasAnyTimeDigit ? (
                  <button
                    type="button"
                    aria-label="Clear end time"
                    onClick={handleClearTime}
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary-soft)] px-2.5 text-[11.5px] font-medium text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-primary)] hover:text-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
                  >
                    <RotateCcw className="h-3 w-3" strokeWidth={2} />
                    <span>Clear</span>
                  </button>
                ) : null}
              </div>
            </div>

            {visibleTimeError ? (
              <p
                role="alert"
                className="text-[12px] font-medium text-[var(--clipmax-fg-primary)]"
              >
                {visibleTimeError}
              </p>
            ) : timeEvaluation.status === 'valid' &&
              timeEvaluation.isNextDay ? (
              <p className="text-[12px] font-medium text-[var(--clipmax-fg-muted)]">
                Scheduled for tomorrow (+1d) at {timeEvaluation.hh}:
                {timeEvaluation.mm}
              </p>
            ) : null}
          </div>

          {/* Row 3: Optional target input */}
          <div className="flex items-center gap-2.5">
            <label
              htmlFor="new-session-target-input"
              className="shrink-0 text-[15px] font-medium text-[var(--clipmax-fg-muted)]"
            >
              set target:
            </label>
            <input
              id="new-session-target-input"
              type="text"
              maxLength={48}
              value={targetValue}
              placeholder="Optional"
              onChange={(event) => setTargetValue(event.target.value)}
              className="min-h-[42px] min-w-0 flex-1 rounded-[12px] border border-[var(--clipmax-border-control)] bg-[var(--clipmax-field-surface)] px-3.5 py-2 text-[14.5px] font-medium text-[var(--clipmax-fg-primary)] placeholder:text-[var(--clipmax-fg-subtle)] transition-colors focus:border-[var(--clipmax-border-strong)] focus:bg-[var(--clipmax-field-surface-focus)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
            />
          </div>

          {/* Row 4: Theme-inverted Start now primary CTA + optional Save as draft */}
          <div className="flex flex-col items-center gap-2 pt-1">
            <button
              type="submit"
              className="inline-flex min-h-[48px] w-full max-w-[264px] items-center justify-center rounded-full border border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] px-6 py-2.5 text-[15.5px] font-semibold whitespace-nowrap text-[var(--clipmax-cta-inverted-fg)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-cta-inverted-bg-hover)] active:bg-[var(--clipmax-cta-inverted-bg-active)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
            >
              Start now
            </button>
            <button
              type="button"
              onClick={() => submitWithStatus('draft')}
              className="inline-flex min-h-[38px] items-center justify-center rounded-full border border-transparent px-4 py-1.5 text-[13px] font-medium text-[var(--clipmax-fg-muted)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary)] hover:text-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
            >
              Save as draft
            </button>
          </div>
            </div>
          </FloatingScrollViewport>
        </motion.form>

        {/* Detached 54dp circular close control centered below modal */}
        <motion.button
          type="button"
          aria-label="Close new session modal"
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
          initial={
            shouldReduceMotion
              ? { opacity: 0 }
              : { opacity: 0, scale: 0.9, y: 8 }
          }
          animate={
            shouldReduceMotion
              ? { opacity: 1, transition: { duration: 0.14 } }
              : {
                  opacity: 1,
                  scale: 1,
                  y: 0,
                  transition: {
                    duration: 0.2,
                    delay: 0.04,
                    ease: [0.16, 1, 0.3, 1],
                  },
                }
          }
          exit={
            shouldReduceMotion
              ? { opacity: 0, transition: { duration: 0.1 } }
              : { opacity: 0, scale: 0.9, y: 8, transition: { duration: 0.13 } }
          }
          className="circle-control flex h-[54px] w-[54px] shrink-0 items-center justify-center border border-[var(--clipmax-border-control)] bg-[var(--clipmax-close-surface)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary)] active:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          <X className="h-[22px] w-[22px]" strokeWidth={2} />
        </motion.button>
      </div>
    </div>
  );
}
