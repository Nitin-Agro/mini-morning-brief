import { redirect } from "next/navigation";

// proxy.ts normally handles "/" first; this is the fallback if it doesn't run.
export default function Home() {
  redirect("/brief");
}
