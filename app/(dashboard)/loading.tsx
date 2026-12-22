export default function DashboardLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-5 animate-pulse">
      <div className="h-10 w-64 rounded-xl bg-[#151024] border border-[#292142]" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="h-36 rounded-2xl bg-[#151024] border border-[#292142]" />
        <div className="h-36 rounded-2xl bg-[#151024] border border-[#292142]" />
        <div className="h-36 rounded-2xl bg-[#151024] border border-[#292142]" />
        <div className="h-36 rounded-2xl bg-[#151024] border border-[#292142]" />
      </div>
    </div>
  );
}
