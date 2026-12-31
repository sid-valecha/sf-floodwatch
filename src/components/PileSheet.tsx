"use client";

import { FeedRow, feedKey, type FeedItem } from "./LiveFeed";
import { Head, card, shell } from "./HelpSheet";

/** Several pins under one tap: a list to choose from, instead of guessing or zooming. */
export function PileSheet({ items, now, onSelect, onClose }: { items: FeedItem[]; now: number; onSelect: (it: FeedItem) => void; onClose: () => void }) {
  return (
    <div className={shell}>
      <div className={card}>
        <Head title={`${items.length} updates here`} onClose={onClose} />
        <div className="-mx-1.5 mt-1">
          {items.map((it) => (
            <FeedRow key={feedKey(it)} item={it} now={now} onSelect={onSelect} />
          ))}
        </div>
      </div>
    </div>
  );
}
