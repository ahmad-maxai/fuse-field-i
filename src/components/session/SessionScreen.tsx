import { SESSION_HISTORY_GROUPS } from '../../data/sessionVisualFixtures';
import { SessionBottomSheet } from './SessionBottomSheet';

export function SessionScreen() {
  return <SessionBottomSheet groups={SESSION_HISTORY_GROUPS} />;
}
