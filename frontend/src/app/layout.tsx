import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Aegis — Confidential Payroll on Zama FHEVM",
  description:
    "Encrypted payroll and vendor payments with programmable, policy-gated disclosure. Amounts stay private; recipients see their own line, officers see a threshold-gated view, auditors see only encrypted totals. Built on Zama FHEVM.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
