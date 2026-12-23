# Magazine agent

The LocoWeekend agent is a Claude skill (`locoweekend-agent`). It runs in chat, needs no API key, and publishes only after a yes. It uses these commands:

    pnpm desk next 8                   # what to write now, with briefs
    pnpm desk ideas ideas.json         # add researched ideas to the page map
    pnpm desk check <slug> work.json   # every rule, on one draft
    pnpm desk file <slug> work.json    # check, then write the page
    pnpm desk hold <slug> "reason"     # park a weak piece
    pnpm test:magazine                 # offline tests

Permanent London pages: `agent/standing.ts` and `src/lib/london-routes.json`. Weekly targets, series and limits: `agent/config.ts`. Voice: `src/lib/loco-voice.ts`.

The site's one true address is `https://www.locoweekend.com`, matching the Vercel redirect.

`/api/generate-article` needs `Authorization: Bearer $GENERATE_ARTICLE_KEY` outside local development.

Guides follow the format of `src/content/articles/london/london-festivals.mdx`: a full introduction, a jump list, then many entries, each with its own photo, practical lines (best for, when, where, line-up, tickets, website) and a paragraph of about 95 to 140 words. Minimum entries, words and photos for each format are in `agent/config.ts`. `agent/check.ts` rejects thinner drafts, entries that open the same way, "check with the venue", missing sources and verbal tics. A price that does not exist yet must be stated as such.
