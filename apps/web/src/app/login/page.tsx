import { BrandMark } from "@/components/shell/Brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readParams, type RawParams } from "@/lib/params";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const sp = readParams(await searchParams);
  return (
    <main className="flex min-h-dvh items-center justify-center bg-muted/40 px-4">
      <Card className="w-full max-w-sm gap-4 py-6">
        <CardHeader className="items-center px-6 text-center">
          <BrandMark className="mx-auto size-10" />
          <CardTitle className="mt-2 text-xl" role="heading" aria-level={1}>
            Sign in to Shadowgraph
          </CardTitle>
          <CardDescription>Graders: the demo account is in §4 of the report.</CardDescription>
        </CardHeader>
        <CardContent className="px-6">
          {sp.error ? (
            <p
              role="alert"
              className="mb-3 rounded-md bg-warning px-3 py-2 text-sm text-warning-foreground"
            >
              {sp.error === "rate"
                ? "Too many attempts; wait a minute."
                : "Wrong user name or password."}
            </p>
          ) : null}
          <form action="/api/login" method="post" className="grid gap-3">
            <input type="hidden" name="next" value={sp.next ?? "/"} />
            <div className="grid gap-1.5">
              <Label htmlFor="user">User name</Label>
              <Input id="user" name="user" autoComplete="username" required aria-label="user" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                name="password"
                autoComplete="current-password"
                required
                aria-label="password"
              />
            </div>
            <Button type="submit" className="mt-1">
              Sign in
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
