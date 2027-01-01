import {
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
} from '../shared';

export function SecuritySettingsScreen() {
  return (
    <>
      <SettingsPrototypeNote>
        No account or remote authentication service is connected in this build.
        Field data is stored locally on this device and protected by operating
        system permissions.
      </SettingsPrototypeNote>

      <SettingsSection title="Authentication & Access">
        <SettingsInfoRow
          label="Account sign-in"
          description="Remote identity provider is not configured"
          value="Local only"
        />
        <SettingsInfoRow
          label="Cloud credentials"
          description="No passwords or session tokens are transmitted"
          value="None"
        />
        <SettingsInfoRow
          label="Biometric lock"
          description="Not enabled without an account/vault backend"
          value="Unavailable"
        />
      </SettingsSection>

      <SettingsSection title="Device & Privacy Controls">
        <SettingsInfoRow
          label="Network identifier privacy"
          description="Wi-Fi SSID, BSSID, MAC, IMEI, IMSI, and phone numbers are never stored"
          value="Enforced"
        />
        <SettingsExpandableRow
          label="Permission & data protection model"
          summary="How access to location, camera, and telemetry is guarded"
        >
          <p>
            Access to GNSS location, background tracking, floating Quick Capture
            overlay, camera capture, and radio signal metrics is controlled
            directly by Android runtime permissions and browser security
            prompts.
          </p>
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
