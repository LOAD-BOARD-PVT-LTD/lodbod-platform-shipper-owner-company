import PromotionFormView from "@/features/promotions/PromotionFormView";

export default async function UpdatePromotionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PromotionFormView promoId={id} />;
}
