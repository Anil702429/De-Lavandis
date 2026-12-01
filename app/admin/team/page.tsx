import { TeamEditor, type TeamMember } from "@/components/admin/team-editor";
import { AdminPageHeader, LoadError, OwnerOnly } from "@/components/admin/ui";
import { getCurrentAdmin } from "@/lib/admin-auth";
import { isFailure, openGate } from "@/lib/admin-gate";

export const metadata = { title: "Team and sign-ins" };

export default async function TeamPage() {
  const user = await getCurrentAdmin();
  if (user?.role !== "owner") {
    return (
      <>
        <AdminPageHeader title="Team and sign-ins" />
        <OwnerOnly what="dashboard accounts" />
      </>
    );
  }
  const gate = await openGate({ role: "owner" });
  const result = isFailure(gate)
    ? null
    : await gate.query<TeamMember>(
        `select u.id, u.name, u.email, u.role, u.active,
                coalesce(u.locked_until > now(), false) as locked,
                u.last_login_at,
                (select count(*)::int from admin_sessions s where s.user_id = u.id and s.expires_at > now()) as sessions
           from admin_users u
          order by u.active desc, u.role, u.name`,
      );

  return (
    <>
      <AdminPageHeader
        title="Team and sign-ins"
        description="Everyone who can open this dashboard. Owners can change everything; staff can see the overview and bookings and mark bookings as they happen."
      />
      {result?.data ? <TeamEditor members={result.data} currentUserId={user.id} /> : <LoadError />}
    </>
  );
}
