import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="container-x flex min-h-dvh flex-col justify-center py-20">
      <p className="label-sm">De Lavandis</p>
      <h1 className="display-xl mt-6 max-w-[12ch]">This page isn&apos;t here.</h1>
      <p className="lede mt-6 max-w-[44ch]">The link may be old, or the page may have moved.</p>
      <div className="mt-10 flex flex-wrap gap-4">
        <Link href="/" className={buttonVariants()}>Go to the home page</Link>
        <Link href="/book" className={buttonVariants({ variant: "outline" })}>Book an appointment</Link>
      </div>
    </main>
  );
}
