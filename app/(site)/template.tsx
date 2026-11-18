// A template remounts on every navigation, so each public page fades in on arrival.
export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
