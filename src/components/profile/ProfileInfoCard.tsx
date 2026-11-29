export interface ProfileInfoCardProps {
  name: string;
  email: string;
}

export function ProfileInfoCard({ name, email }: ProfileInfoCardProps) {
  return (
    <section
      aria-labelledby="profile-info-heading"
      className="text-[var(--clipmax-fg-primary)]"
    >
      <h2
        id="profile-info-heading"
        className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[var(--clipmax-fg-primary)]"
      >
        User Information
      </h2>

      <div className="mt-3 flex flex-col gap-2.5 text-[14px] leading-snug">
        <div className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-[var(--clipmax-fg-muted)]">Name:</span>
          <span className="min-w-0 break-words text-[var(--clipmax-fg-primary)]">
            {name}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-[var(--clipmax-fg-muted)]">Email:</span>
          <span className="min-w-0 break-all text-[var(--clipmax-fg-primary)]">
            {email}
          </span>
        </div>
      </div>
    </section>
  );
}
