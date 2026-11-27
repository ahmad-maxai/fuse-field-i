import { useEffect } from 'react';
import { motion } from 'motion/react';
import {
  SETTINGS_PINNED_FOOTER_CATEGORY,
  SETTINGS_SCROLLABLE_CATEGORIES,
} from '../../data/settingsCategories';
import { FloatingSurface } from '../ui';
import { SettingsFooter } from './SettingsFooter';
import { SettingsHeader } from './SettingsHeader';
import { SettingsMenu } from './SettingsMenu';

export interface SettingsOverlayProps {
  onClose: () => void;
}

export function SettingsOverlay({ onClose }: SettingsOverlayProps) {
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
      aria-label="Settings"
      initial={{ opacity: 0, scale: 0.98, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98, y: 8 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-40 flex items-center justify-center pt-[max(20px,calc(var(--safe-top)+16px))] pb-[max(20px,calc(var(--safe-bottom)+16px))] pl-[max(20px,calc(var(--safe-left)+16px))] pr-[max(20px,calc(var(--safe-right)+16px))]"
    >
      <FloatingSurface
        rounded="panel"
        className="flex h-auto max-h-[min(86dvh,680px)] w-full max-w-[380px] flex-col overflow-hidden bg-[#303134]/98"
      >
        <SettingsHeader onClose={onClose} />
        <SettingsMenu items={SETTINGS_SCROLLABLE_CATEGORIES} />
        <SettingsFooter item={SETTINGS_PINNED_FOOTER_CATEGORY} />
      </FloatingSurface>
    </motion.div>
  );
}
