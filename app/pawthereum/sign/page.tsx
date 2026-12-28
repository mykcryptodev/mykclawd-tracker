import type { Metadata } from "next";
import { SignListing } from "./sign-listing";

export const metadata: Metadata = {
  title: "Sign the Pawthereum listing",
  robots: { index: false, follow: false },
};

export default function SignListingPage() {
  return (
    <main className="mx-auto w-full max-w-lg px-5 py-10">
      <SignListing />
    </main>
  );
}
