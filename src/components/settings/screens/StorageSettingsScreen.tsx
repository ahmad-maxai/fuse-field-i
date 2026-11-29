import { useState } from 'react';
import {
  SettingsActionRow,
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
} from '../shared';

export function StorageSettingsScreen() {
  const [cleanupFeedback, setCleanupFeedback] = useState<string | null>(null);

  return (
    <>
      <SettingsPrototypeNote>
        UI-first prototype. Local database storage and real record deletion are
        inactive; values reflect preview fixtures only.
      </SettingsPrototypeNote>

      <SettingsSection title="Storage Overview">
        <SettingsInfoRow
          label="Local storage usage"
          description="No persistent field database attached in UI preview"
          value="Preview only"
        />
        <SettingsInfoRow
          label="Storage availability"
          description="Device capacity will be read during native integration"
          value="Pending integration"
        />
      </SettingsSection>

      <SettingsSection title="Stored Field Records">
        <SettingsInfoRow
          label="Stored field observations"
          description="Observation entries associated with field sessions"
          value="Sample fixtures"
        />
        <SettingsInfoRow
          label="Waypoints and routes"
          description="Geospatial route geometry reserved for map layers"
          value="Layer-aligned"
        />
        <SettingsInfoRow
          label="Session records"
          description="Total session records currently shown in preview"
          value="2 entries"
          monoValue
        />
        <SettingsInfoRow
          label="Synchronized data"
          description="Records verified as synchronized in preview"
          value="1 entry"
          monoValue
        />
        <SettingsInfoRow
          label="Unsynchronized data"
          description="Protected from automatic retention cleanup"
          value="1 entry"
          monoValue
        />
      </SettingsSection>

      <SettingsSection title="Data Retention & Cleanup">
        <SettingsExpandableRow
          label="Data retention policy"
          summary="Protected retention rule for unsynchronized data"
        >
          Automatic retention cleanup must never delete unsynchronized records.
          Retention deletion applies strictly to eligible synchronized records.
        </SettingsExpandableRow>
        <SettingsActionRow
          label="Eligible synchronized-record deletion"
          description="Inspect synchronized records eligible for manual or policy cleanup"
          actionLabel="Review"
          feedback={cleanupFeedback}
          onAction={() =>
            setCleanupFeedback(
              '1 synchronized sample record shown in preview. No actual deletion is performed in this UI-first build; unsynchronized records remain protected.',
            )
          }
        />
      </SettingsSection>
    </>
  );
}
