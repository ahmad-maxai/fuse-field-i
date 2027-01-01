import {
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
} from '../shared';

export interface SyncSettingsScreenProps {
  unsyncedSessionCount: number;
  unsyncedPinCount: number;
  unsyncedNetworkCount: number;
  failedCount: number;
  syncedCount: number;
}

export function SyncSettingsScreen({
  unsyncedSessionCount,
  unsyncedPinCount,
  unsyncedNetworkCount,
  failedCount,
  syncedCount,
}: SyncSettingsScreenProps) {
  const totalPending =
    unsyncedSessionCount + unsyncedPinCount + unsyncedNetworkCount;

  return (
    <>
      <SettingsPrototypeNote>
        Local-only mode: no remote sync backend is connected in this build. All
        field records remain safely stored on this device until cloud sync is
        configured.
      </SettingsPrototypeNote>

      <SettingsSection title="Synchronization Status">
        <SettingsInfoRow
          label="Sync backend"
          description="Cloud endpoint configuration"
          value="Not connected"
        />
        <SettingsInfoRow
          label="Device mode"
          description="All captures persist locally in IndexedDB"
          value="On-device"
        />
      </SettingsSection>

      <SettingsSection title="Local Sync Queue">
        <SettingsInfoRow
          label="Pending local records"
          description={`${unsyncedSessionCount} sessions · ${unsyncedPinCount} pins · ${unsyncedNetworkCount} network`}
          value={String(totalPending)}
          monoValue
        />
        <SettingsInfoRow
          label="Synced records"
          description="Confirmed remote uploads"
          value={String(syncedCount)}
          monoValue
        />
        <SettingsInfoRow
          label="Failed transfers"
          description="Records requiring retry after sync failure"
          value={String(failedCount)}
          monoValue
        />
        <SettingsExpandableRow
          label="Record safety guarantee"
          summary="Why pending records are never removed automatically"
        >
          <p>
            Storage cleanup guards strictly exclude sessions, pins, photos, and
            network readings that are not marked as synchronized.
          </p>
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
