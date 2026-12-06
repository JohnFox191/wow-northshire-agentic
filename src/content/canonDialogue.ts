import { registerLoreChain } from './registry';

/**
 * CANON DIALOGUE OVERRIDES (lore-quests-npcs owns this fence per the round-3 ruling).
 *
 * The problem this fixes: Classic's quest pages have a `==Progress==` line — what an NPC says
 * while you are working on the quest they gave you — and the shipped build has no such thing.
 * `data/quests.ts` carries `progressText`, but that string is a COUNTER PREFIX
 * ("Red Burlap Bandana: "), and nothing in `src/ui` even reads it, so talking to Deputy Willem
 * with four bandanas in your bag printed the same greeting as before you had the quest.
 *
 * These rows are DATA, folded in by content/install.ts:
 *  · progress lines land in CANON_PROGRESS below and are spoken by the gossip branch of
 *    ui/Dialogue.ts (a five-line additive seam — the lane does not restructure that file);
 *  · completion lines overwrite `QUEST_BY_ID[q].completionText`, which the turn-in page already
 *    renders, so that half needs no UI change at all.
 *
 * SOURCES (fetched with shell, not memory — `curl -A <browser UA>
 * 'https://wowpedia.fandom.com/api.php?action=parse&page=<P>&prop=wikitext&format=json'`;
 * the same call also settles the level dispute recorded in
 * playtests/round3/lore-quests-npcs/README.md: quest 18 is `level = 4 / levelreq = 1`, quest 6 is
 * `level = 5 / levelreq = 2`, so docs/LORE_AND_REFERENCES.md's [V] 4/5 is the quest LEVEL and is
 * correct, while the child's "1/2" was the wiki's separate levelreq field).
 * Double spaces in the source wikitext are normalised to one; wording is otherwise verbatim,
 * and `tmpl()` in Dialogue.ts substitutes `<name>`/`<class>` exactly as it does for the rows in
 * data/quests.ts.
 */
export interface CanonProgressLine {
  npcId: string;
  quest: string;
  text: string;
  source: string;
}

const CANON_PROGRESS: CanonProgressLine[] = [];

/** Register a progress line (called by install.ts for every chain that declares some). */
export function addCanonProgress(line: CanonProgressLine): void {
  if (CANON_PROGRESS.some((l) => l.npcId === line.npcId && l.quest === line.quest)) return;
  CANON_PROGRESS.push(line);
}

/**
 * The line this NPC would be saying right now, or null. `activeQuests` is the set of quest
 * internals the player holds at that NPC; the first registered match wins, which keeps the
 * conversation to one spoken line instead of a wall of quotes.
 */
export function canonProgressLine(npcId: string, activeQuests: readonly string[]): string | null {
  for (const l of CANON_PROGRESS) if (l.npcId === npcId && activeQuests.includes(l.quest)) return l.text;
  return null;
}

/** Read-only view for probes/telemetry. */
export function canonProgressRows(): readonly CanonProgressLine[] {
  return CANON_PROGRESS;
}

registerLoreChain({
  key: 'canon-dialogue',

  canonProgress: [
    {
      npcId: 'willem', quest: 'brotherhood_of_thieves',
      text: 'Have you gathered those bandanas for me yet?',
      source: 'wowpedia api.php action=parse page=Brotherhood_of_Thieves §Progress (quest id 18)',
    },
    {
      npcId: 'willem', quest: 'bounty_garrick_padfoot',
      text: "Did you find Garrick's shack? Are we finally free of that villain?",
      source: 'wowpedia api.php action=parse page=Bounty_on_Garrick_Padfoot §Progress (quest id 6)',
    },
    {
      npcId: 'eagan', quest: 'wolves_across_the_border',
      text: "Hey <name>. I'm getting hungry...did you get that tough wolf meat?",
      source: 'wowpedia api.php action=parse page=Wolves_Across_the_Border §Progress (quest id 33)',
    },
  ],

  canonCompletion: [
    {
      quest: 'eagan_peltskinner',
      text: "That's true. I'm looking for someone to hunt me some wolves! Are you that person?",
      source: 'wowpedia api.php action=parse page=Eagan_Peltskinner_(quest) §Completion (quest id 5261)',
    },
    {
      quest: 'brotherhood_of_thieves',
      text: 'Back with some bandanas, I see. The Stormwind Army appreciates your help.',
      source: 'wowpedia api.php action=parse page=Brotherhood_of_Thieves §Completion (quest id 18)',
    },
    {
      quest: 'bounty_garrick_padfoot',
      text: "Hah - you caught him! You've done Elwynn a great service, and earned a nice bounty!",
      source: 'wowpedia api.php action=parse page=Bounty_on_Garrick_Padfoot §Completion (quest id 6)',
    },
  ],
});
