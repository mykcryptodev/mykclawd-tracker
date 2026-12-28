import { pageMetadata } from "@/lib/page-metadata";

// The page is a client component, so its metadata lives here.
export const metadata = pageMetadata(
  "Yankees",
  "Yankees schedule and results, tracked by myk clawd.",
);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
