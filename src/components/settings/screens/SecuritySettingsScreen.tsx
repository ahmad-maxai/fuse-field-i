import { useState } from 'react';
import {
  SettingsActionRow,
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
  SettingsToggleRow,
} from '../shared';

export function SecuritySettingsScreen() {
  const [confirmOnSignOut, setConfirmOnSignOut] = useState(true);
  const [biometricPreference, setBiometricPreference] = useState(false);
  const [sessionAccessLock, setSessionAccessLock] = useState(true);
  const [credentialFeedback, setCredentialFeedback] = useState<string | null>(
    null,
  );
  const [signOutFeedback, setSignOutFeedback] = useState<string | null>(null);

  return (
    <>
      <SettingsPrototypeNote>
        UI-first prototype. Authentication, credential updates, biometric checks,
        and account recovery are not connected to live security services.
      </SettingsPrototypeNote>

      <SettingsSection title="Authentication Status & Method">
        <SettingsInfoRow
          label="Authentication status"
          description="Current UI preview account session"
          value="Preview active"
        />
        <SettingsInfoRow
          label="Account authentication method"
          description="Primary sign-in configuration is deferred to backend integration"
          value="Unassigned"
        />
        <SettingsToggleRow
          label="Sign-in and sign-out security"
          description="Confirm before ending the active account session (UI preference)"
          checked={confirmOnSignOut}
          onChange={setConfirmOnSignOut}
        />
        <SettingsActionRow
          label="Sign-out preview check"
          description="Preview sign-out prompt behaviour without signing out"
          actionLabel="Preview"
          feedback={signOutFeedback}
          onAction={() =>
            setSignOutFeedback(
              'Prototype action only — account sign-out requires live authentication integration.',
            )
          }
        />
      </SettingsSection>

      <SettingsSection title="Credentials & Access Security">
        <SettingsActionRow
          label="Change password / authentication credentials"
          description="Update sign-in credentials when account services are connected"
          actionLabel="View"
          feedback={credentialFeedback}
          onAction={() =>
            setCredentialFeedback(
              'Credential management is inactive in this UI-first prototype.',
            )
          }
        />
        <SettingsToggleRow
          label="Biometric authentication"
          description="UI preference only; device biometric hardware verification is not active"
          checked={biometricPreference}
          onChange={setBiometricPreference}
        />
        <SettingsToggleRow
          label="Session / device access security"
          description="Require local access verification when returning to field controls (UI preference)"
          checked={sessionAccessLock}
          onChange={setSessionAccessLock}
        />
        <SettingsExpandableRow
          label="Account recovery"
          summary="Recovery status and guidance"
        >
          Account recovery methods are not configured in this UI-first build.
          Recovery flows will be enabled once the account backend is connected.
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
