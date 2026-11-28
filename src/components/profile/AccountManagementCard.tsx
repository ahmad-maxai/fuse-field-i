export function AccountManagementCard() {
  return (
    <section
      aria-labelledby="account-management-heading"
      className="text-[#E8EAED]"
    >
      <h2
        id="account-management-heading"
        className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[#E8EAED]"
      >
        Account Management
      </h2>

      <div className="mt-2 flex flex-col">
        <button
          type="button"
          className="squircle-row -mx-2.5 flex min-h-[44px] w-[calc(100%+20px)] items-center px-2.5 text-left text-[14px] font-normal text-[#E8EAED] transition-colors duration-150 hover:bg-[#3C4043]/65 active:bg-[#3C4043] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#E8EAED]"
        >
          Edit Profile
        </button>

        <button
          type="button"
          className="squircle-row -mx-2.5 flex min-h-[44px] w-[calc(100%+20px)] items-center px-2.5 text-left text-[14px] font-normal text-[#E8EAED] transition-colors duration-150 hover:bg-[#3C4043]/65 active:bg-[#3C4043] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#E8EAED]"
        >
          Sign Out
        </button>
      </div>
    </section>
  );
}
