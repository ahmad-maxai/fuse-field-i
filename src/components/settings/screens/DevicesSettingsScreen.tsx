import { useState } from 'react';
import {
  SettingsActionRow,
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
} from '../shared';

export function DevicesSettingsScreen() {
  const [isConnectedPreview, setIsConnectedPreview] = useState(true);
  const [managementFeedback, setManagementFeedback] = useState<string | null>(
    null,
  );

  function handleToggleConnectionPreview() {
    setIsConnectedPreview((prev) => {
      const next = !prev;
      setManagementFeedback(
        next
          ? 'Preview device state restored (UI prototype only).'
          : 'Device marked disconnected in UI preview. No real hardware link was changed.',
      );
      return next;
    });
  }

  return (
    <>
      <SettingsPrototypeNote>
        UI-first prototype. Device entries represent preview state only; no
        device pairing protocols or live hardware connections are active.
      </SettingsPrototypeNote>

      <SettingsSection title="Connected Device List">
        <SettingsInfoRow
          label="Preview Field Device"
          description="Connected device list sample item"
          value={isConnectedPreview ? 'Preview active' : 'Disconnected'}
        />
        <SettingsInfoRow
          label="Device identification"
          description="Sample device identifier in UI preview"
          value="FIELD-DEV-01"
          monoValue
        />
        <SettingsInfoRow
          label="Device connection status"
          description="Current prototype status for the listed device"
          value={isConnectedPreview ? 'Connected (preview)' : 'Disconnected'}
        />
      </SettingsSection>

      <SettingsSection title="Device Information & Management">
        <SettingsExpandableRow
          label="Device information"
          summary="Identification and preview state details"
        >
          <div className="flex flex-col gap-1">
            <p>Identifier: FIELD-DEV-01 (UI preview)</p>
            <p>
              Status:{' '}
              {isConnectedPreview ? 'Connected (preview)' : 'Disconnected'}
            </p>
            <p>
              Hardware details and transport protocols are deferred until native
              device integration.
            </p>
          </div>
        </SettingsExpandableRow>
        <SettingsInfoRow
          label="Device management"
          description="Live pairing and peripheral management are deferred to a later phase"
          value="UI preview"
        />
        <SettingsActionRow
          label="Device disconnection"
          description={
            isConnectedPreview
              ? 'Simulate disconnecting this preview device entry'
              : 'Restore the preview connected state'
          }
          actionLabel={isConnectedPreview ? 'Disconnect' : 'Restore'}
          feedback={managementFeedback}
          onAction={handleToggleConnectionPreview}
        />
      </SettingsSection>
    </>
  );
}
