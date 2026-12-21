/**
 * Which parts of Echo need a paid plan. Everything is free today.
 *
 * To put letters behind a paywall:
 *   1. Set `letters` to 'paid' in REQUIRED_PLAN.
 *   2. Make usePlan return the signed-in user's real plan.
 *   3. Show the upgrade page in `explainLock` instead of a message.
 *   4. Check the plan in the database too, in the insert policy on
 *      `future_letters`. The checks here only shape the interface: anyone can
 *      get around code that runs in their own browser.
 *
 * Only writing asks for access. A letter that was already sealed still arrives,
 * opens and takes a reply on any plan, because it's the user's own writing.
 */
import { useCallback } from 'react';
import { toast } from 'sonner';

export type Plan = 'free' | 'paid';
export type Feature = 'letters';

export const REQUIRED_PLAN: Record<Feature, Plan> = {
  letters: 'free',
};

const LOCKED_MESSAGE: Record<Feature, string> = {
  letters: 'Letters to your future self are part of the paid plan.',
};

/** The signed-in user's plan. There's no billing yet, so everyone is on the free one. */
function usePlan(): Plan {
  return 'free';
}

export function planIncludes(plan: Plan, feature: Feature): boolean {
  return plan === 'paid' || REQUIRED_PLAN[feature] === 'free';
}

export function useFeature(feature: Feature) {
  const hasAccess = planIncludes(usePlan(), feature);
  const explainLock = useCallback(() => toast.info(LOCKED_MESSAGE[feature]), [feature]);
  return { hasAccess, explainLock };
}
