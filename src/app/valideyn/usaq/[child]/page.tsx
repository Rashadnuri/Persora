import { redirect } from "next/navigation";

export default async function ChildIndex({ params }: { params: Promise<{ child: string }> }) {
  const { child } = await params;
  redirect(`/valideyn/usaq/${child}/davamiyyet`);
}
