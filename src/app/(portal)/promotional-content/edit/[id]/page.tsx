import ContentFormView from "@/features/promotions/ContentFormView";

export default async function EditPromotionalContentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ContentFormView contentType="PROMOTIONAL" contentId={id} />;
}
