import { useState } from 'react';
import {
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
  SettingsToggleRow,
} from '../shared';

export function NetworkSettingsScreen() {
  const [includeSignalInfo, setIncludeSignalInfo] = useState(true);
  const [includeConnectivityInfo, setIncludeConnectivityInfo] = useState(true);

  return (
    <>
      <SettingsPrototypeNote>
        UI-first prototype. Live radio telemetry and Android network monitoring
        services are not active.
      </SettingsPrototypeNote>

      <SettingsSection title="Monitoring Status">
        <SettingsInfoRow
          label="Monitoring status and availability"
          description="Telemetry hooks are prepared for native integration"
          value="Prototype idle"
        />
        <SettingsInfoRow
          label="Monitoring behaviour during sessions"
          description="Network monitoring remains active throughout an active session"
          value="Always active"
        />
      </SettingsSection>

      <SettingsSection title="Signal, Connectivity & Requirements">
        <SettingsToggleRow
          label="Network signal information"
          description="Include signal information in active session telemetry (UI preference)"
          checked={includeSignalInfo}
          onChange={setIncludeSignalInfo}
        />
        <SettingsToggleRow
          label="Network connectivity information"
          description="Record connectivity state context during sessions (UI preference)"
          checked={includeConnectivityInfo}
          onChange={setIncludeConnectivityInfo}
        />
        <SettingsExpandableRow
          label="Monitoring permissions / system requirements"
          summary="System access requirements"
        >
          Network state and radio information permissions will be requested and
          verified when native Android monitoring is integrated in a later
          phase.
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
