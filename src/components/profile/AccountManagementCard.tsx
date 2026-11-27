export function AccountManagementCard() {
  return (
    <section
      aria-labelledby="account-management-heading"
      className="rounded-2xl border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-4 py-3.5 text-[#E8EAED]"
    >
      <h2
        id="account-management-heading"
        className="border-b border-[rgba(255,255,255,0.12)] pb-2.5 text-[15px] font-medium leading-snug text-[#E8EAED]"
      >
        Account Management
      </h2>

      <div className="flex flex-col pt-1.5">
        <button
          type="button"
          className="flex min-h-[40px] w-full items-center rounded-xl px-2 -mx-2 text-left text-[14px] font-normal text-[#E8EAED] transition-colors duration-150 hover:bg-[#5F6368]/45 active:bg-[#5F6368]/65 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#E8EAED]"
        >
          Edit Profile
        </button>

        <button
          type="button"
          className="flex min-h-[40px] w-full items-center rounded-xl px-2 -mx-2 text-left text-[14px] font-normal text-[#E8EAED] transition-colors duration-150 hover:bg-[#5F6368]/45 active:bg-[#5F6368]/65 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#E8EAED]"
        >
          Sign Out
        </button>
      </div>
    </section>
  );
}
