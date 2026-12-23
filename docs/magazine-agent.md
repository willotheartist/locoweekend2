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

Every piece needs a licensed photo saved in `public/images/london`, and every pick needs a date, address, published price and a link to the venue, organiser or ticket seller. `agent/check.ts` rejects drafts that miss any of these, tell readers to "check with the venue", or lean on verbal tics.
