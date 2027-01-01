import type { Metadata } from "next";
import { Instrument_Serif, Work_Sans } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { ProfileProvider } from "@/lib/profile";
import { ThemeProvider, ThemedToaster } from "@/components/theme-provider";
import "./globals.css";

const workSans = Work_Sans({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-work-sans",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
});

export const metadata: Metadata = {
  title: "PaadhAI — Know what to study, get unstuck, beat the paper",
  description: "Subject-agnostic learning platform for syllabus tracking, AI doubt resolution, and paper analysis.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html
        lang="en"
        className={`h-full antialiased ${workSans.variable} ${instrumentSerif.variable}`}
        suppressHydrationWarning
      >
        <body className="min-h-full flex flex-col font-sans" suppressHydrationWarning>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <ProfileProvider>
              {children}
              <ThemedToaster />
            </ProfileProvider>
          </ThemeProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
