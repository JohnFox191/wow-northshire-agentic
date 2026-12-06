
## Canon ruling: the Defias level dispute, settled from the wiki API (not memory)

Dispute: my child 1 claimed Brotherhood of Thieves / Bounty on Garrick Padfoot are "canon levelreq 1/2",
while docs/LORE_AND_REFERENCES.md:153-154 ([V]) says 4 and 5. Both numbers are real; they are two different
fields of the same infobox. Reproduce:

```
curl -A "<browser UA>" "https://wowpedia.fandom.com/api.php?action=parse&page=Brotherhood_of_Thieves&prop=wikitext&format=json"
curl -A "<browser UA>" "https://wowpedia.fandom.com/api.php?action=parse&page=Bounty_on_Garrick_Padfoot&prop=wikitext&format=json"
```

The Questbox returns `| level = 4` + `| levelreq = 1` for id 18, and `| level = 5` + `| levelreq = 2` for id 6.
So the [V] table records the quest LEVEL and is correct as tagged; quests.ts:108/126 uses that level twice
(`minLevel` and `requiresLevel`). The accurate statement is that the build gates the Defias line three and
two levels above canon's MINIMUM — a design choice for the gating owner, not a lore error.

## Canon dialogue (this lane's assigned fence)

content/canonDialogue.ts carries the wiki Progress/Completion lines with the API call each came from;
registry gains `canonProgress`/`canonCompletion`, install folds them, and ui/Dialogue.ts prints the
Progress line in its gossip branch. Rows: Willem x2, Eagan's wolf nag, canon completions for 5261/18/6.
