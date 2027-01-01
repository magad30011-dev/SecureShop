import { createFileRoute, Navigate } from "@tanstack/react-router";
import { PageShell } from "@/components/PageShell";
import { useAuth } from "@/lib/auth";
import { User, ShoppingBag, Shield, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/account")({
  component: AccountPage,
});

function AccountPage() {
  const { user, loading, logout } = useAuth();
  const [orders, setOrders] = useState<any[]>([]);
  const [displayName, setDisplayName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    supabase.from("orders").select("id,total,status,created_at").eq("user_id", user.id)
      .order("created_at", { ascending: false }).limit(20)
      .then(({ data }) => setOrders(data ?? []));
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle()
      .then(({ data }) => setDisplayName(data?.display_name ?? ""));
  }, [user]);

  async function saveProfile() {
    if (!user) return;
    const { error } = await supabase.from("profiles")
      .upsert({ id: user.id, email: user.email, display_name: displayName.trim().slice(0, 80) });
    setMsg(error ? "Could not save profile" : "Profile saved");
  }

  if (loading) {
    return null;
  }

  if (!user) {
    return <Navigate to="/login" />;
  }

  return (
    <PageShell>
      {/* Hero */}
      <section className="bg-gradient-hero py-16 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <h1 className="text-4xl font-bold">My Account</h1>
          <p className="mt-2 text-white/80">Manage your profile and account settings.</p>
        </div>
      </section>

      {/* Content */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          {/* Sidebar */}
          <aside className="rounded-3xl border border-border bg-gradient-card p-6 shadow-card">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-white">
                <User className="h-8 w-8" />
              </div>

              <div>
                <h2 className="text-lg font-bold">{user.email?.split("@")[0]}</h2>
                <p className="text-sm text-muted-foreground">{user.email}</p>
              </div>
            </div>

            <div className="mt-5 rounded-xl bg-primary/10 px-3 py-2 text-sm font-semibold text-primary">
              {user.role}
            </div>

            <button
              onClick={logout}
              className="mt-8 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 font-semibold text-white"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </aside>

          {/* Main */}
          <div className="space-y-6">
            {/* Profile */}
            <div className="rounded-3xl border border-border bg-gradient-card p-6 shadow-card">
              <h3 className="text-2xl font-bold">Profile Information</h3>

              <div className="mt-6 grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm text-muted-foreground">Display Name</label>
                  <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={80}
                    className="w-full rounded-2xl border border-border bg-background px-4 py-3 outline-none focus:border-primary" />
                </div>
                <Field label="Email" value={user.email || ""} />
              </div>

              <button onClick={saveProfile} className="mt-6 rounded-2xl bg-primary px-5 py-3 font-semibold text-white">
                Save Changes
              </button>
              {msg && <p className="mt-3 text-sm text-muted-foreground">{msg}</p>}
            </div>

            {/* Orders */}
            <div className="rounded-3xl border border-border bg-gradient-card p-6 shadow-card">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5" />
                <h3 className="text-2xl font-bold">Recent Orders</h3>
              </div>

              <div className="mt-5 space-y-3">
                {orders.map((o) => (
                  <OrderRow key={o.id} id={`#${o.id}`} total={`$${Number(o.total).toFixed(2)}`} status={o.status ?? "pending"} />
                ))}
                {orders.length === 0 && <p className="text-sm text-muted-foreground">No orders yet.</p>}
              </div>
            </div>

            {/* Security */}
            <div className="rounded-3xl border border-border bg-gradient-card p-6 shadow-card">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                <h3 className="text-2xl font-bold">Security</h3>
              </div>

              <div className="mt-5 space-y-3">
                <Link to="/reset-password" className="block w-full rounded-2xl border border-border px-4 py-3 text-left hover:bg-secondary">
                  Change Password
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <label className="mb-2 block text-sm text-muted-foreground">{label}</label>

      <input
        defaultValue={value}
        className="w-full rounded-2xl border border-border bg-background px-4 py-3 outline-none focus:border-primary"
      />
    </div>
  );
}

function OrderRow({ id, total, status }: { id: string; total: string; status: string }) {
  return (
    <div className="flex items-center justify-between rounded-2xl border border-border px-4 py-3">
      <span>{id}</span>
      <span>{total}</span>
      <span>{status}</span>
    </div>
  );
}

function Action({ text }: { text: string }) {
  return (
    <button className="w-full rounded-2xl border border-border px-4 py-3 text-left hover:bg-secondary">
      {text}
    </button>
  );
}
