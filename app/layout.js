import "./globals.css";

export const metadata = {
  title: "Katfish AI — your all-in-one assistant",
  description: "A personal, all-purpose AI assistant powered by an open-weight model.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
