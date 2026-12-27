import { notFound } from "next/navigation";
import App from "@/components/app";
export default async function Page({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const path = (await params).slug?.join("/") || "";
  if (
    path &&
    !/^(?:login|reset-password|invite\/[^/]+|servers\/(?:new|[a-f0-9-]{36}(?:\/edit)?)|profile|users|audit|data|notifications|folders|trash)$/.test(
      path,
    )
  )
    notFound();
  return <App path={path} />;
}
