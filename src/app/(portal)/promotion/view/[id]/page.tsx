import PromotionDetailView from "@/features/promotions/PromotionDetailView";

export default async function ViewPromotionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PromotionDetailView promoId={id} />;
}
