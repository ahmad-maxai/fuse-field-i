import { useState } from 'react';
import {
  SettingsActionRow,
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
} from '../shared';

export function SyncSettingsScreen() {
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);
  const [syncStatusLabel, setSyncStatusLabel] = useState('Preview ready');

  function handleRetrySync() {
    setSyncStatusLabel('Prototype retry');
    setRetryFeedback(
      'Prototype retry triggered — backend synchronization is not connected in this UI-first build. Pending records remain untouched.',
    );
  }

  return (
    <>
      <SettingsPrototypeNote>
        UI-first prototype. Backend synchronization is not connected, and
        unsynchronized records are never automatically deleted.
      </SettingsPrototypeNote>

      <SettingsSection title="Status & Connectivity">
        <SettingsInfoRow
          label="Synchronization status"
          description="Current synchronization queue preview state"
          value={syncStatusLabel}
        />
        <SettingsInfoRow
          label="Connectivity status"
          description="Local UI preview without an active backend connection"
          value="Offline preview"
        />
        <SettingsActionRow
          label="Retry synchronization"
          description="Attempt manual sync for pending records (UI prototype)"
          actionLabel="Retry"
          feedback={retryFeedback}
          onAction={handleRetrySync}
        />
      </SettingsSection>

      <SettingsSection title="Sync Queues & History">
        <SettingsInfoRow
          label="Pending records"
          description="Unsynchronized records are never automatically deleted"
          value="1 record"
          monoValue
        />
        <SettingsInfoRow
          label="Successfully synchronized records"
          description="Records marked as synchronized in preview fixtures"
          value="1 record"
          monoValue
        />
        <SettingsInfoRow
          label="Failed synchronization records"
          description="No failed transfers recorded in UI preview"
          value="0 records"
          monoValue
        />
        <SettingsExpandableRow
          label="Synchronization history"
          summary="Preview session transfer log"
        >
          <div className="flex flex-col gap-1.5">
            <p>Session 001 — Synchronized in preview</p>
            <p>Session 002 — Pending synchronization (retained locally)</p>
          </div>
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
