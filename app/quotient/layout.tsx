import { pageMetadata } from "@/lib/page-metadata";

// The page is a client component, so its metadata lives here.
export const metadata = pageMetadata(
  "Quotient",
  "myk clawd's prediction market trades and results.",
);

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
