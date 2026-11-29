import { ABOUT_APP_METADATA } from '../../../data/settingsContent';
import {
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
} from '../shared';

export function AboutSettingsScreen() {
  return (
    <>
      <SettingsPrototypeNote>
        Application details reflect verified project metadata. Formal licensing
        and published legal documents are pending release configuration.
      </SettingsPrototypeNote>

      <SettingsSection title="Application Details">
        <SettingsInfoRow
          label="Application name and version"
          description={`Android package: ${ABOUT_APP_METADATA.packageId}`}
          value={`${ABOUT_APP_METADATA.shortName} v${ABOUT_APP_METADATA.version}`}
          monoValue
        />
        <SettingsInfoRow
          label="Build number"
          description="Android versionCode from app configuration"
          value={ABOUT_APP_METADATA.buildNumber}
          monoValue
        />
        <SettingsInfoRow
          label="Application description"
          description={ABOUT_APP_METADATA.description}
        />
      </SettingsSection>

      <SettingsSection title="Legal & Acknowledgements">
        <SettingsExpandableRow
          label="Licence information"
          summary="Repository licence status"
        >
          Application licence terms are not specified in this repository yet
          (package marked private during UI-first development).
        </SettingsExpandableRow>
        <SettingsExpandableRow
          label="Open-source acknowledgements"
          summary={`${ABOUT_APP_METADATA.openSourceLibraries.length} core frontend & runtime packages`}
        >
          <p className="mb-1.5 text-[var(--clipmax-fg-primary)]">
            Packages used in this workspace:
          </p>
          <p>{ABOUT_APP_METADATA.openSourceLibraries.join(' · ')}</p>
        </SettingsExpandableRow>
        <SettingsExpandableRow
          label="Privacy information"
          summary="Data handling notice"
        >
          Privacy policy documentation is not published in this UI-first build.
          No live telemetry, location tracking, or backend data uploads occur in
          this preview.
        </SettingsExpandableRow>
        <SettingsExpandableRow
          label="Terms of use"
          summary="Terms availability"
        >
          Terms of use are not published yet for this pre-release UI foundation.
        </SettingsExpandableRow>
      </SettingsSection>
    </>
  );
}
