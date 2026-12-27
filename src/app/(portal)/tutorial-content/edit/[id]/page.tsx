import ContentFormView from "@/features/promotions/ContentFormView";

export default async function EditTutorialContentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ContentFormView contentType="TUTORIAL" contentId={id} />;
}
