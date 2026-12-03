import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <div className="h-1 w-10 rounded bg-accent" />
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="text-sm text-neutral-500">The page does not exist, or you do not have access to it.</p>
      <Link href="/dashboard" className={buttonClass("secondary")}>Back to dashboard</Link>
    </main>
  );
}
