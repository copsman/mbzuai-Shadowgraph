export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  return (
    <div className="panel" style={{ maxWidth: 380, margin: "60px auto" }}>
      <h1>Sign in</h1>
      <p className="muted small">
        Shadowgraph requires a login. Graders: see §4 of the report for the demo account.
      </p>
      {sp.error ? (
        <p className="note">
          {sp.error === "rate"
            ? "Too many attempts; wait a minute."
            : "Wrong user name or password."}
        </p>
      ) : null}
      <form action="/api/login" method="post" style={{ display: "grid", gap: 10 }}>
        <input type="hidden" name="next" value={sp.next ?? "/"} />
        <input
          type="text"
          name="user"
          placeholder="User name"
          autoComplete="username"
          required
          aria-label="user"
        />
        <input
          type="password"
          name="password"
          placeholder="Password"
          autoComplete="current-password"
          required
          aria-label="password"
        />
        <button type="submit">Sign in</button>
      </form>
    </div>
  );
}
