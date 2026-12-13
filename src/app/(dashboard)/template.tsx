/** Re-mounts on every navigation, so each page eases in instead of popping. */
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
