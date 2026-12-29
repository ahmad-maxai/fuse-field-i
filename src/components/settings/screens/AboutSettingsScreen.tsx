import { ABOUT_APP_METADATA } from '../../../data/settingsContent';
import { FieldIBrandMark } from '../../ui';
import {
  SettingsExpandableRow,
  SettingsInfoRow,
  SettingsPrototypeNote,
  SettingsSection,
} from '../shared';

export function AboutSettingsScreen() {
  return (
    <>
      <div className="squircle-card flex items-center gap-3.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-4 py-3.5">
        <FieldIBrandMark size={44} className="border border-[rgba(255,255,255,0.1)]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
            {ABOUT_APP_METADATA.applicationName}
          </p>
          <p className="font-mono-tabular mt-0.5 truncate text-[11.5px] text-[var(--clipmax-fg-muted)]">
            {ABOUT_APP_METADATA.shortName} v{ABOUT_APP_METADATA.version}
          </p>
        </div>
      </div>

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
