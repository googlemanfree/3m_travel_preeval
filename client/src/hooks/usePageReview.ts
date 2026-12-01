import { publicReviewDate } from "@shared/pageReview";
import { trpc } from "@/lib/trpc";

const currentPath = () => (typeof window === "undefined" ? "/" : window.location.pathname);

/** Date de relecture de la page : seulement si un administrateur l'a marquée relue (registre de relecture) ; sinon null, jamais une date par défaut. */
export function usePageReviewDate(path?: string): string | null {
  const query = trpc.pageReview.publicDates.useQuery(undefined, { staleTime: 5 * 60_000, retry: false, refetchOnWindowFocus: false });
  return publicReviewDate(path ?? currentPath(), query.data?.dates);
}

export function usePageReviewed(path?: string): boolean {
  return usePageReviewDate(path) !== null;
}
