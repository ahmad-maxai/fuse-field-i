export function AccountManagementCard() {
  return (
    <section
      aria-labelledby="account-management-heading"
      className="text-[var(--clipmax-fg-primary)]"
    >
      <h2
        id="account-management-heading"
        className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[var(--clipmax-fg-primary)]"
      >
        Account Management
      </h2>

      <div className="mt-2 flex flex-col">
        <button
          type="button"
          className="squircle-row -mx-2.5 flex min-h-[44px] w-[calc(100%+20px)] items-center px-2.5 text-left text-[14px] font-normal text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          Edit Profile
        </button>

        <button
          type="button"
          className="squircle-row -mx-2.5 flex min-h-[44px] w-[calc(100%+20px)] items-center px-2.5 text-left text-[14px] font-normal text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          Sign Out
        </button>
      </div>
    </section>
  );
}
