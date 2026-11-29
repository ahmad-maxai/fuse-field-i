import { useState } from 'react';
import {
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
  SettingsToggleRow,
} from '../shared';

export function SessionSettingsScreen() {
  const [allowIndependentSessions, setAllowIndependentSessions] =
    useState(true);
  const [confirmBeforeStop, setConfirmBeforeStop] = useState(true);
  const [continueWhenLocked, setContinueWhenLocked] = useState(true);
  const [allowSynchronizedCleanup, setAllowSynchronizedCleanup] =
    useState(false);

  return (
    <>
      <SettingsPrototypeNote>
        UI-first prototype. Session state and record counters reflect local
        preview fixtures rather than active field capture.
      </SettingsPrototypeNote>

      <SettingsSection title="Active Session Management">
        <SettingsToggleRow
          label="Multiple independent simultaneous sessions"
          description="Allow more than one independent field session at the same time; each session remains isolated"
          checked={allowIndependentSessions}
          onChange={setAllowIndependentSessions}
        />
        <SettingsInfoRow
          label="Active session management"
          description="Sessions are independent and can be reviewed individually in the Session tab"
          value="Independent"
        />
        <SettingsToggleRow
          label="Session recording behaviour"
          description="Prompt before ending an active field session; network monitoring remains active throughout an active session"
          checked={confirmBeforeStop}
          onChange={setConfirmBeforeStop}
        />
        <SettingsToggleRow
          label="Continue recording while screen locked"
          description="UI preference only; background OS recording services are not active in this build"
          checked={continueWhenLocked}
          onChange={setContinueWhenLocked}
        />
      </SettingsSection>

      <SettingsSection title="Session History & Records">
        <SettingsExpandableRow
          label="Session history and record management"
          summary="2 preview session entries (Session 001, Session 002)"
        >
          Session history groups captured entries by date. Media and file
          attachments are deferred to a later phase.
        </SettingsExpandableRow>
        <SettingsInfoRow
          label="Unsynchronized session records"
          description="Protected from automatic deletion until synchronized"
          value="1 pending"
          monoValue
        />
        <SettingsInfoRow
          label="Synchronized session records"
          description="Completed upload records in preview state"
          value="1 synced"
          monoValue
        />
      </SettingsSection>

      <SettingsSection title="Session Retention Management">
        <SettingsToggleRow
          label="Allow synchronized-record retention cleanup"
          description="Retention deletion applies only to synchronized records. Unsynchronized records are never automatically deleted."
          checked={allowSynchronizedCleanup}
          onChange={setAllowSynchronizedCleanup}
        />
        <SettingsInfoRow
          label="Unsynchronized record protection"
          description="Unsynchronized session records are excluded from retention removal"
          value="Always kept"
        />
      </SettingsSection>
    </>
  );
}
