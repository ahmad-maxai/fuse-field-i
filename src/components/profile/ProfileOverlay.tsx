import { useEffect } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { PROFILE_VISUAL_FIXTURE } from '../../data/profileVisualFixtures';
import { FloatingSurface, IconButton } from '../ui';
import { AccountManagementCard } from './AccountManagementCard';
import { AccountStatusCard } from './AccountStatusCard';
import { ProfileHeader } from './ProfileHeader';
import { ProfileInfoCard } from './ProfileInfoCard';

export interface ProfileOverlayProps {
  onClose: () => void;
}

export function ProfileOverlay({ onClose }: ProfileOverlayProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Profile"
      initial={{ opacity: 0, scale: 0.98, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98, y: 8 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-3.5 min-[375px]:gap-4 pt-[max(18px,calc(var(--safe-top)+14px))] pb-[max(18px,calc(var(--safe-bottom)+14px))] pl-[max(20px,calc(var(--safe-left)+16px))] pr-[max(20px,calc(var(--safe-right)+16px))]"
    >
      {/* Main centered floating Profile modal card */}
      <FloatingSurface
        rounded="panel"
        className="flex w-full max-w-[380px] max-h-[min(78dvh,calc(100dvh-116px))] flex-col overflow-hidden bg-[#303134]/98"
      >
        <div className="clipmax-scroll min-h-0 flex-1 overflow-y-auto px-4 py-5 min-[412px]:px-5">
          <div className="flex flex-col gap-3.5">
            <ProfileHeader userId={PROFILE_VISUAL_FIXTURE.userId} />

            <ProfileInfoCard
              name={PROFILE_VISUAL_FIXTURE.name}
              email={PROFILE_VISUAL_FIXTURE.email}
            />

            <AccountManagementCard />

            <AccountStatusCard items={PROFILE_VISUAL_FIXTURE.statusItems} />
          </div>
        </div>
      </FloatingSurface>

      {/* Detached circular close button beneath the modal card */}
      <IconButton
        surface="floating"
        size="lg"
        label="Close Profile"
        onClick={onClose}
        className="shrink-0 bg-[#303134]/98"
      >
        <X className="h-5 w-5 text-[#E8EAED]" strokeWidth={2} />
      </IconButton>
    </motion.div>
  );
}
