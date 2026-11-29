import { useState } from 'react';
import {
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
  SettingsToggleRow,
} from '../shared';

export function GpsSettingsScreen() {
  const [automaticRecording, setAutomaticRecording] = useState(true);
  const [preferHighPrecision, setPreferHighPrecision] = useState(true);
  const [backgroundOperation, setBackgroundOperation] = useState(true);

  return (
    <>
      <SettingsPrototypeNote>
        UI-first prototype. GPS capture, accuracy preferences, and background
        location services are not connected to device GNSS hardware.
      </SettingsPrototypeNote>

      <SettingsSection title="GPS Recording">
        <SettingsToggleRow
          label="Automatic GPS recording"
          description="Enabled by default when a field session is active (UI prototype preference)"
          checked={automaticRecording}
          onChange={setAutomaticRecording}
        />
        <SettingsInfoRow
          label="GPS recording status"
          description="No live location sensor active in this UI build"
          value="Preview idle"
        />
        <SettingsToggleRow
          label="Location accuracy preferences"
          description="Prefer highest available device location precision during sessions (UI preference)"
          checked={preferHighPrecision}
          onChange={setPreferHighPrecision}
        />
        <SettingsInfoRow
          label="Location update behaviour"
          description="Updates follow automatic session capture; fixed interval presets are not configured here"
          value="Automatic"
        />
      </SettingsSection>

      <SettingsSection title="Permissions & Advanced Controls">
        <SettingsInfoRow
          label="Location permission status"
          description="System permission state will be queried during native Android integration"
          value="Not requested"
        />
        <SettingsToggleRow
          label="Background location operation"
          description="UI preference for continuing location capture when the app is backgrounded; native service inactive"
          checked={backgroundOperation}
          onChange={setBackgroundOperation}
        />
        <SettingsExpandableRow
          label="Advanced GPS controls"
          summary="Diagnostic and hardware calibration options"
        >
          Advanced GPS controls are reserved for native Android location
          integration and are read-only in this UI-first stage.
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
