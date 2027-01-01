import {
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsSection,
} from '../shared';

export interface DevicesSettingsScreenProps {
  nativeSupported: boolean;
}

export function DevicesSettingsScreen({
  nativeSupported,
}: DevicesSettingsScreenProps) {
  return (
    <>
      <SettingsSection title="Active Runtime">
        <SettingsInfoRow
          label="Environment"
          description="Current execution platform for this build"
          value={nativeSupported ? 'Android App' : 'Web Preview'}
        />
        <SettingsInfoRow
          label="External paired devices"
          description="Bluetooth or external GNSS receivers"
          value="None paired"
        />
      </SettingsSection>

      <SettingsSection title="Device Pairing">
        <SettingsExpandableRow
          label="External hardware support"
          summary="Current pairing capabilities"
        >
          <p>
            External GNSS receivers and Bluetooth field peripherals are not
            paired in this version. All location, motion, and network telemetry
            comes directly from the current device&apos;s built-in sensors.
          </p>
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
