import type { SidebarCardContribution, SidebarSections } from "./host.ts";

export type PageNavigation = Readonly<{ primary: boolean; conversationNavigation?: true }>;

/** Pin Threads straight into the Messages sidebar when the host has sidebar
 * cards, and say how the page itself should be listed. Hosts with cards also
 * list every primary page in their Plugins card, so a carded page is not
 * primary — that would show Threads twice — but keeps the Messages sidebar
 * open while it is selected, as a primary page would. Older hosts without
 * cards keep the page in their own primary navigation. */
export function registerThreadsNavigation(
  sections: SidebarSections | undefined,
  card: SidebarCardContribution,
): PageNavigation {
  if (!sections?.registerCard) return { primary: true };
  sections.registerCard(card);
  return { primary: false, conversationNavigation: true };
}
