import { ru } from "../messages/ru";
import "./globals.css";
export const metadata = {
  title: "ServerBook",
  description: ru.subtitle,
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/favicon.svg", apple: "/icons/apple-touch-icon.png" },
};
export const viewport = {
  themeColor: "#0B0F14",
  width: "device-width",
  initialScale: 1,
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" data-theme="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('serverbook-theme')==='light')document.documentElement.dataset.theme='light'}catch{}",
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
