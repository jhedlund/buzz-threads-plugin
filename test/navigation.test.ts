import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SidebarCardContribution } from "../src/host.ts";
import { registerThreadsNavigation } from "../src/navigation.ts";

const card: SidebarCardContribution = { id: "threads", title: "Threads", header: false, component: () => null };

describe("registerThreadsNavigation", () => {
  it("registers the card and drops the primary listing when the host has sidebar cards", () => {
    const cards: SidebarCardContribution[] = [];
    const nav = registerThreadsNavigation({ registerCard: (c) => void cards.push(c) }, card);
    assert.deepEqual(cards, [card]);
    assert.deepEqual(nav, { primary: false, conversationNavigation: true });
  });

  it("keeps the page primary on hosts without the sidebar service", () => {
    assert.deepEqual(registerThreadsNavigation(undefined, card), { primary: true });
  });

  it("keeps the page primary when the service predates cards", () => {
    assert.deepEqual(registerThreadsNavigation({}, card), { primary: true });
  });

  it("surfaces a failed card registration instead of hiding the page", () => {
    const boom = new Error("rejected");
    assert.throws(
      () =>
        registerThreadsNavigation(
          {
            registerCard: () => {
              throw boom;
            },
          },
          card,
        ),
      boom,
    );
  });
});
