# A video of the user's own product, made from here

The user tries CueTake's development version on their own products from this repository, and names a product in a few words. The rest is written down; collect it before the first idea, so the user does not have to say it again. What they ask for now comes before all of it.

1. **Find the product.** The `about-me` skill lists the user's projects and their folders. A product may be one folder inside a project, such as one game of a collection: search there for its name.
2. **Read its page** in `films/products/` of the Home (`bun src/cli.js home`), one file a product: what the user has said of its videos, the footage and copies at hand, and its earlier Films. Where there is none, look through `films/*/SPEC.md` for the product and write the page.
3. **Read what its project tells agents**: its `AGENTS.md`, then what that names for this video's texts, audience and platform, and the product's own record. Skills of another project are not in this session's list: read `<project>/.agents/skills/<name>/SKILL.md` as a file, and from there only the branch for a video.
   - Its rules on facts, wording, private data and publishing hold here too. Its production steps and approval gates are for its own videos; here the user's request says where to stop.
4. **Make it** as `skills/cuetake/film.md` of this checkout says (a demo: `SKILL.md`), with `bun src/cli.js` for `cuetake`.

The product's repository is for reading, since other sessions work there. What has to be steered or changed for a shot is a copy in the Film's folder.

**Done when** the video is made and the product's page holds what the user said this time, in their words with the date, and where the new Film is. Add their verdict when it comes.

What the Film taught goes to that page when it is about this product, and to CueTake's guides or code when it would hold for a product of another kind.
