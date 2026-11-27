export interface ProfileInfoCardProps {
  name: string;
  email: string;
}

export function ProfileInfoCard({ name, email }: ProfileInfoCardProps) {
  return (
    <section
      aria-labelledby="profile-info-heading"
      className="rounded-2xl border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-4 py-3.5 text-[#E8EAED]"
    >
      <h2
        id="profile-info-heading"
        className="border-b border-[rgba(255,255,255,0.12)] pb-2.5 text-[15px] font-medium leading-snug text-[#E8EAED]"
      >
        User Information
      </h2>

      <div className="flex flex-col gap-2 pt-2.5 text-[14px] leading-snug">
        <div className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-[rgba(232,234,237,0.68)]">Name:</span>
          <span className="min-w-0 break-words text-[#E8EAED]">{name}</span>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-[rgba(232,234,237,0.68)]">Email:</span>
          <span className="min-w-0 break-all text-[#E8EAED]">{email}</span>
        </div>
      </div>
    </section>
  );
}
