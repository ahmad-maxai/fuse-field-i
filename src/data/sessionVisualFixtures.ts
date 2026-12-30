/**
 * Compatibility re-exports pointing at the real persistent session model.
 * Prototype fixture records (`INITIAL_SESSION_RECORDS`) have been retired so
 * only genuine on-device IndexedDB records are displayed in Session screens.
 */
export {
  formatSessionDateTimeLabel as formatNewSessionDateTimeLabel,
  getNextSessionIdentity,
  groupSessionsByDate,
  type NextSessionIdentity,
  type SessionDateGroupData,
  type SessionRecord,
  type SessionStatus,
  type SessionSyncState,
} from '../services/sessionLifecycle';
