# A video of the user's own product, made from here

A video made from here is a test of CueTake: it is there to show where the guides, the CLI or an ability hold a maker back, so they get better. The user names one of their own products in a few words. The rest is written down; collect it before the first idea, so the user does not have to say it again. What they ask for now comes before all of it.

1. **Find the product.** The `about-me` skill lists the user's projects and their folders. A product may be one folder inside a project, such as one game of a collection: search there for its name.
2. **Read its page** in `films/products/` of the Home (`bun src/cli.js home`), one file a product: what the user has said of its videos, the footage and copies at hand, and its earlier Films. Where there is none, look through `films/*/SPEC.md` for the product and write the page.
3. **Read what its project tells agents**: its `AGENTS.md`, then what that names for this video's texts, audience and platform, and the product's own record. Skills of another project are not in this session's list: read `<project>/.agents/skills/<name>/SKILL.md` as a file, and from there only the branch for a video.
   - Where that names another project as the home of the account or the brand, list the skills there too: how its videos are written and which voice reads them may be kept only there.
   - Its rules on facts, wording, private data and publishing hold here too. Its production steps and approval gates are for its own videos; here the stops are those of step 4.
4. **Make it** as `skills/cuetake/film.md` of this checkout says (a demo: `SKILL.md`), with `bun src/cli.js` for `cuetake`. The user judges it with you at two points, and you end your turn at each:
   - **the board**: one picture of real stills with the words and seconds, before any voice, music or motion;
   - **the first draft that plays through**, before strangers see it, a second round of polish or a second platform's version.

   At each, give the file, what you would change yourself, and whether you would go on, change it or drop it. They may also wave you through to the end.

The product's repository is for reading, since other sessions work there. What has to be steered or changed for a shot is a copy in the Film's folder.

**Done when** the video is made and the product's page holds what the user said this time, in their words with the date, and where the new Film is. Add their verdict when it comes.

## What it teaches CueTake

One video is one example. Note what cost time, came out wrong or had to be worked around while you make it, then sort each:

- **A fault of CueTake** (a wrong or missing fact, a command that fails, a message that misleads) is one the first time: fix it, and check the fix.
- **A matter of craft** (what to show, pacing, a kind of opening) goes on the product's page. It enters a guide when a product of another kind has shown the same, and then in words that name neither product.
- **A taste of the user** about this product stays on its page.
